"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Search, Trash2 } from "lucide-react";
import {
  createTransfer,
  lineKey,
  lineName,
  listTransferableStock,
  previewTransfer,
  transferKeys,
  type TransferableLine,
  type TransferPreview,
  type TransferRequest,
  type TransferView,
} from "@/features/inventory/api/transfers";
import { inventoryKeys } from "@/features/inventory/api";
import { TransferLines } from "@/features/inventory/components/TransferLines";
import { listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { ApiError } from "@/services/api-client";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

const PICK_LIMIT = 40;
const MAX_LINES = 200;

/** One line of the form. Quantities stay as typed until checked, so an empty box is not silently 0. */
interface Draft {
  key: string;
  fromPlaced: string;
  fromUnplaced: string;
}

const asCount = (value: string) => (value.trim() === "" ? 0 : Number(value));

/** What is wrong with a line as typed, checked against what the warehouse can send now; null when fine. */
function lineProblem(draft: Draft, stock: TransferableLine): string | null {
  const placed = asCount(draft.fromPlaced);
  const unplaced = asCount(draft.fromUnplaced);
  if (!Number.isInteger(placed) || !Number.isInteger(unplaced) || placed < 0 || unplaced < 0) {
    return "Use whole numbers, 0 or more.";
  }
  if (placed + unplaced === 0) return "Enter how many to move.";
  if (placed + unplaced > stock.movableNow) {
    return stock.onRent > 0
      ? `Only ${formatCount(stock.movableNow)} can move now in total (${formatCount(stock.onRent)} are out on rent).`
      : `Only ${formatCount(stock.movableNow)} can move now in total.`;
  }
  if (placed > stock.movablePlaced) return `Only ${formatCount(stock.movablePlaced)} placed can move now.`;
  if (unplaced > stock.movableUnplaced) return `Only ${formatCount(stock.movableUnplaced)} unplaced can move now.`;
  return null;
}

/**
 * Moves stock from one warehouse to another (ADR-018). Staff choose, per product, how many come from placed stock and
 * how many from unplaced stock; the system takes placed units from the fullest location first and everything arrives
 * unplaced. Nothing changes until the review is confirmed. `initial` comes from the link on a warehouse's Stock tab.
 */
export function NewStockTransferPage({
  initial,
}: {
  initial: { fromWarehouseId: string; productId: string; variantId: string };
}) {
  const queryClient = useQueryClient();
  // One id per transfer being prepared: a retry after a lost answer sends it again and cannot transfer twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [fromId, setFromId] = useState(initial.fromWarehouseId);
  const [toId, setToId] = useState("");
  // The product named by the link from a warehouse's Stock tab starts as the first line; a line the warehouse does not
  // hold is simply not shown (rows below keep only lines with stock).
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    initial.fromWarehouseId && initial.productId
      ? [{ key: lineKey({ productId: initial.productId, variantId: initial.variantId || null }), fromPlaced: "", fromUnplaced: "" }]
      : [],
  );
  const [notes, setNotes] = useState("");
  const [review, setReview] = useState<TransferPreview | null>(null);
  const [done, setDone] = useState<TransferView | null>(null);

  const warehouses = useQuery({
    queryKey: masterDataKeys.warehouses,
    queryFn: ({ signal }) => listWarehouses(signal),
    retry: false,
  });
  const active = (warehouses.data ?? []).filter((w) => w.active !== false);

  const stock = useQuery({
    queryKey: transferKeys.transferable(fromId),
    queryFn: ({ signal }) => listTransferableStock(fromId, signal),
    enabled: fromId !== "",
    staleTime: 0,
    retry: false,
  });
  const stockByKey = useMemo(() => new Map((stock.data ?? []).map((s) => [lineKey(s), s])), [stock.data]);

  const toName = warehouses.data?.find((w) => w.id === toId)?.name ?? "";

  const rows = drafts
    .map((draft) => ({ draft, stock: stockByKey.get(draft.key) }))
    .filter((r): r is { draft: Draft; stock: TransferableLine } => r.stock !== undefined);
  const problems = rows.map((r) => lineProblem(r.draft, r.stock));
  const totalUnits = rows.reduce(
    (sum, r) => sum + (asCount(r.draft.fromPlaced) || 0) + (asCount(r.draft.fromUnplaced) || 0),
    0,
  );
  const ready = fromId !== "" && toId !== "" && fromId !== toId && rows.length > 0 && problems.every((p) => p === null);

  const request = (): TransferRequest => ({
    requestId,
    fromWarehouseId: fromId,
    toWarehouseId: toId,
    notes: notes.trim() || undefined,
    lines: rows.map((r) => ({
      productId: r.stock.productId,
      variantId: r.stock.variantId,
      fromPlaced: asCount(r.draft.fromPlaced),
      fromUnplaced: asCount(r.draft.fromUnplaced),
    })),
  });

  const preview = useMutation({
    mutationFn: () => previewTransfer(request()),
    onSuccess: (result) => setReview(result),
  });

  const confirm = useMutation({
    mutationFn: () => createTransfer(request()),
    onSuccess: (transfer) => {
      // Stock changed at both ends: every warehouse view, the transferable figures, availability and the history.
      queryClient.invalidateQueries({ queryKey: masterDataKeys.warehouses });
      queryClient.invalidateQueries({ queryKey: masterDataKeys.products });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.availability });
      queryClient.invalidateQueries({ queryKey: transferKeys.lists });
      queryClient.invalidateQueries({ queryKey: transferKeys.transferable(transfer.fromWarehouseId) });
      queryClient.invalidateQueries({ queryKey: transferKeys.transferable(transfer.toWarehouseId) });
      toast.success(`${transfer.transferNumber} completed`, {
        description: `${formatCount(transfer.units)} moved to ${transfer.toWarehouseName}, unplaced.`,
      });
      setReview(null);
      setDone(transfer);
    },
  });

  const changeFrom = (id: string) => {
    setFromId(id);
    setDrafts([]);
    if (toId === id) setToId("");
  };

  const startAgain = () => {
    setRequestId(crypto.randomUUID());
    setDrafts([]);
    setNotes("");
    setDone(null);
    confirm.reset();
    preview.reset();
  };

  if (done) {
    return (
      <div className="space-y-4">
        <PageHeader title="Stock transfer completed" />
        <Card className="space-y-3 p-5">
          <p className="flex items-center gap-2 text-base font-medium">
            <CheckCircle2 className="size-5 text-[var(--success)]" />
            {done.transferNumber}: {formatCount(done.units)} unit{done.units === 1 ? "" : "s"} moved from{" "}
            {done.fromWarehouseName} to {done.toWarehouseName}.
          </p>
          <p className="text-sm text-muted-foreground">
            Everything arrived unplaced. Give it a location on {done.toWarehouseName}&apos;s &ldquo;Where it is kept&rdquo;
            tab.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/inventory/stock-transfers/view?id=${done.id}`} className={buttonVariants()}>
              See the transfer
            </Link>
            <Link
              href={`/master-data/warehouses?id=${done.toWarehouseId}&tab=placement`}
              className={buttonVariants({ variant: "outline" })}
            >
              Place them in {done.toWarehouseName}
            </Link>
            <Button variant="outline" onClick={startAgain}>
              Make another transfer
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const confirmError =
    confirm.error instanceof ApiError && confirm.error.status === 409
      ? "Someone changed this stock at the same moment. Close this and review the transfer again."
      : confirm.error instanceof Error
        ? confirm.error.message
        : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="New stock transfer"
        description="Move stock from one warehouse to another. It arrives unplaced; nothing changes until you confirm."
        actions={
          <Link href="/inventory/stock-transfers" className={buttonVariants({ variant: "outline" })}>
            <ArrowLeft />
            All transfers
          </Link>
        }
      />

      <Card className="grid gap-4 p-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <Field label="From warehouse" required>
          {(props) => (
            <Select {...props} value={fromId} onChange={(event) => changeFrom(event.target.value)}>
              <option value="">Choose a warehouse</option>
              {active.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <ArrowRight className="mx-auto mb-2.5 hidden size-5 text-muted-foreground sm:block" aria-hidden />
        <Field label="To warehouse" required>
          {(props) => (
            <Select {...props} value={toId} onChange={(event) => setToId(event.target.value)}>
              <option value="">Choose a warehouse</option>
              {active
                .filter((w) => w.id !== fromId)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        {warehouses.isError ? (
          <Alert tone="error" title="Could not load the warehouses" className="sm:col-span-3" />
        ) : null}
      </Card>

      {fromId ? (
        <Card className="space-y-4 p-4">
          {stock.isError ? (
            <Alert tone="error" title={stock.error instanceof Error ? stock.error.message : "Could not load the stock"}>
              <Button variant="outline" size="sm" onClick={() => stock.refetch()}>
                Try again
              </Button>
            </Alert>
          ) : null}

          {rows.length ? (
            <TableWrapper>
              <Table>
                <THead>
                  <tr>
                    <TH>Product</TH>
                    <TH className="text-right">In stock</TH>
                    <TH className="text-right">Out on rent</TH>
                    <TH className="text-right">Placed</TH>
                    <TH className="text-right">Unplaced</TH>
                    <TH className="text-right">Can move now</TH>
                    <TH className="w-28">From placed</TH>
                    <TH className="w-28">From unplaced</TH>
                    <TH className="text-right">Total</TH>
                    <TH className="w-10" />
                  </tr>
                </THead>
                <TBody>
                  {rows.map(({ draft, stock: s }, index) => {
                    const problem = problems[index];
                    const shared = s.movablePlaced + s.movableUnplaced > s.movableNow;
                    const update = (patch: Partial<Draft>) =>
                      setDrafts((all) => all.map((d) => (d.key === draft.key ? { ...d, ...patch } : d)));
                    return (
                      <TR key={draft.key}>
                        <TD className="max-w-60">
                          <span className="block font-medium">{lineName(s)}</span>
                          {s.variantSku || s.sku ? (
                            <span className="block font-mono text-[0.7rem] text-muted-foreground">
                              {s.variantSku ?? s.sku}
                            </span>
                          ) : null}
                          {problem ? (
                            <span className="mt-1 block text-xs text-destructive" role="alert">
                              {problem}
                            </span>
                          ) : shared ? (
                            <span className="mt-1 block text-xs text-muted-foreground">
                              Up to {formatCount(s.movableNow)} in total from placed and unplaced
                              {s.onRent > 0 ? `: ${formatCount(s.onRent)} are out on rent` : ""}.
                            </span>
                          ) : null}
                        </TD>
                        <TD className="tabular text-right">{formatCount(s.owned)}</TD>
                        <TD className="tabular text-right">{formatCount(s.onRent)}</TD>
                        <TD className="tabular text-right">{formatCount(s.placed)}</TD>
                        <TD className="tabular text-right">{formatCount(s.unplaced)}</TD>
                        <TD className="tabular text-right font-semibold">{formatCount(s.movableNow)}</TD>
                        <TD>
                          <Input
                            inputMode="numeric"
                            value={draft.fromPlaced}
                            onChange={(event) => update({ fromPlaced: event.target.value })}
                            placeholder="0"
                            disabled={s.movablePlaced === 0}
                            aria-label={`From placed stock, ${lineName(s)}, up to ${s.movablePlaced}`}
                            aria-invalid={problem !== null}
                            className="tabular text-right"
                          />
                        </TD>
                        <TD>
                          <Input
                            inputMode="numeric"
                            value={draft.fromUnplaced}
                            onChange={(event) => update({ fromUnplaced: event.target.value })}
                            placeholder="0"
                            disabled={s.movableUnplaced === 0}
                            aria-label={`From unplaced stock, ${lineName(s)}, up to ${s.movableUnplaced}`}
                            aria-invalid={problem !== null}
                            className="tabular text-right"
                          />
                        </TD>
                        <TD className="tabular text-right font-semibold">
                          {formatCount((asCount(draft.fromPlaced) || 0) + (asCount(draft.fromUnplaced) || 0))}
                        </TD>
                        <TD>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${lineName(s)}`}
                            onClick={() => setDrafts((all) => all.filter((d) => d.key !== draft.key))}
                          >
                            <Trash2 />
                          </Button>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </TableWrapper>
          ) : null}

          {drafts.length < MAX_LINES ? (
            <LinePicker
              lines={stock.data}
              pending={stock.isPending}
              taken={new Set(drafts.map((d) => d.key))}
              onPick={(line) => setDrafts((all) => [...all, { key: lineKey(line), fromPlaced: "", fromUnplaced: "" }])}
            />
          ) : null}
        </Card>
      ) : null}

      {fromId ? (
        <Card className="space-y-3 p-4">
          <Field label="Note" hint="Optional: why the stock is moving.">
            {(props) => (
              <Textarea {...props} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} rows={2} />
            )}
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {rows.length} line{rows.length === 1 ? "" : "s"} · {formatCount(totalUnits)} unit
              {totalUnits === 1 ? "" : "s"}
              {toName ? ` to ${toName}` : ""}
            </p>
            <Button disabled={!ready || preview.isPending} onClick={() => preview.mutate()}>
              {preview.isPending ? <Loader2 className="animate-spin" /> : null}
              Review transfer
            </Button>
          </div>
          {preview.error ? (
            <Alert tone="error" title={preview.error instanceof Error ? preview.error.message : "Could not check the transfer"} />
          ) : null}
        </Card>
      ) : null}

      {review ? (
        <Dialog
          open
          onClose={() => {
            if (!confirm.isPending) {
              setReview(null);
              confirm.reset();
            }
          }}
          title={`Transfer from ${review.from.name} to ${review.to.name}`}
          description="Check what will happen. Placed units come from the fullest location first; everything arrives unplaced."
          className="max-w-5xl"
          bodyClassName="max-h-[60vh] overflow-y-auto"
          footer={
            <>
              <Button
                variant="outline"
                disabled={confirm.isPending}
                onClick={() => {
                  setReview(null);
                  confirm.reset();
                }}
              >
                Back
              </Button>
              <Button disabled={!review.ok || confirm.isPending} onClick={() => confirm.mutate()}>
                {confirm.isPending ? <Loader2 className="animate-spin" /> : null}
                Confirm transfer
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {review.problems.length ? (
              <Alert tone="error" title="This transfer cannot be made as it is">
                <ul className="list-disc pl-5 text-sm">
                  {review.problems.map((p, i) => (
                    <li key={i}>{p.message}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}
            {confirmError ? <Alert tone="error" title={confirmError} /> : null}
            <TransferLines lines={review.lines} fromName={review.from.name} toName={review.to.name} />
            {review.upcomingDemand.length ? (
              <Alert tone="warning" title="Orders in the next 30 days need some of this">
                <p className="text-sm">
                  This does not stop the transfer: orders are not tied to a warehouse. Make sure the goods can still be
                  sent from where they will be.
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {review.upcomingDemand.slice(0, 10).map((d, i) => (
                    <li key={i}>
                      {d.orderNumber}: {formatCount(d.quantity)} of{" "}
                      {lineName(
                        review.lines.find((l) => l.productId === d.productId && (!d.variantId || l.variantId === d.variantId)) ?? {
                          productName: `product ${d.productId}`,
                          variantName: null,
                        },
                      )}
                      , {d.from === d.to ? d.from : `${d.from} to ${d.to}`}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null}
            {notes.trim() ? <p className="text-sm text-muted-foreground">Note: {notes.trim()}</p> : null}
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** A type-ahead over the source warehouse's stock lines. Lines with nothing that can move are shown, but cannot be picked. */
function LinePicker({
  lines,
  pending,
  taken,
  onPick,
}: {
  lines: TransferableLine[] | undefined;
  pending: boolean;
  taken: Set<string>;
  onPick: (line: TransferableLine) => void;
}) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (lines ?? []).filter(
    (line) =>
      !taken.has(lineKey(line)) &&
      line.owned > 0 &&
      words.every((word) =>
        `${line.productName} ${line.variantName ?? ""} ${line.sku ?? ""} ${line.variantSku ?? ""}`
          .toLowerCase()
          .includes(word),
      ),
  );

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">Add a product</p>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder="Search product, variant or SKU"
          aria-label="Search the product to transfer"
          className="pl-8"
        />
      </div>
      {pending ? (
        <p className="text-sm text-muted-foreground">Loading stock…</p>
      ) : !matches.length ? (
        <p className="text-sm text-muted-foreground">
          {query ? "No product matches that." : lines?.length ? "Everything this warehouse holds is already added." : "This warehouse holds no stock."}
        </p>
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {matches.slice(0, PICK_LIMIT).map((line) => (
            <li key={lineKey(line)}>
              <button
                type="button"
                disabled={line.movableNow === 0}
                onClick={() => onPick(line)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{lineName(line)}</span>
                  {line.variantSku || line.sku ? (
                    <span className="block truncate font-mono text-[0.7rem] text-muted-foreground">
                      {line.variantSku ?? line.sku}
                    </span>
                  ) : null}
                </span>
                <span className="tabular shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                  {line.movableNow === 0 ? (
                    line.onRent > 0 ? `All ${formatCount(line.onRent)} out on rent` : "Nothing to move"
                  ) : (
                    <>
                      <strong className="font-semibold text-foreground">{formatCount(line.movableNow)}</strong> can
                      move · {formatCount(line.placed)} placed · {formatCount(line.unplaced)} unplaced
                    </>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {matches.length > PICK_LIMIT ? (
        <p className="text-xs text-muted-foreground">
          Showing the first {PICK_LIMIT} of {matches.length}. Search to narrow the list.
        </p>
      ) : null}
    </div>
  );
}
