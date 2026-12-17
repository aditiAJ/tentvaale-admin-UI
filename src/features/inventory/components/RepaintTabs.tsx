"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, PaintBucket, Plus } from "lucide-react";
import {
  createRepaint,
  listPaintableStock,
  listRepaintJobs,
  repaintKeys,
  type PaintableProductStock,
  type RepaintJob,
} from "@/features/inventory/api/repaints";
import { listProducts, masterDataKeys } from "@/features/master-data/api";
import { PaintColoursDialog } from "@/features/master-data/components/PaintColoursDialog";
import type { ProductView } from "@/features/master-data/types";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { SearchSelect } from "@/components/ui/search-select";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** A product's units of one colour over its active warehouses. */
const ownedOf = (product: PaintableProductStock, colourId: number) =>
  product.warehouses
    .filter((w) => w.active)
    .reduce((sum, w) => sum + (w.colours.find((c) => c.colourId === colourId)?.quantity ?? 0), 0);

function useStock() {
  return useQuery({ queryKey: repaintKeys.stock, queryFn: ({ signal }) => listPaintableStock(signal), staleTime: 0, retry: false });
}

/**
 * The products that use repaint, with their colours, and the way to make any other product one. Setting a product up
 * opens the same colours dialog as the Products page: palette, rate and the colour of every unit in each warehouse.
 */
export function RepaintProductsTab() {
  const canSetUp = useCan("PRODUCT_EDIT");
  const stock = useStock();
  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const [adding, setAdding] = useState("");
  const [open, setOpen] = useState<ProductView | null>(null);
  const byId = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p])), [products.data]);
  const paintable = new Set((stock.data ?? []).map((p) => String(p.productId)));
  // Any product can be set up; one with real variants is refused by the dialog with the reason.
  const addable = (products.data ?? []).filter((p) => !paintable.has(p.id));

  return (
    <div className="space-y-3">
      {canSetUp ? (
        <Card className="flex flex-wrap items-center gap-2 p-3">
          <span className="text-sm font-medium">Add a product to repaint</span>
          <SearchSelect
            value={adding}
            onChange={(value) => {
              setAdding("");
              const product = byId.get(value);
              if (product) setOpen(product);
            }}
            options={addable.map((p) => ({ value: p.id, label: p.name, hint: p.sku, keywords: `${p.sku} ${p.genericName ?? ""}` }))}
            placeholder={products.isPending ? "Loading products" : "Search any product by name or SKU"}
            disabled={products.isPending}
            className="min-w-64 flex-1"
            aria-label="Product to add to repaint"
          />
        </Card>
      ) : null}

      {stock.isError ? <Alert tone="error" title={stock.error instanceof Error ? stock.error.message : "Could not load"} /> : null}
      {stock.data && stock.data.length === 0 ? (
        <Card>
          <EmptyState icon={<PaintBucket />} title="No repaint products yet" description="Add a product above, then say how many of its units are each colour." />
        </Card>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {(stock.data ?? []).map((p) => {
          const owned = p.warehouses.filter((w) => w.active).reduce((sum, w) => sum + w.owned, 0);
          return (
            <Card key={p.productId} className="space-y-2 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.sku} · {formatCount(owned)} units</p>
                </div>
                {canSetUp && byId.get(String(p.productId)) ? (
                  <Button size="sm" variant="outline" onClick={() => setOpen(byId.get(String(p.productId))!)}>
                    Colours &amp; stock
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.palette.map((c) => (
                  <Badge key={c.colourId} className="tabular">
                    {c.name} {formatCount(ownedOf(p, c.colourId))}
                  </Badge>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      {open ? (
        <PaintColoursDialog
          product={open}
          onClose={() => {
            setOpen(null);
            // The dialog saves on its own; read the counts again.
            void stock.refetch();
          }}
        />
      ) : null}
    </div>
  );
}

/** Every colour of every repaint product, per warehouse: owned, and what is out on rent there. */
export function ColourStockTab() {
  const stock = useStock();
  if (stock.isError) return <Alert tone="error" title={stock.error instanceof Error ? stock.error.message : "Could not load"} />;
  return (
    <div className="space-y-3">
      {(stock.data ?? []).map((p) => (
        <Card key={p.productId} className="p-0">
          <p className="border-b border-border px-3 py-2 text-sm font-medium">{p.name}</p>
          <TableWrapper>
            <Table>
              <THead>
                <tr>
                  <TH>Warehouse</TH>
                  {p.palette.map((c) => (
                    <TH key={c.colourId} className="text-right">{c.name}</TH>
                  ))}
                  <TH className="text-right">Owned</TH>
                  <TH className="text-right">Out on rent</TH>
                </tr>
              </THead>
              <TBody>
                {p.warehouses.map((w) => (
                  <TR key={w.warehouseId}>
                    <TD>
                      {w.name}
                      {w.active ? null : <span className="ml-1 text-xs text-muted-foreground">(switched off)</span>}
                    </TD>
                    {p.palette.map((c) => (
                      <TD key={c.colourId} className="tabular text-right">
                        {formatCount(w.colours.find((x) => x.colourId === c.colourId)?.quantity ?? 0)}
                      </TD>
                    ))}
                    <TD className="tabular text-right font-medium">{formatCount(w.owned)}</TD>
                    <TD className="tabular text-right text-muted-foreground">{formatCount(w.onRent)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrapper>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">
        Colour counts are what each warehouse owns. Units out on rent keep the colour they left in; free units for a date are shown on the quotation.
      </p>
    </div>
  );
}

/** Painting the live orders' colour plans still need, soonest event first; doing one records a repaint for the order. */
export function RepaintJobsTab() {
  const canRepaint = useCan("WAREHOUSE_STOCK");
  const jobs = useQuery({ queryKey: repaintKeys.jobs, queryFn: ({ signal }) => listRepaintJobs(signal), staleTime: 0, retry: false });
  const [doing, setDoing] = useState<{ job: RepaintJob; colourId: number } | null>(null);
  const open = (jobs.data ?? []).filter((job) => job.left > 0);

  if (jobs.isError) return <Alert tone="error" title={jobs.error instanceof Error ? jobs.error.message : "Could not load"} />;
  return (
    <div className="space-y-3">
      {jobs.data && open.length === 0 ? (
        <Card>
          <EmptyState icon={<PaintBucket />} title="Nothing to paint" description="Confirmed orders whose colour plan paints units over show here." />
        </Card>
      ) : null}
      {open.length > 0 ? (
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Event</TH>
                <TH>Order</TH>
                <TH>Product</TH>
                <TH>Paint into</TH>
                <TH>From</TH>
                <TH className="text-right">Left</TH>
              </tr>
            </THead>
            <TBody>
              {open.map((job) => (
                <TR key={`${job.orderId}-${job.productId}-${job.colourId}`}>
                  <TD className="tabular whitespace-nowrap">{job.eventDate ?? "—"}</TD>
                  <TD>
                    <Link href={`/orders?id=${job.orderId}`} className="underline">{job.orderNumber}</Link>
                  </TD>
                  <TD>{job.productName}</TD>
                  <TD className="font-medium">{job.colour}</TD>
                  <TD>
                    <div className="flex flex-col gap-1">
                      {job.sources.map((s) => {
                        const left = s.planned - s.done;
                        return (
                          <span key={s.colourId} className="flex items-center gap-2">
                            <span className="tabular">{s.colour}: {s.done}/{s.planned} done</span>
                            {left > 0 && canRepaint ? (
                              <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setDoing({ job, colourId: s.colourId })}>
                                Mark done
                              </Button>
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                  </TD>
                  <TD className="tabular text-right font-medium">{formatCount(job.left)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
      ) : null}
      {doing ? <JobDialog job={doing.job} fromColourId={doing.colourId} onClose={() => setDoing(null)} /> : null}
    </div>
  );
}

/** Records painting done ahead of dispatch for an order; dispatch then counts it as painted earlier. */
function JobDialog({ job, fromColourId, onClose }: { job: RepaintJob; fromColourId: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const stock = useStock();
  const source = job.sources.find((s) => s.colourId === fromColourId)!;
  const product = stock.data?.find((p) => p.productId === job.productId);
  const warehouses = (product?.warehouses ?? []).filter((w) => w.active);
  const [warehouseId, setWarehouseId] = useState("");
  const [quantity, setQuantity] = useState(String(source.planned - source.done));
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const chosen = warehouses.find((w) => String(w.warehouseId) === warehouseId);

  const save = useMutation({
    mutationFn: () =>
      createRepaint({
        requestId,
        productId: job.productId,
        warehouseId: Number(warehouseId),
        fromColourId,
        toColourId: job.colourId,
        quantity: Number(quantity),
        notes: `For order ${job.orderNumber}`,
        orderId: job.orderId,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: repaintKeys.jobs });
      queryClient.invalidateQueries({ queryKey: repaintKeys.stock });
      queryClient.invalidateQueries({ queryKey: repaintKeys.history });
      toast.success(`${formatCount(r.quantity)} painted ${r.toColour} for ${job.orderNumber}`);
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not record the repaint."),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Paint ${source.colour} into ${job.colour}`}
      description={`${job.productName} for order ${job.orderNumber}.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button
            onClick={() => {
              if (!warehouseId) return setError("Choose the warehouse.");
              if (!/^\d+$/.test(quantity.trim()) || Number(quantity) < 1) return setError("Enter how many were painted.");
              setError(null);
              save.mutate();
            }}
            disabled={save.isPending}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Record repaint
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <Alert tone="error" title={error} /> : null}
        <Field label="Warehouse" required>
          {(props) => (
            <Select {...props} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">Choose a warehouse</option>
              {warehouses.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
                  {w.name} ({formatCount(w.colours.find((c) => c.colourId === fromColourId)?.quantity ?? 0)} {source.colour})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Units painted" required hint={chosen ? `${formatCount(Math.max(chosen.owned - chosen.onRent, 0))} of this product are in the warehouse now` : undefined}>
          {(props) => <Input {...props} value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="numeric" />}
        </Field>
      </div>
    </Dialog>
  );
}
