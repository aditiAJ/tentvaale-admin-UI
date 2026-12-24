"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import { formatMoney, type Money } from "@/lib/money";
import { Input } from "@/components/ui/input";
import { NO_COLOUR } from "@/features/inventory/api/repaints";

/** The colour questions asked as paintable items leave (ADR-019): truck loading and "Record dispatch". */

export interface PaintOption {
  productId: number;
  palette: { colourId: number; name: string }[];
  /** Units of each colour on each warehouse's shelf now. */
  here: { warehouseId: number; colourId: number; units: number }[];
}

export interface PaintAnswerRequest {
  alreadyInColour: number;
  paintedOver: { colourId: number; quantity: number }[];
  paintedEarlier: number;
}

export interface PaintValue {
  already: string;
  over: Record<number, string>;
  earlier: string;
}

export const EMPTY_PAINT: PaintValue = { already: "", over: {}, earlier: "" };

export interface WaivedUnits {
  productId: number;
  colourId: number;
  waived: number;
}

/** What confirming would credit the customer. Changes nothing. */
export function previewRepaintCredit(orderId: string, units: WaivedUnits[], neverSent = false) {
  return apiFetch<{ credit: Money; creditedSoFar: Money }>(`/admin/billing/orders/${orderId}/repaint-preview`, {
    method: "POST",
    body: { units, neverSent },
  });
}

export function usePaintOptions(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["orders", orderId, "paint"],
    queryFn: ({ signal }) => apiFetch<PaintOption[]>(`/admin/inventory/orders/${orderId}/paint`, { signal }),
    enabled: enabled && !IS_MOCK,
    retry: false,
  });
}

const whole = (text: string | undefined) => (text && /^\d+$/.test(text.trim()) ? Number(text) : 0);

/** The request for what was answered, or what is still wrong with it. `option` is absent for a product no longer paintable. */
export function paintAnswer(
  value: PaintValue,
  quantity: number,
  option: PaintOption | undefined,
  name: string,
): { answer: PaintAnswerRequest; error?: never } | { answer?: never; error: string } {
  if (!/^\d+$/.test(value.already.trim())) return { error: `${name}: say how many were already that colour (0 if none).` };
  const already = Number(value.already);
  if (already > quantity) return { error: `${name}: only ${quantity} are going.` };
  const paintedOver = Object.entries(value.over)
    .map(([colourId, text]) => ({ colourId: Number(colourId), quantity: whole(text) }))
    .filter((over) => over.quantity > 0);
  const paintedEarlier = whole(value.earlier);
  const given = already + paintedOver.reduce((sum, over) => sum + over.quantity, 0) + paintedEarlier;
  if (option && given !== quantity) {
    return { error: `${name}: account for all ${quantity} (${given} so far).` };
  }
  return { answer: { alreadyInColour: already, paintedOver, paintedEarlier } };
}

/**
 * For one line that is leaving: how many were already the colour (their repaint charge is credited), and for the rest,
 * what colour they were painted over.
 */
/**
 * What the order's colour plan says for units going out now (repaint refinement): units already painted for the order on
 * its record go as "painted earlier", the rest of the plan as painted over from its colours, and
 * the others as already the colour. Null when the line has no plan. Staff can still change every number.
 */
export function planFill(
  order: { lines: { productId: number | string | null; paint?: { colourId: number; sources?: string | null } | null; repaint?: { charged: number } | null }[] } | undefined,
  jobs: { orderId: string; productId: number; colourId: number; sources: { colourId: number; planned: number; done: number }[] }[] | undefined,
  orderId: string,
  productId: number | string,
  colourId: number,
  loaded: number,
): PaintValue | null {
  const line = order?.lines.find(
    (l) => String(l.productId) === String(productId) && l.paint?.colourId === colourId && l.paint?.sources != null,
  );
  if (!line?.paint) return null;
  const planned = (line.paint.sources ?? "")
    .split(",")
    .filter(Boolean)
    .map((part) => {
      const [id, units] = part.split(":");
      return { colourId: Number(id), planned: Number(units) };
    });
  const job = jobs?.find((j) => j.orderId === orderId && String(j.productId) === String(productId) && j.colourId === colourId);
  const doneOf = (id: number) => job?.sources.find((s) => s.colourId === id)?.done ?? 0;
  const done = planned.reduce((sum, s) => sum + doneOf(s.colourId), 0);
  // Units sent painted on earlier trucks count first against what was painted ahead, then against the rest of the plan.
  let charged = line.repaint?.charged ?? 0;
  const earlierLeft = Math.max(done - charged, 0);
  charged = Math.max(charged - done, 0);
  let room = loaded;
  const earlier = Math.min(earlierLeft, room);
  room -= earlier;
  const over: Record<number, string> = {};
  for (const source of planned) {
    let left = source.planned - doneOf(source.colourId);
    const used = Math.min(charged, left);
    charged -= used;
    left -= used;
    const take = Math.min(left, room);
    if (take > 0) over[source.colourId] = String(take);
    room -= take;
  }
  return { already: String(room), over, earlier: earlier ? String(earlier) : "" };
}

export function PaintQuestions({
  name,
  colourId,
  quantity,
  warehouseId,
  option,
  value,
  disabled,
  onChange,
  plan,
}: {
  /** What the order's colour plan says for these units; offered as one click. */
  plan?: PaintValue | null;
  name: string;
  colourId: number;
  quantity: number;
  warehouseId: number | null;
  option: PaintOption | undefined;
  value: PaintValue;
  disabled?: boolean;
  onChange: (value: PaintValue) => void;
}) {
  const colour = option?.palette.find((c) => c.colourId === colourId)?.name ?? "this colour";
  const here = (id: number) => option?.here.find((h) => h.warehouseId === warehouseId && h.colourId === id)?.units ?? 0;
  const answered = /^\d+$/.test(value.already.trim());
  const rest = Math.max(quantity - whole(value.already), 0);
  const left = rest - Object.values(value.over).reduce((sum, text) => sum + whole(text), 0) - whole(value.earlier);
  const box = "h-9 w-20 tabular text-right";

  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm" role="group" aria-label={`Colour of ${name}`}>
      {plan ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(plan)}
          className="text-xs font-medium text-primary underline-offset-2 hover:underline"
        >
          Fill in from the colour plan
        </button>
      ) : null}
      <label className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          How many of the {quantity} were already {colour}?
          {warehouseId != null && option ? <span className="block text-xs font-normal text-muted-foreground">{here(colourId)} {colour} in the warehouse</span> : null}
        </span>
        <Input
          className={box}
          inputMode="numeric"
          aria-label={`${name}: already ${colour}`}
          value={value.already}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, already: event.target.value })}
        />
      </label>

      {answered && rest > 0 && option ? (
        <div className="space-y-2 border-t border-primary/20 pt-2">
          <p>
            <strong>{rest}</strong> had to be painted {colour}. What colour before?
          </p>
          {[
            ...option.palette,
            // The plan may name units that had no colour; kept visible even if none are left, so the number can be changed.
            ...(value.over[NO_COLOUR] && !option.palette.some((c) => c.colourId === NO_COLOUR) ? [{ colourId: NO_COLOUR, name: "No colour set" }] : []),
          ]
            .filter((c) => c.colourId !== colourId)
            .map((c) => (
              <label key={c.colourId} className="flex items-center justify-between gap-2">
                <span>
                  Painted over {c.name} <span className="text-xs text-muted-foreground">({here(c.colourId)} in the warehouse)</span>
                </span>
                <Input
                  className={box}
                  inputMode="numeric"
                  aria-label={`${name}: painted over ${c.name}`}
                  value={value.over[c.colourId] ?? ""}
                  disabled={disabled}
                  onChange={(event) => onChange({ ...value, over: { ...value.over, [c.colourId]: event.target.value } })}
                />
              </label>
            ))}
          <label className="flex items-center justify-between gap-2">
            <span>Painted earlier, and the colour counts are already changed</span>
            <Input
              className={box}
              inputMode="numeric"
              aria-label={`${name}: repaint already recorded`}
              value={value.earlier}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, earlier: event.target.value })}
            />
          </label>
          <p className={left === 0 ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
            {left === 0 ? "All accounted for." : left > 0 ? `${left} still to account for.` : `${-left} too many.`}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Shown before saving a credit, because neither the dispatch nor the credit can be undone. */
export function CreditWarning({ credit }: { credit: Money }) {
  return (
    <div role="alert" className="rounded-xl border border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] p-3 text-sm">
      <p className="font-semibold">{formatMoney(credit)} will be credited to the customer.</p>
      <p className="text-muted-foreground">
        This is the repaint charge that is not due, with the GST charged on it. It can&apos;t be undone, so check the numbers, then confirm again.
      </p>
    </div>
  );
}
