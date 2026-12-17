"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Loader2, PaintBucket } from "lucide-react";
import { createRepaint, listPaintableStock, listRepaints, repaintKeys } from "@/features/inventory/api/repaints";
import { transferKeys } from "@/features/inventory/api/transfers";
import { useCan } from "@/features/auth";
import { PageHeader } from "@/components/page-header";
import { ColourStockTab, RepaintJobsTab, RepaintProductsTab } from "@/features/inventory/components/RepaintTabs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const blank = { productId: "", warehouseId: "", from: "", to: "", quantity: "", cost: "", notes: "" };

type Tab = "products" | "stock" | "jobs" | "work";

const TABS: { key: Tab; label: string }[] = [
  { key: "products", label: "Repaint products" },
  { key: "stock", label: "Colour stock" },
  { key: "jobs", label: "Repaint jobs" },
  { key: "work", label: "Repaint & history" },
];

/**
 * The Repaint area (repaint refinement): the products that use repaint and their colour counts, the painting live
 * orders' colour plans need, and recording repaints with their history.
 */
export function RepaintPage() {
  const [tab, setTab] = useState<Tab>("products");
  return (
    <div className="space-y-4">
      <PageHeader title="Repaint" description="Products sold in a choice of colours: their colour stock, the painting orders need, and every repaint." />
      <div role="tablist" aria-label="Repaint" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "products" ? <RepaintProductsTab /> : tab === "stock" ? <ColourStockTab /> : tab === "jobs" ? <RepaintJobsTab /> : <RepaintWork />}
    </div>
  );
}

/** Record that some units of a paintable product are now another colour, and see every repaint so far. */
function RepaintWork() {
  const canRepaint = useCan("WAREHOUSE_STOCK");
  const queryClient = useQueryClient();
  const [form, setForm] = useState(blank);
  const [doneOn, setDoneOn] = useState(today);
  // One id per repaint being entered: a retry after a lost answer cannot repaint twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const stock = useQuery({ queryKey: repaintKeys.stock, queryFn: ({ signal }) => listPaintableStock(signal), staleTime: 0, retry: false });
  const history = useQuery({ queryKey: repaintKeys.history, queryFn: ({ signal }) => listRepaints(signal), staleTime: 0, retry: false });

  const product = stock.data?.find((p) => String(p.productId) === form.productId);
  const warehouse = product?.warehouses.find((w) => String(w.warehouseId) === form.warehouseId);
  const from = warehouse?.colours.find((c) => String(c.colourId) === form.from);
  const here = warehouse ? Math.max(warehouse.owned - warehouse.onRent, 0) : 0;
  const most = from ? Math.min(from.quantity, here) : 0;
  const quantity = Number(form.quantity);
  const problem =
    form.quantity === ""
      ? null
      : !Number.isInteger(quantity) || quantity < 1
        ? "Enter a whole number, 1 or more."
        : from && quantity > most
          ? `Only ${formatCount(most)} ${from.name} can be painted now${warehouse && warehouse.onRent > 0 ? ` (${formatCount(warehouse.onRent)} are out on rent)` : ""}.`
          : null;
  const ready = !!from && form.to !== "" && quantity >= 1 && problem === null;
  const set = (patch: Partial<typeof blank>) => setForm((f) => ({ ...f, ...patch }));

  const save = useMutation({
    mutationFn: () =>
      createRepaint({
        requestId,
        productId: Number(form.productId),
        warehouseId: Number(form.warehouseId),
        fromColourId: Number(form.from),
        toColourId: Number(form.to),
        quantity,
        cost: form.cost === "" ? undefined : Number(form.cost),
        doneOn: doneOn || undefined,
        notes: form.notes.trim() || undefined,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: repaintKeys.stock });
      queryClient.invalidateQueries({ queryKey: repaintKeys.history });
      queryClient.invalidateQueries({ queryKey: transferKeys.transferable(form.warehouseId) });
      queryClient.invalidateQueries({ queryKey: ["master-data", "product-finish"] });
      toast.success(`${formatCount(r.quantity)} painted ${r.toColour}`);
      setForm((f) => ({ ...blank, productId: f.productId, warehouseId: f.warehouseId }));
      setRequestId(crypto.randomUUID());
    },
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Record units painted a different colour. The quantity owned does not change.</p>

      {stock.isError ? <Alert tone="error" title={stock.error instanceof Error ? stock.error.message : "Could not load"} /> : null}

      {stock.data && stock.data.length === 0 ? (
        <Card>
          <EmptyState icon={<PaintBucket />} title="No paintable products" description="Mark a product paintable with the paint bucket button on the Products page." />
        </Card>
      ) : canRepaint ? (
        <Card className="space-y-3 p-3 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Product" required>
              {(props) => (
                <Select {...props} value={form.productId} onChange={(e) => setForm({ ...blank, productId: e.target.value })}>
                  <option value="">Choose a paintable product</option>
                  {(stock.data ?? []).map((p) => (
                    <option key={p.productId} value={p.productId}>{p.name}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Warehouse" required>
              {(props) => (
                <Select {...props} value={form.warehouseId} onChange={(e) => set({ warehouseId: e.target.value, from: "", quantity: "" })}>
                  <option value="">Choose a warehouse</option>
                  {(product?.warehouses ?? []).filter((w) => w.active).map((w) => (
                    <option key={w.warehouseId} value={w.warehouseId}>{w.name}</option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          {warehouse ? (
            <p className="text-xs text-muted-foreground">
              Owns {formatCount(warehouse.owned)}
              {warehouse.onRent > 0 ? ` · ${formatCount(warehouse.onRent)} out on rent` : ""} ·{" "}
              {warehouse.colours.map((c) => `${formatCount(c.quantity)} ${c.name}`).join(", ")}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_8rem] sm:items-end">
            <Field label="From colour" required>
              {(props) => (
                <Select {...props} value={form.from} onChange={(e) => set({ from: e.target.value })}>
                  <option value="">Choose</option>
                  {(warehouse?.colours ?? []).map((c) => (
                    <option key={c.colourId} value={c.colourId}>{c.name} ({c.quantity})</option>
                  ))}
                </Select>
              )}
            </Field>
            <ArrowRight className="mx-auto mb-2.5 hidden size-4 text-muted-foreground sm:block" aria-hidden />
            <Field label="Paint them" required>
              {(props) => (
                <Select {...props} value={form.to} onChange={(e) => set({ to: e.target.value })}>
                  <option value="">Choose</option>
                  {(product?.palette ?? []).filter((c) => String(c.colourId) !== form.from).map((c) => (
                    <option key={c.colourId} value={c.colourId}>{c.name}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Units" required>
              {(props) => (
                <Input {...props} inputMode="numeric" value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} className="tabular text-right" />
              )}
            </Field>
          </div>
          {problem ? <p className="text-xs text-destructive">{problem}</p> : null}

          <div className="grid gap-3 sm:grid-cols-[10rem_10rem_1fr]">
            <Field label="Done on">
              {(props) => <Input {...props} type="date" max={today()} value={doneOn} onChange={(e) => setDoneOn(e.target.value)} />}
            </Field>
            <Field label="Our cost (₹)">
              {(props) => <Input {...props} inputMode="decimal" value={form.cost} onChange={(e) => set({ cost: e.target.value })} />}
            </Field>
            <Field label="Note">
              {(props) => <Input {...props} maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />}
            </Field>
          </div>

          {save.error ? <Alert tone="error" title={save.error instanceof Error ? save.error.message : "Could not save"} /> : null}
          <div className="flex justify-end">
            <Button disabled={!ready || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? <Loader2 className="animate-spin" /> : <PaintBucket />}
              Record repaint
            </Button>
          </div>
        </Card>
      ) : null}

      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Done on</TH>
                <TH>Product</TH>
                <TH>Warehouse</TH>
                <TH>Colour</TH>
                <TH className="text-right">Units</TH>
                <TH className="text-right">Cost</TH>
                <TH>By</TH>
              </tr>
            </THead>
            <TBody>
              {(history.data ?? []).map((r) => (
                <TR key={r.id}>
                  <TD className="tabular whitespace-nowrap text-muted-foreground">{r.doneOn}</TD>
                  <TD>
                    {r.productName}
                    {r.notes ? <span className="block text-xs text-muted-foreground">{r.notes}</span> : null}
                  </TD>
                  <TD>{r.warehouseName}</TD>
                  <TD className="whitespace-nowrap">
                    {r.fromColour}
                    <ArrowRight className="mx-1 inline size-3 text-muted-foreground" aria-label="to" />
                    {r.toColour}
                  </TD>
                  <TD className="tabular text-right">{formatCount(r.quantity)}</TD>
                  <TD className="tabular text-right">{r.cost == null ? "—" : `₹${r.cost}`}</TD>
                  <TD className="text-muted-foreground">{r.doneBy ?? "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
        {history.data && history.data.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No repaints recorded yet.</p>
        ) : null}
      </Card>
    </div>
  );
}
