"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, Undo2, X } from "lucide-react";
import type { ReturnLineRequest } from "@/features/inventory/types";
import type { OrderFulfilment } from "@/features/inventory/fulfilment";
import type { OrderView } from "@/features/orders/types";
import { listProducts, listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { ProductPicture } from "@/features/master-data/components/BundleProductLibrary";
import { QuantityStepper } from "@/features/orders/challans/QuantityStepper";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

/** Why pieces did not come back. "Coming later" leaves them out with the customer; the rest close them for good. */
const REASONS = ["Coming later", "Damaged", "Torn", "Lost", "Not needed back", "Other"] as const;
const LATER = "Coming later";

interface Row {
  back: string;
  reason: string;
  note: string;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A return: everything still out with the customer, from whichever warehouse it left, each going back where it came
 * from. Staff set how many came back; anything short needs a reason. Pieces "coming later" stay out; damaged, torn,
 * lost or not needed back close the order line but never go back on the shelf.
 */
export function ReturnGoodsFields({
  formId,
  order,
  fulfilment,
  disabled,
  onSubmit,
}: {
  formId: string;
  order: OrderView;
  fulfilment: OrderFulfilment;
  disabled: boolean;
  onSubmit: (request: { movedOn?: string; remarks?: string; lines: ReturnLineRequest[] }) => void;
}) {
  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const warehouses = useQuery({
    queryKey: masterDataKeys.warehouses,
    queryFn: ({ signal }) => listWarehouses(signal),
    retry: false,
  });
  const productById = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p])), [products.data]);
  const orderNames = useMemo(
    () => new Map(order.lines.filter((l) => l.productId).map((l) => [l.productId as string, l.productName])),
    [order.lines],
  );

  const out = fulfilment.outstanding;
  const keyOf = (e: (typeof out)[number]) => `${e.warehouseId}:${e.productId}:${e.variantId ?? ""}:${e.colourId ?? ""}`;
  const colourName = (e: (typeof out)[number]) =>
    order.lines.find((l) => l.productId === e.productId && String(l.paint?.colourId ?? "") === e.colourId)?.paint?.colour;
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(out.map((e) => [keyOf(e), { back: String(e.quantity), reason: "", note: "" }])),
  );
  const [movedOn, setMovedOn] = useState(today());
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: string, patch: Partial<Row>) => setRows((all) => ({ ...all, [key]: { ...all[key], ...patch } }));
  const backOf = (key: string) => (/^\d+$/.test(rows[key].back.trim()) ? Number(rows[key].back) : 0);

  const totals = out.reduce(
    (sum, e) => {
      const k = keyOf(e);
      const back = Math.min(backOf(k), e.quantity);
      const short = e.quantity - back;
      sum.back += back;
      if (rows[k].reason === LATER) sum.later += short;
      else sum.lost += short;
      return sum;
    },
    { back: 0, lost: 0, later: 0 },
  );

  const rowProblem = (e: (typeof out)[number]): string | null => {
    const k = keyOf(e);
    const back = backOf(k);
    if (back > e.quantity) return `Only ${e.quantity} are out`;
    if (back === e.quantity) return null;
    if (!rows[k].reason) return "Choose why the rest did not come back";
    if (rows[k].reason === "Other" && !rows[k].note.trim()) return "Write what happened";
    return null;
  };

  const submit = () => {
    setTried(true);
    setError(null);
    if (out.some(rowProblem)) {
      setError("Some products need a reason before the return can be saved.");
      return;
    }
    const lines: ReturnLineRequest[] = [];
    for (const e of out) {
      const k = keyOf(e);
      const back = backOf(k);
      const { reason, note } = rows[k];
      const notReturned = reason && reason !== LATER ? e.quantity - back : 0;
      if (back + notReturned === 0) continue;
      lines.push({
        warehouseId: e.warehouseId,
        productId: e.productId,
        variantId: e.variantId,
        colourId: e.colourId,
        quantity: back + notReturned,
        notReturned,
        reason: notReturned > 0 ? (note.trim() ? `${reason}: ${note.trim()}` : reason) : undefined,
      });
    }
    if (lines.length === 0) {
      setError("Nothing to record: every piece is marked as coming later.");
      return;
    }
    onSubmit({ movedOn, remarks: remarks.trim() || undefined, lines });
  };

  if (out.length === 0) {
    return <Alert tone="info" title="Nothing on this order is out with the customer." />;
  }

  return (
    <form
      id={formId}
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm">
          <strong>{order.orderNumber}</strong>
          <span className="text-muted-foreground"> — {order.customerName}</span>
          <span className="block text-xs text-muted-foreground">
            Each product goes back to the warehouse it left from. Set how many came back.
          </span>
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() =>
            setRows(Object.fromEntries(out.map((e) => [keyOf(e), { back: String(e.quantity), reason: "", note: "" }])))
          }
        >
          <CheckCheck />
          All came back
        </Button>
      </div>

      <ul className="divide-y rounded-xl border">
        {out.map((e) => {
          const k = keyOf(e);
          const row = rows[k];
          const product = productById.get(e.productId);
          const variant =
            e.variantId && (product?.variants.length ?? 2) > 1
              ? product?.variants.find((v) => v.id === e.variantId)?.name
              : null;
          const back = backOf(k);
          const short = Math.max(e.quantity - back, 0);
          const problem = tried ? rowProblem(e) : null;
          return (
            <li key={k} className={cn("space-y-2 p-3", short > 0 && "bg-warning/5")}>
              <div className="flex flex-wrap items-center gap-3">
                <ProductPicture product={product} variantId={e.variantId ?? undefined} className="size-10 shrink-0 rounded-lg" />
                {/* The basis keeps the name readable: on a phone the stepper drops to its own line. */}
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium">
                    {product?.name ?? orderNames.get(e.productId) ?? e.productId}
                    {variant ? <span className="font-normal text-muted-foreground"> · {variant}</span> : null}
                    {colourName(e) ? <span className="font-normal text-muted-foreground"> · {colourName(e)}</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {e.quantity} out · from{" "}
                    {warehouses.data?.find((w) => w.id === e.warehouseId)?.name ?? "warehouse " + e.warehouseId}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <span className="mr-1 text-xs text-muted-foreground">Came back</span>
                  <QuantityStepper
                    value={row.back}
                    max={e.quantity}
                    label={`Came back for ${product?.name ?? e.productId}`}
                    onChange={(value) => set(k, { back: value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={disabled || back === 0}
                    onClick={() => set(k, { back: "0" })}
                    aria-label="None came back"
                    title="None came back"
                  >
                    <X />
                  </Button>
                </div>
              </div>

              {short > 0 ? (
                <div className="space-y-2 rounded-lg border border-warning/30 bg-card p-2.5 sm:ml-13">
                  <p className="text-xs font-medium">
                    {short} not back — why?
                    <button
                      type="button"
                      className="ml-2 inline-flex items-center gap-1 font-normal text-primary hover:underline"
                      onClick={() => set(k, { back: String(e.quantity), reason: "", note: "" })}
                    >
                      <Undo2 className="size-3" />
                      All came back
                    </button>
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Why not back">
                    {REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        role="radio"
                        aria-checked={row.reason === reason}
                        disabled={disabled}
                        onClick={() => set(k, { reason })}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs transition-colors",
                          row.reason === reason
                            ? reason === LATER
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-destructive bg-destructive text-white"
                            : "border-border hover:bg-muted",
                        )}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                  {row.reason && row.reason !== LATER ? (
                    <Input
                      value={row.note}
                      onChange={(event) => set(k, { note: event.target.value })}
                      maxLength={250}
                      placeholder={row.reason === "Other" ? "What happened?" : "Note (optional)"}
                      aria-label="Note"
                      disabled={disabled}
                    />
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {row.reason === LATER
                      ? `${short} stay out with the customer, to return later.`
                      : row.reason
                        ? `${short} are closed as ${row.reason.toLowerCase()} and do not go back on the shelf.`
                        : null}
                  </p>
                  {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className="text-sm">
        <strong className="tabular">{totals.back}</strong> back on the shelf
        {totals.lost ? (
          <>
            {" · "}
            <strong className="tabular text-destructive">{totals.lost}</strong> not coming back
          </>
        ) : null}
        {totals.later ? (
          <>
            {" · "}
            <strong className="tabular">{totals.later}</strong> still out
          </>
        ) : null}
      </p>

      {error ? <Alert tone="error" title={error} /> : null}

      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Returned on">
          {(props) => (
            <Input {...props} type="date" value={movedOn} onChange={(e) => setMovedOn(e.target.value)} disabled={disabled} />
          )}
        </Field>
        <Field label="Remarks">
          {(props) => (
            <Textarea
              {...props}
              rows={1}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              maxLength={1000}
              disabled={disabled}
              placeholder="Picked up 18:00 by Ramesh"
            />
          )}
        </Field>
      </div>
    </form>
  );
}
