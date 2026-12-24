"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NO_COLOUR } from "@/features/inventory/api/repaints";
import { paintMoney } from "@/features/quotations/paint";
import type { ColourStockResult } from "@/features/quotations/colourStock";

/** Units typed per colour as the form holds them: text, so a half-typed number is not lost. */
export type PlanValue = Record<string, string>;

const units = (text: string | undefined) => (text && /^\d+$/.test(text.trim()) ? Number(text) : 0);

/** The plan as the server takes it: the colours with at least one unit, never the colour asked for. */
export function planEntries(plan: PlanValue, colourId: string) {
  return Object.entries(plan)
    .filter(([id, text]) => id !== colourId && units(text) > 0)
    .map(([id, text]) => ({ colourId: Number(id), quantity: units(text) }));
}

/** Units to paint over under this plan. */
export const paintedIn = (plan: PlanValue, colourId: string) =>
  planEntries(plan, colourId).reduce((sum, entry) => sum + entry.quantity, 0);

/**
 * A saved line's plan once its quantity changes by `delta`: painting happens only when the colour's own units are used
 * up, so more units are more to paint, and fewer come off the painted ones first. Null when the line paints nothing.
 */
export function shiftPlan(sources: string | null | undefined, delta: number, quantity: number): PlanValue | null {
  const plan = Object.entries(planFromSources(sources)).map(([id, text]) => [id, Number(text)] as [string, number]);
  if (plan.length === 0) return null;
  const painted = plan.reduce((sum, [, count]) => sum + count, 0);
  let change = Math.min(Math.max(painted + delta, 0), quantity) - painted;
  if (change > 0) plan[plan.length - 1][1] += change;
  for (let i = plan.length - 1; i >= 0 && change < 0; i--) {
    const off = Math.min(plan[i][1], -change);
    plan[i][1] -= off;
    change += off;
  }
  return Object.fromEntries(plan.map(([id, count]) => [id, String(count)]));
}

/** A plan as a saved line keeps it ("colourId:units,..."), for the form. */
export function planFromSources(sources: string | null | undefined): PlanValue {
  const plan: PlanValue = {};
  for (const part of (sources ?? "").split(",")) {
    const [id, quantity] = part.split(":");
    if (id && quantity) plan[id.trim()] = quantity.trim();
  }
  return plan;
}

/**
 * The colour plan of one paintable line (repaint refinement): which units are taken in the colour asked for, and which
 * are painted over from other colours. The admin decides; the free units shown are advice for the line's days.
 */
export function PaintPlanEditor({
  label,
  colours,
  colourId,
  quantity,
  rate,
  on,
  locked,
  plan,
  stock,
  disabled,
  onToggle,
  onChange,
}: {
  label: string;
  colours: { id: string; name: string }[];
  colourId: string;
  quantity: number;
  rate: number | null;
  /** Whether the line has a plan; without one every unit is charged. */
  on: boolean;
  /** A saved plan cannot be taken off, only changed. */
  locked: boolean;
  plan: PlanValue;
  stock?: ColourStockResult;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  onChange: (plan: PlanValue) => void;
}) {
  // A plan that is on shows as one line; the full list opens on Edit plan.
  const [open, setOpen] = useState(false);
  const asked = colours.find((colour) => colour.id === colourId);
  if (!asked) return null;
  const freeOf = (id: string) => stock?.colours.find((colour) => String(colour.colourId) === id)?.free;
  const painted = paintedIn(plan, colourId);
  const same = Math.max(quantity - painted, 0);
  const sameFree = freeOf(colourId);
  const others = colours.filter((colour) => colour.id !== colourId);
  // Units whose colour nobody has set can be painted too.
  if (freeOf(String(NO_COLOUR)) !== undefined || units(plan[NO_COLOUR])) others.push({ id: String(NO_COLOUR), name: "units with no colour set" });

  return (
    <div className="mt-1.5 max-w-80 space-y-1.5 rounded-md border border-border p-2 text-xs">
      <label className="flex items-center gap-1.5 font-medium">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled || (locked && on)}
          title={locked && on ? "A saved plan can be changed, not taken off" : undefined}
          onChange={(event) => {
            onToggle(event.target.checked);
            // Switching it on opens the list, so the units can be typed straight away.
            if (event.target.checked) setOpen(true);
          }}
          aria-label={`Plan the colours for ${label}`}
        />
        Plan the colours
      </label>
      {!on ? (
        <p className="text-muted-foreground">No plan: every unit is charged for repaint, and what is already {asked.name} is credited at dispatch.</p>
      ) : (
        <>
          <p className="flex items-center justify-between gap-2">
            <span>
              Taken as {asked.name}: <strong className="tabular">{same}</strong>
            </span>
            {sameFree !== undefined ? <span className="tabular text-muted-foreground">{sameFree} free</span> : null}
          </p>
          {sameFree !== undefined && same > sameFree ? (
            <p className="flex items-start gap-1 text-[var(--warning)]">
              <AlertTriangle className="mt-px size-3 shrink-0" /> Only {sameFree} {asked.name} are free on these days.
            </p>
          ) : null}
          {!open ? (
            <p className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="text-muted-foreground">
                {painted > 0
                  ? `${painted} painted over (${others.filter((colour) => units(plan[colour.id])).map((colour) => `${units(plan[colour.id])} from ${colour.name}`).join(", ")})`
                  : "Nothing painted over"}
                {rate !== null && painted > 0 ? ` · charge ${paintMoney(rate * painted)}` : ""}
              </span>
              <button type="button" onClick={() => setOpen(true)} className="font-medium text-primary hover:underline">
                Edit plan
              </button>
            </p>
          ) : null}
          {open ? others.map((colour) => {
            const free = freeOf(colour.id);
            const typed = units(plan[colour.id]);
            return (
              <div key={colour.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">Paint over from {colour.name}</span>
                {free !== undefined ? (
                  <span className={`tabular ${typed > free ? "text-[var(--warning)]" : "text-muted-foreground"}`}>{free} free</span>
                ) : null}
                <Input
                  value={plan[colour.id] ?? ""}
                  onChange={(event) => onChange({ ...plan, [colour.id]: event.target.value })}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label={`${label}: units to paint over from ${colour.name}`}
                  disabled={disabled}
                  className="tabular h-7 w-16 text-right text-xs"
                />
              </div>
            );
          }) : null}
          {painted > quantity ? <p className="text-destructive">The plan paints over {painted}, but the line has {quantity}.</p> : null}
          {open ? (
          <p className="flex items-center justify-between gap-2 border-t border-border pt-1.5 text-muted-foreground">
            <span>
            To paint: <strong className="tabular text-foreground">{painted}</strong>
            {rate !== null ? <> · charge {paintMoney(rate * painted)}</> : null}
            {stock && !stock.dated ? " · add an event date to see free units" : null}
            </span>
            <button type="button" onClick={() => setOpen(false)} className="font-medium text-primary hover:underline">
              Done
            </button>
          </p>
          ) : null}
        </>
      )}
    </div>
  );
}
