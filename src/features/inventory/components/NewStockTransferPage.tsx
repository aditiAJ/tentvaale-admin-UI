"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Search } from "lucide-react";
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
import { cn } from "@/lib/utils";

/** How many products the "Add products" list shows at a time; "Show more" adds this many again. */
const PAGE = 40;
const MAX_LINES = 200;
const CHECKBOX = "size-4 shrink-0 cursor-pointer accent-[var(--primary)] disabled:cursor-not-allowed";

/** One product being transferred. Quantities stay as typed until checked, so an empty box is not silently 0. */
interface Draft {
  key: string;
  fromPlaced: string;
  fromUnplaced: string;
  /** For a paintable product: units of each colour, as typed. */
  colours: Record<number, string>;
  /** Set once a box is typed in; an untouched line does not shout "enter how many" until Review is pressed. */
  touched: boolean;
}

const asCount = (value: string) => (value.trim() === "" ? 0 : Number(value));
const newDraft = (key: string): Draft => ({ key, fromPlaced: "", fromUnplaced: "", colours: {}, touched: false });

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
  if (stock.paintable) {
    for (const c of stock.colours) {
      const n = asCount(draft.colours[c.colourId] ?? "");
      if (!Number.isInteger(n) || n < 0 || n > c.quantity) return `Only ${formatCount(c.quantity)} ${c.name} are there.`;
    }
    const painted = stock.colours.reduce((sum, c) => sum + asCount(draft.colours[c.colourId] ?? ""), 0);
    if (painted !== placed + unplaced) {
      return `Say the colour of all ${formatCount(placed + unplaced)} units (${formatCount(painted)} given).`;
    }
  }
  return null;
}

/**
 * Moves stock from one warehouse to another (ADR-018). Staff tick the products to move, then say per product how many
 * come from placed stock and how many from unplaced stock; the system takes placed units from the fullest location first
 * and everything arrives unplaced. Nothing changes until the review is confirmed. `initial` comes from the link on a
 * warehouse's Stock tab.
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
  // The product named by the link from a warehouse's Stock tab starts ticked; a line the warehouse does not hold is
  // simply not shown (rows below keep only lines with stock).
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    initial.fromWarehouseId && initial.productId
      ? [newDraft(lineKey({ productId: initial.productId, variantId: initial.variantId || null }))]
      : [],
  );
  const [notes, setNotes] = useState("");
  /** Turned on by pressing Review with something missing: every line then says what it needs. */
  const [showAllProblems, setShowAllProblems] = useState(false);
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

  /**
   * The stock line a draft means. A link may name a product without its variant ("12:"); that means the product's only
   * line in this warehouse, and nothing when it has several.
   */
  const stockOf = (key: string): TransferableLine | undefined => {
    const exact = stockByKey.get(key);
    if (exact || !key.endsWith(":")) return exact;
    const productId = key.slice(0, -1);
    const candidates = (stock.data ?? []).filter((s) => s.productId === productId);
    return candidates.length === 1 ? candidates[0] : undefined;
  };
  const rows = drafts
    .map((draft) => ({ draft, stock: stockOf(draft.key) }))
    .filter((r): r is { draft: Draft; stock: TransferableLine } => r.stock !== undefined);
  const problems = rows.map((r) => lineProblem(r.draft, r.stock));
  const totalUnits = rows.reduce(
    (sum, r) => sum + (asCount(r.draft.fromPlaced) || 0) + (asCount(r.draft.fromUnplaced) || 0),
    0,
  );
  const warehousesChosen = fromId !== "" && toId !== "" && fromId !== toId;
  const ready = warehousesChosen && rows.length > 0 && problems.every((p) => p === null);
  // Ticked lines, by the stock line they resolve to (so a draft made from a link without a variant still shows ticked).
  const selected = new Set(rows.map((r) => lineKey(r.stock)));

  const toggle = (line: TransferableLine) => {
    const key = lineKey(line);
    const draftKeys = new Set(rows.filter((r) => lineKey(r.stock) === key).map((r) => r.draft.key));
    setDrafts((all) =>
      draftKeys.size ? all.filter((d) => !draftKeys.has(d.key)) : [...all, newDraft(key)],
    );
  };
  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...patch, touched: true } : d)));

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
      colours: r.stock.paintable
        ? r.stock.colours
            .map((c) => ({ colourId: c.colourId, quantity: asCount(r.draft.colours[c.colourId] ?? "") }))
            .filter((c) => c.quantity > 0)
        : undefined,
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

  const startReview = () => {
    if (!ready) {
      setShowAllProblems(true);
      return;
    }
    preview.mutate();
  };

  const changeFrom = (id: string) => {
    setFromId(id);
    setDrafts([]);
    setShowAllProblems(false);
    if (toId === id) setToId("");
  };

  const startAgain = () => {
    setRequestId(crypto.randomUUID());
    setDrafts([]);
    setNotes("");
    setShowAllProblems(false);
    setDone(null);
    confirm.reset();
    preview.reset();
  };

  if (done) {
    return (
      <div className="space-y-4">
        <PageHeader title="Stock transfer completed" />
        <Card className="space-y-3 p-4 sm:p-5">
          <p className="flex items-start gap-2 text-base font-medium">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[var(--success)]" />
            <span>
              {done.transferNumber}: {formatCount(done.units)} unit{done.units === 1 ? "" : "s"} moved from{" "}
              {done.fromWarehouseName} to {done.toWarehouseName}.
            </span>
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

  // What still stops a review, said once at the bottom when Review was pressed too early.
  const missing = !fromId
    ? "Choose the warehouse to move from."
    : !toId
      ? "Choose the warehouse to move to."
      : rows.length === 0
        ? "Tick at least one product."
        : problems.some((p) => p !== null)
          ? "Fix the products marked in red."
          : null;

  return (
    <div className="space-y-3 pb-20 sm:space-y-4 sm:pb-0">
      <PageHeader
        title="New stock transfer"
        description="Move stock from one warehouse to another. It arrives unplaced; nothing changes until you confirm."
        actions={
          <Link href="/inventory/stock-transfers" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft />
            All transfers
          </Link>
        }
      />

      <Card className="grid gap-3 p-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end sm:gap-4 sm:p-4">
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
        <ArrowDown className="mx-auto -my-1 size-4 text-muted-foreground sm:hidden" aria-hidden />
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
        <>
          {stock.isError ? (
            <Alert tone="error" title={stock.error instanceof Error ? stock.error.message : "Could not load the stock"}>
              <Button variant="outline" size="sm" onClick={() => stock.refetch()}>
                Try again
              </Button>
            </Alert>
          ) : null}

          {rows.length ? (
            <section className="space-y-2" aria-label="Products to transfer">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="text-sm font-semibold">
                  To transfer <span className="font-normal text-muted-foreground">({rows.length})</span>
                </h2>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setDrafts([])}
                >
                  Clear all
                </button>
              </div>
              {/* One header for every row on a wide screen; a phone labels the boxes inside each card instead. */}
              <div
                className={cn(LINE_GRID, "hidden px-3 text-[0.7rem] font-medium uppercase tracking-wide text-muted-foreground lg:grid")}
                aria-hidden
              >
                <span />
                <span>Product</span>
                <span>Can move now</span>
                <span>From placed</span>
                <span>From unplaced</span>
                <span className="text-right">Total</span>
                <span />
              </div>
              <ul className="space-y-1.5">
                {rows.map(({ draft, stock: s }, index) => (
                  <SelectedLine
                    key={draft.key}
                    draft={draft}
                    stock={s}
                    problem={draft.touched || showAllProblems ? problems[index] : null}
                    onRemove={() => toggle(s)}
                    onChange={(patch) => update(draft.key, patch)}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          {drafts.length < MAX_LINES ? (
            <ProductChecklist
              lines={stock.data}
              pending={stock.isPending}
              selected={selected}
              onToggle={toggle}
              nothingYet={rows.length === 0}
            />
          ) : null}

          <Card className="space-y-3 p-3 sm:p-4">
            <Field label="Note" hint="Optional: why the stock is moving.">
              {(props) => (
                <Textarea
                  {...props}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={1000}
                  rows={2}
                />
              )}
            </Field>
          </Card>

          {/* The total and Review stay in reach: a bar stuck to the bottom of a phone, an ordinary row on a wide screen. */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-3 py-2 backdrop-blur sm:static sm:rounded-lg sm:border sm:bg-card sm:px-4 sm:py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-sm">
                <strong className="tabular">{formatCount(totalUnits)}</strong>{" "}
                <span className="text-muted-foreground">
                  unit{totalUnits === 1 ? "" : "s"} · {rows.length} product{rows.length === 1 ? "" : "s"}
                  {toName ? <span className="hidden sm:inline"> to {toName}</span> : null}
                </span>
              </p>
              <Button disabled={preview.isPending || rows.length === 0} onClick={startReview}>
                {preview.isPending ? <Loader2 className="animate-spin" /> : null}
                Review transfer
              </Button>
            </div>
            {showAllProblems && missing ? <p className="pt-1 text-xs text-destructive">{missing}</p> : null}
            {preview.error ? (
              <p className="pt-1 text-xs text-destructive">
                {preview.error instanceof Error ? preview.error.message : "Could not check the transfer"}
              </p>
            ) : null}
          </div>
        </>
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

/**
 * The columns of a ticked product on a wide screen, shared by the header row and every line so they line up:
 * checkbox · product · can move · from placed · from unplaced · total · move all.
 */
const LINE_GRID = "lg:grid-cols-[1.25rem_minmax(0,1fr)_10rem_7.5rem_7.5rem_3.5rem_6.5rem] lg:items-center lg:gap-x-3";

/**
 * A quantity box with its limit inside it ("20 / 20"), so no line under the box is needed. Off, showing "/ 0", when that
 * kind of stock has nothing that can move. Its label shows above it on a phone; a wide screen has the header row.
 */
function QuantityBox({
  label,
  value,
  max,
  invalid,
  productName,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  invalid: boolean;
  productName: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-0.5 block text-[0.7rem] font-medium text-muted-foreground lg:sr-only">{label}</span>
      <span className="relative block">
        <Input
          inputMode="numeric"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="0"
          disabled={max === 0}
          title={max === 0 ? "None of this kind of stock can move" : `Up to ${formatCount(max)}`}
          aria-label={`${label} stock, ${productName}, up to ${max}`}
          aria-invalid={invalid}
          className="tabular h-8 pr-12 text-right"
        />
        <span className="tabular pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[0.7rem] text-muted-foreground">
          / {formatCount(max)}
        </span>
      </span>
    </label>
  );
}

/**
 * A ticked product. Wide screen: one row under the shared header. Phone: three short lines; name (and Move all), what
 * can move, then the two boxes with the total. The name always wraps rather than being cut.
 */
function SelectedLine({
  draft,
  stock: s,
  problem,
  onRemove,
  onChange,
}: {
  draft: Draft;
  stock: TransferableLine;
  problem: string | null;
  onRemove: () => void;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const name = lineName(s);
  const total = (asCount(draft.fromPlaced) || 0) + (asCount(draft.fromUnplaced) || 0);
  const shared = s.movablePlaced + s.movableUnplaced > s.movableNow;
  const moveAll = () => {
    const placed = s.movablePlaced;
    onChange({
      fromPlaced: String(placed),
      fromUnplaced: String(Math.min(s.movableUnplaced, s.movableNow - placed)),
      // Colours can be filled in only when everything moves; otherwise which colours stay is staff's call.
      colours:
        s.movableNow === s.owned ? Object.fromEntries(s.colours.map((c) => [c.colourId, String(c.quantity)])) : {},
    });
  };
  const note = problem ?? (shared ? `Up to ${formatCount(s.movableNow)} in total from placed and unplaced${s.onRent > 0 ? `: ${formatCount(s.onRent)} are out on rent` : ""}.` : null);

  return (
    <li
      className={cn(
        "grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 rounded-lg border bg-card px-3 py-2.5 lg:py-2",
        LINE_GRID,
        problem ? "border-destructive/60" : "border-border",
      )}
    >
      <input
        type="checkbox"
        checked
        onChange={onRemove}
        aria-label={`Remove ${name} from the transfer`}
        title="Untick to remove"
        className={cn(CHECKBOX, "mt-0.5 lg:col-start-1 lg:row-start-1 lg:mt-0")}
      />

      <div className="min-w-0 lg:col-start-2 lg:row-start-1">
        <p className="text-sm font-medium leading-snug wrap-break-word">{name}</p>
        {s.variantSku || s.sku ? (
          <p className="font-mono text-[0.7rem] text-muted-foreground break-all">{s.variantSku ?? s.sku}</p>
        ) : null}
      </div>

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="col-start-3 row-start-1 -mr-1 h-7 px-2 text-xs lg:col-start-7 lg:mr-0 lg:justify-self-end"
        onClick={moveAll}
      >
        Move all {formatCount(s.movableNow)}
      </Button>

      <p className="col-span-2 col-start-2 text-xs text-muted-foreground lg:col-span-1 lg:col-start-3 lg:row-start-1">
        <span className="tabular">
          <strong className="text-sm font-semibold text-foreground">{formatCount(s.movableNow)}</strong> can move
        </span>
        <span className="tabular lg:block">
          <span className="lg:hidden"> · </span>
          {formatCount(s.placed)} placed · {formatCount(s.unplaced)} unplaced
          {s.onRent > 0 ? ` · ${formatCount(s.onRent)} on rent` : ""}
        </span>
      </p>

      {/* Phone: the two boxes and the total share one line. Wide screen: "contents" lets each take its own column. */}
      <div className="col-span-2 col-start-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[10rem_10rem_auto] sm:justify-start sm:gap-3 lg:contents">
        <div className="lg:col-start-4 lg:row-start-1">
          <QuantityBox
            label="From placed"
            value={draft.fromPlaced}
            max={s.movablePlaced}
            invalid={problem !== null}
            productName={name}
            onChange={(value) => onChange({ fromPlaced: value })}
          />
        </div>
        <div className="lg:col-start-5 lg:row-start-1">
          <QuantityBox
            label="From unplaced"
            value={draft.fromUnplaced}
            max={s.movableUnplaced}
            invalid={problem !== null}
            productName={name}
            onChange={(value) => onChange({ fromUnplaced: value })}
          />
        </div>
        <p className="tabular pb-1.5 text-right text-sm lg:col-start-6 lg:row-start-1 lg:pb-0">
          <span className="text-muted-foreground lg:hidden">Total </span>
          <strong className="font-semibold">{formatCount(total)}</strong>
        </p>
      </div>

      {s.paintable ? (
        <div className="col-span-2 col-start-2 flex flex-wrap items-end gap-2 lg:col-span-6 lg:col-start-2">
          <span className="pb-1.5 text-xs font-medium text-muted-foreground">Colours</span>
          {s.colours.map((c) => (
            <div key={c.colourId} className="w-28">
              <span className="mb-0.5 block truncate text-[0.7rem] text-muted-foreground">{c.name}</span>
              <span className="relative block">
                <Input
                  inputMode="numeric"
                  placeholder="0"
                  value={draft.colours[c.colourId] ?? ""}
                  onChange={(e) => onChange({ colours: { ...draft.colours, [c.colourId]: e.target.value } })}
                  aria-label={`${c.name} units of ${name}, up to ${c.quantity}`}
                  className="tabular h-8 pr-10 text-right"
                />
                <span className="tabular pointer-events-none absolute inset-y-0 right-2 flex items-center text-[0.7rem] text-muted-foreground">
                  / {formatCount(c.quantity)}
                </span>
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {note ? (
        <p
          className={cn(
            "col-span-2 col-start-2 text-xs lg:col-span-6 lg:col-start-2",
            problem ? "text-destructive" : "text-muted-foreground",
          )}
          role={problem ? "alert" : undefined}
        >
          {note}
        </p>
      ) : null}
    </li>
  );
}

/**
 * Every product the source warehouse holds, each with a checkbox: tick to add it to the transfer, untick to take it
 * off. Products with nothing that can move are shown greyed with the reason. Searchable; long lists grow with "Show more".
 */
function ProductChecklist({
  lines,
  pending,
  selected,
  onToggle,
  nothingYet,
}: {
  lines: TransferableLine[] | undefined;
  pending: boolean;
  selected: Set<string>;
  onToggle: (line: TransferableLine) => void;
  nothingYet: boolean;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (lines ?? []).filter(
    (line) =>
      line.owned > 0 &&
      words.every((word) =>
        `${line.productName} ${line.variantName ?? ""} ${line.sku ?? ""} ${line.variantSku ?? ""}`
          .toLowerCase()
          .includes(word),
      ),
  );

  return (
    <Card className="space-y-2 p-3 sm:p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{nothingYet ? "Tick the products to move" : "Add more products"}</h2>
        {lines ? (
          <span className="text-xs text-muted-foreground">
            {formatCount(matches.length)} product{matches.length === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShown(PAGE);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder="Search product, variant or SKU"
          aria-label="Search the product to transfer"
          className="pl-8"
        />
      </div>

      {pending ? (
        <p className="py-2 text-sm text-muted-foreground">Loading stock…</p>
      ) : !matches.length ? (
        <p className="py-2 text-sm text-muted-foreground">
          {query ? "No product matches that." : "This warehouse holds no stock."}
        </p>
      ) : (
        <>
          <ul className="max-h-112 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {matches.slice(0, shown).map((line) => {
              const key = lineKey(line);
              const ticked = selected.has(key);
              const blocked = line.movableNow === 0 && !ticked;
              return (
                <li key={key}>
                  <label
                    className={cn(
                      "flex items-start gap-3 px-3 py-2 transition-colors",
                      blocked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/60",
                      ticked && "bg-primary/5",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={ticked}
                      disabled={blocked}
                      onChange={() => onToggle(line)}
                      aria-label={`${ticked ? "Remove" : "Add"} ${lineName(line)}`}
                      className={cn(CHECKBOX, "mt-0.5")}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium leading-snug wrap-break-word">{lineName(line)}</span>
                        {line.variantSku || line.sku ? (
                          <span className="block font-mono text-[0.7rem] text-muted-foreground break-all">
                            {line.variantSku ?? line.sku}
                          </span>
                        ) : null}
                      </span>
                      <span className="tabular shrink-0 text-xs text-muted-foreground sm:text-right">
                        {line.movableNow === 0 ? (
                          line.onRent > 0 ? `All ${formatCount(line.onRent)} out on rent` : "Nothing to move"
                        ) : (
                          <>
                            <strong className="font-semibold text-foreground">{formatCount(line.movableNow)}</strong> can
                            move · {formatCount(line.placed)} placed · {formatCount(line.unplaced)} unplaced
                          </>
                        )}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {matches.length > shown ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Showing {formatCount(shown)} of {formatCount(matches.length)}. Search to narrow the list.
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                Show {formatCount(Math.min(PAGE, matches.length - shown))} more
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
