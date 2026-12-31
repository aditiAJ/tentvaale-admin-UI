"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Lock, RefreshCw, Unlock } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { allocateCalculation, calculationKeys, getCalculation, releaseCalculation, resolveCalculator } from "@/features/infra/api";
import {
  CALCULATORS,
  STATUS_LABELS,
  calculatorOf,
  dayLabel,
  lastDay,
  lineChangeText,
  lineSizeText,
  matchesLine,
  missingSides,
  outsideText,
  startingRun,
  startingSize,
  type LineSize,
} from "@/features/infra/calcs";
import { InfraCalculatorPanel, type CalculatorFor } from "@/features/infra/components/InfraCalculatorPanel";
import { OUTSOURCING_STATUS_LABELS } from "@/features/infra/outsourcing";
import type { CalculationSummary, ListedCalculator } from "@/features/infra/types";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";

export interface MaterialsLine {
  productId: string;
  variantId?: string;
  productName: string;
  /** How many of the structure: the quantity of a line priced by the piece, the lines of one size, otherwise 1. */
  units: number;
  /** The running feet of a line priced per running foot, which a barricade or a panelling is worked out from. */
  feet?: number;
  /** The size of a mandap charged by area, as saved on its line. The same mandap in another size has its own materials. */
  size?: LineSize;
  /** How many lines of the same product, variant and function (and size) share the calculation (their quantities add up). */
  shared?: number;
  rentalDays: number;
  functionName?: string;
  functionDate?: string;
}

type MaterialsLink = { quotationId?: string; orderId?: string };

/**
 * Under a quotation line for a mandap, stage, panelling, truss or barricade product (ADR-024): "Work out materials", or
 * the line's calculation with its status, what moved on the line since ("Check materials", shown, never followed), and
 * Recalculate, Hold and Release. It works on the saved quotation, so it waits while the form has unsaved changes.
 */
export function LineMaterials({
  link,
  unsaved,
  line,
  eventDate,
  calculators,
  calculations,
}: {
  /** The saved quotation, or the order while an order is being edited; null before the quotation is first saved. */
  link: MaterialsLink | null;
  unsaved: boolean;
  line: MaterialsLine;
  eventDate?: string;
  calculators: ListedCalculator[] | undefined;
  calculations: CalculationSummary[] | undefined;
}) {
  const canCalculate = useCan("INFRA_CALCULATE");
  const canHold = useCan("INFRA_MANAGE");
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<{ replaces?: CalculationSummary } | null>(null);
  const [releasing, setReleasing] = useState<CalculationSummary | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: calculationKeys.list });
  const hold = useMutation({
    mutationFn: (id: number) => allocateCalculation(id),
    onSuccess: (outcome) => {
      refresh();
      if (outcome.allocated) toast.success(outcome.message);
      else toast.warning("Stock has changed: nothing was held. Open the materials to check the new plan.");
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not hold the stock."),
  });

  if (!calculatorOf(calculators, line)) return null;

  const saved = (calculations ?? []).find((c) => c.status !== "RELEASED" && matchesLine(c, line));
  const start = line.functionDate || eventDate;
  const waiting = !link
    ? "Save the quotation first"
    : unsaved
      ? "Save your changes first"
      : !start
        ? "Add the event date first"
        : null;
  const dialog =
    panel && link && start ? (
      <MaterialsDialog link={link} line={line} start={start} replaces={panel.replaces} onClose={() => setPanel(null)} />
    ) : null;

  if (!saved) {
    if (!canCalculate) return null;
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-1.5"
          disabled={Boolean(waiting)}
          title={waiting ? `${waiting}: the materials are worked out for the saved line.` : undefined}
          onClick={() => setPanel({})}
        >
          <Calculator />
          Work out materials
        </Button>
        {waiting ? <p className="mt-1 text-[0.7rem] text-muted-foreground">{waiting}</p> : null}
        {dialog}
      </>
    );
  }

  const heldByOperations = saved.status === "ALLOCATED" && !canHold;
  return (
    <div className="mt-1.5 space-y-1">
      <Link
        href={`/infra/calculations?id=${saved.id}`}
        target="_blank"
        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
      >
        <Calculator className="size-3.5" aria-hidden="true" />
        Materials #{saved.id} · {saved.status === "ALLOCATED" ? "Held" : (STATUS_LABELS[saved.status] ?? saved.status)}
        {outsideText(saved) ? ` · ${outsideText(saved)} to source` : ""}
      </Link>
      {(line.shared ?? 1) > 1 ? (
        <p className="text-[0.7rem] text-muted-foreground">
          Covers {line.shared} lines of this {line.size ? "size" : "product and function"} together
          {(saved.calcType === "BARRICADE" || saved.calcType === "PANELLING") && line.feet ? `, ${line.feet} ft in all` : line.units > 1 ? `, ${line.units} in all` : ""}.
        </p>
      ) : null}
      {saved.lineChange ? (
        <p className="text-[0.7rem] font-medium text-[var(--warning)]">Check materials: {lineChangeText(saved.lineChange)}.</p>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {canCalculate ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={Boolean(waiting) || heldByOperations}
            title={
              heldByOperations
                ? "It holds stock, and releasing stock is for Operations: ask them to recalculate it."
                : (waiting ?? "Work the materials out again for the line as it is now")
            }
            onClick={() => setPanel({ replaces: saved })}
          >
            <RefreshCw />
            Recalculate
          </Button>
        ) : null}
        {canHold && saved.status === "SAVED" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={hold.isPending}
            onClick={() => hold.mutate(saved.id)}
          >
            <Lock />
            Hold
          </Button>
        ) : null}
        {canHold && saved.status === "ALLOCATED" ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setReleasing(saved)}>
            <Unlock />
            Release
          </Button>
        ) : null}
      </div>
      {waiting && canCalculate && !heldByOperations ? <p className="text-[0.7rem] text-muted-foreground">{waiting} to recalculate.</p> : null}
      {dialog}
      {releasing ? (
        <ConfirmDialog
          title={`Release the stock of materials #${releasing.id}?`}
          description="What it holds goes back to stock for these days. The calculation stays as a record."
          confirmLabel="Release"
          fallbackError="Could not release the stock."
          action={() => releaseCalculation(releasing.id, "Released from the quotation line.")}
          onDone={() => {
            refresh();
            setReleasing(null);
            toast.success("Stock released");
          }}
          onClose={() => setReleasing(null)}
        />
      ) : null}
    </div>
  );
}

/** What the calculator starts from: the product's settings, or the calculation being replaced. */
interface Prefill {
  calcType: CalculatorFor["calcType"];
  inputs: Record<string, unknown>;
  missing: string[];
  warehouseId?: number;
  useOtherWarehouses?: boolean;
  /** Its outsourcing quotations that reached a supplier. */
  asked?: string[];
}

/**
 * The calculator for the line in a side panel: the product's settings and the line's days, or, when recalculating, the
 * old calculation's own size and settings with the line's days and quantity as they are now.
 */
function MaterialsDialog({
  link,
  line,
  start,
  replaces,
  onClose,
}: {
  link: MaterialsLink;
  line: MaterialsLine;
  start: string;
  replaces?: CalculationSummary;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const end = lastDay(start, line.rentalDays);
  const resolved = useQuery({
    queryKey: ["infra", "calculator-for", line.productId, line.variantId ?? "", replaces?.id ?? ""],
    queryFn: async ({ signal }): Promise<Prefill | null> => {
      if (replaces) {
        const old = await getCalculation(replaces.id, signal);
        return {
          calcType: old.calcType as CalculatorFor["calcType"],
          inputs: old.inputs as unknown as Record<string, unknown>,
          missing: [],
          warehouseId: old.warehouseId,
          useOtherWarehouses: old.useOtherWarehouses,
          asked: old.outsourcing
            .filter((o) => o.status === "SENT" || o.status === "RESPONDED" || o.status === "ACCEPTED")
            .map((o) => `${o.docNumber} (${OUTSOURCING_STATUS_LABELS[o.status] ?? o.status})`),
        };
      }
      return resolveCalculator(line.productId, line.variantId || null, signal);
    },
    gcTime: 0,
  });
  const calculator = resolved.data;
  const label = calculator ? (CALCULATORS.find((c) => c.key === calculator.calcType)?.label ?? calculator.calcType) : "Materials";

  return (
    <Dialog
      open
      side
      className="max-w-7xl"
      bodyClassName="bg-muted/30 p-4"
      onClose={onClose}
      title={`${replaces ? "Recalculate" : label} for ${line.productName}`}
      description={[
        replaces ? `Replaces materials #${replaces.id}` : null,
        line.functionName ? `For ${line.functionName}` : null,
        line.size ? lineSizeText(line.size) : null,
        start === end ? dayLabel(start) : `${dayLabel(start)} to ${dayLabel(end)}`,
        line.units > 1 ? `${line.units} of them` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      {resolved.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : resolved.isError || !calculator ? (
        <Alert
          tone="error"
          title={replaces ? "The calculation could not be loaded." : "This product's calculator could not be loaded. Check its Infra calculator settings."}
        />
      ) : (
        <div className="space-y-4">
          {replaces ? (
            <Alert
              tone="info"
              title={`Saving replaces materials #${replaces.id}: it stops and is kept as a record${replaces.status === "ALLOCATED" ? ", its stock is released and the new one is held instead" : ""}. Its draft outsourcing quotations are removed.`}
            />
          ) : null}
          {calculator.asked?.length ? (
            <Alert
              tone="warning"
              title={`Suppliers were already asked for materials #${replaces?.id}: ${calculator.asked.join(", ")}. What they offer is not carried over to the new calculation, so check before asking again.`}
            />
          ) : null}
          {calculator.missing.length ? (
            <Alert
              tone="warning"
              title={`The product has no ${missingSides(calculator.calcType, calculator.missing)}: enter it below, or add it to the product.`}
            />
          ) : null}
          <InfraCalculatorPanel
            context={{
              calcType: calculator.calcType,
              inputs: {
                ...calculator.inputs,
                runFt: startingRun(calculator.calcType, calculator.inputs, line.feet, Boolean(replaces)),
                ...startingSize(calculator.inputs, calculator.calcType === "PLAIN_MANDAP" ? line.size : undefined, Boolean(replaces)),
              },
              lineFeet: line.feet,
              eventStart: start,
              eventEnd: end,
              quotationId: link.quotationId,
              orderId: link.orderId,
              line: {
                productId: Number(line.productId),
                variantId: line.variantId ? Number(line.variantId) : null,
                functionName: line.functionName || null,
                ...line.size,
              },
              units: line.units,
              replaces: replaces?.id,
              warehouseId: calculator.warehouseId,
              useOtherWarehouses: calculator.useOtherWarehouses,
            }}
            onSaved={() => {
              queryClient.invalidateQueries({ queryKey: calculationKeys.list });
              onClose();
            }}
          />
        </div>
      )}
    </Dialog>
  );
}
