"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getOrder, orderKeys } from "@/features/orders/api";
import { listRepaintJobs, repaintKeys } from "@/features/inventory/api/repaints";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/services/api-client";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { QuantityStepper } from "./QuantityStepper";
import { CreditWarning, EMPTY_PAINT, PaintQuestions, paintAnswer, planFill, previewRepaintCredit, usePaintOptions, type PaintAnswerRequest, type PaintValue } from "./paint";
import type { Money } from "@/lib/money";
import { NOT_LOADED_LABEL, acceptChallan, type Challan, type NotLoadedReason } from "./api";

type Row = { all: boolean; loaded: string; reason: NotLoadedReason | ""; note: string };

/**
 * "Did everything go on the vehicle?" Every item starts as loaded in full. For anything that did not, say how many went
 * and why (damaged, not found, no space…); the rest goes back to be loaded on another vehicle. If the customer has not
 * paid yet, the person is asked plainly whether to send anyway. Afterwards the order shows its new stage.
 */
export function AcceptChallanDialog({
  orderId,
  challan,
  paymentBlocker,
  onClose,
  onAccepted,
}: {
  orderId: string;
  challan: Challan;
  /** Why the first dispatch would be held back (no payment yet); null when nothing holds it. */
  paymentBlocker: string | null;
  onClose: () => void;
  /** After a successful confirm: the trucks panel closes, so the order page shows its new stage. */
  onAccepted?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(challan.lines.map((line) => [line.id, { all: true, loaded: "", reason: "", note: "" }])),
  );
  const [error, setError] = useState<string | null>(null);
  const painted = challan.lines.some((line) => line.colourId != null);
  const options = usePaintOptions(orderId, painted);
  const optionOf = (productId: number | null) => options.data?.find((o) => o.productId === productId);
  // The order's colour plans and the painting done ahead for it, to fill the colour questions in one click.
  const planOrder = useQuery({ queryKey: orderKeys.byId(orderId), queryFn: ({ signal }) => getOrder(orderId, signal), enabled: painted, retry: false });
  const planJobs = useQuery({ queryKey: repaintKeys.jobs, queryFn: ({ signal }) => listRepaintJobs(signal), enabled: painted, retry: false });
  const [paint, setPaint] = useState<Record<string, PaintValue>>({});
  /** The credit waiting for a second press; cleared whenever an answer changes. */
  const [credit, setCredit] = useState<Money | null>(null);
  const [checking, setChecking] = useState(false);
  // Only stock leaving waits for payment; other items alone move no stock.
  const holdsForPayment = Boolean(paymentBlocker) && challan.lines.some((line) => line.productId != null);
  const change = (id: string, patch: Partial<Row>) => {
    setCredit(null);
    setRows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  };
  const loadedOf = (id: string, quantity: number) => (rows[id].all ? quantity : Number(rows[id].loaded || 0));
  const missing = challan.lines.filter((line) => !rows[line.id].all).length;

  const accept = useMutation({
    mutationFn: ({ dispatchWithoutPayment, answers }: { dispatchWithoutPayment: boolean; answers: Record<string, PaintAnswerRequest> }) =>
      acceptChallan(challan.id, {
        dispatchWithoutPayment,
        lines: challan.lines.map((line) => {
          const row = rows[line.id];
          return { lineId: line.id, loadedQuantity: loadedOf(line.id, line.quantity), reason: row.all ? null : row.reason || null, note: row.note, paint: answers[line.id] };
        }),
      }),
    onSuccess: () => {
      // The order, its movements and its vehicles all changed.
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      // A repaint charge may have just been credited.
      queryClient.invalidateQueries({ queryKey: ["billing"] });
      queryClient.invalidateQueries({ queryKey: ["credit-notes"] });
      toast.success("Loading confirmed", { description: `The items on ${challan.challanNumber} are now marked as sent.` });
      onClose();
      onAccepted?.();
      router.push(`/orders?id=${orderId}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not confirm. Please try again."),
  });

  async function go(dispatchWithoutPayment: boolean) {
    setError(null);
    for (const line of challan.lines) {
      const row = rows[line.id];
      if (row.all) continue;
      const n = Number(row.loaded || 0);
      if (n >= line.quantity) return setError(`${line.itemName}: if all ${line.quantity} went, choose “All loaded”.`);
      if (!row.reason) return setError(`${line.itemName}: choose why the rest did not go.`);
      if (row.reason === "OTHER" && !row.note.trim()) return setError(`${line.itemName}: write a few words on why it did not go.`);
    }
    if (challan.lines.every((line) => loadedOf(line.id, line.quantity) === 0)) {
      return setError("Nothing went on this vehicle. Use Remove on the vehicle instead.");
    }
    const answers: Record<string, PaintAnswerRequest> = {};
    for (const line of challan.lines) {
      const loaded = loadedOf(line.id, line.quantity);
      if (line.colourId == null || loaded === 0) continue;
      if (!options.data) return setError("The colour counts are still loading; try again.");
      const result = paintAnswer(paint[line.id] ?? EMPTY_PAINT, loaded, optionOf(line.productId), line.itemName);
      if (result.error !== undefined) return setError(result.error);
      answers[line.id] = result.answer;
    }
    const waived = challan.lines
      .filter((line) => (answers[line.id]?.alreadyInColour ?? 0) > 0)
      .map((line) => ({ productId: line.productId!, colourId: line.colourId!, waived: answers[line.id].alreadyInColour }));
    if (waived.length && !credit) {
      setChecking(true);
      try {
        const preview = await previewRepaintCredit(orderId, waived);
        if (Number(preview.credit?.amount) > 0) return setCredit(preview.credit);
      } catch (e) {
        return setError(e instanceof ApiError ? e.message : "Could not work out the credit. Please try again.");
      } finally {
        setChecking(false);
      }
    }
    accept.mutate({ dispatchWithoutPayment, answers });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Confirm loading"
      description={`${challan.challanNumber} · ${challan.vehicleNumber ?? "vehicle"}. Did everything go on the vehicle?`}
      className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col"
      bodyClassName="min-h-0 flex-1 overflow-y-auto"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={accept.isPending}>
            {holdsForPayment ? "Wait for payment" : "Not yet"}
          </Button>
          <Button onClick={() => go(holdsForPayment)} disabled={accept.isPending || checking}>
            {accept.isPending || checking ? <Loader2 className="animate-spin" /> : <Check />}
            {credit ? "Confirm with this credit" : holdsForPayment ? "Yes, send without payment" : missing ? "Confirm and send the rest" : "Yes, all loaded"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error" title={error} /> : null}
        {credit ? <CreditWarning credit={credit} /> : null}
        {holdsForPayment ? (
          <div className="flex gap-3 rounded-xl border border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] p-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--warning)]" />
            <div className="text-sm">
              <p className="font-semibold">The customer has not paid yet.</p>
              <p className="text-muted-foreground">Normally goods wait for payment. You can still send them now, or wait.</p>
            </div>
          </div>
        ) : null}

        <p className="text-sm text-muted-foreground">
          Everything is marked as loaded. If something did not go, press <strong className="text-foreground">Some missing</strong> on it.
        </p>

        <ul className="space-y-2">
          {challan.lines.map((line) => {
            const row = rows[line.id];
            return (
              <li key={line.id} className={cn("rounded-xl border p-3", row.all ? "border-border" : "border-[var(--warning)]")}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-48 flex-1">
                    <span className="block text-sm font-semibold">{line.itemName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {line.quantity} on the challan{line.warehouseName ? ` · from ${line.warehouseName}` : ""}
                    </span>
                  </span>
                  <span className="inline-flex overflow-hidden rounded-lg border border-border text-sm" role="radiogroup" aria-label={`Was all of ${line.itemName} loaded?`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={row.all}
                      onClick={() => change(line.id, { all: true })}
                      className={cn("flex items-center gap-1 px-3 py-1.5 font-medium", row.all ? "bg-[var(--success)] text-white" : "hover:bg-muted")}
                    >
                      <Check className="size-4" />
                      All loaded
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!row.all}
                      onClick={() => change(line.id, { all: false, loaded: row.loaded || "0" })}
                      className={cn("border-l border-border px-3 py-1.5 font-medium", !row.all ? "bg-[var(--warning)] text-white" : "hover:bg-muted")}
                    >
                      Some missing
                    </button>
                  </span>
                </div>

                {!row.all ? (
                  <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>How many went on the vehicle?</span>
                      <QuantityStepper value={row.loaded} max={Math.max(line.quantity - 1, 0)} label={`${line.itemName} loaded`} onChange={(v) => change(line.id, { loaded: v })} />
                      <span className="text-xs text-muted-foreground">
                        of {line.quantity} · {line.quantity - Number(row.loaded || 0)} stay behind
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-sm">Why did the rest not go?</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(NOT_LOADED_LABEL) as NotLoadedReason[]).map((reason) => (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => change(line.id, { reason })}
                            aria-pressed={row.reason === reason}
                            className={cn(
                              "rounded-full border px-3 py-1 text-sm transition-colors",
                              row.reason === reason ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50",
                            )}
                          >
                            {NOT_LOADED_LABEL[reason]}
                          </button>
                        ))}
                      </div>
                      {row.reason ? (
                        <Input
                          value={row.note}
                          onChange={(event) => change(line.id, { note: event.target.value })}
                          placeholder={row.reason === "OTHER" ? "Write why" : "Add a note (optional)"}
                          aria-label={`Note on ${line.itemName}`}
                          maxLength={300}
                          className="h-9"
                        />
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">What stays behind can go on another vehicle later.</p>
                  </div>
                ) : null}

                {line.colourId != null && loadedOf(line.id, line.quantity) > 0 ? (
                  <div className="mt-3">
                    <PaintQuestions
                      name={line.itemName}
                      colourId={line.colourId}
                      quantity={loadedOf(line.id, line.quantity)}
                      warehouseId={line.warehouseId}
                      option={optionOf(line.productId)}
                      value={paint[line.id] ?? EMPTY_PAINT}
                      plan={line.productId == null ? null : planFill(planOrder.data, planJobs.data, orderId, line.productId, line.colourId, loadedOf(line.id, line.quantity))}
                      disabled={accept.isPending}
                      onChange={(value) => {
                        setCredit(null);
                        setPaint((current) => ({ ...current, [line.id]: value }));
                      }}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
