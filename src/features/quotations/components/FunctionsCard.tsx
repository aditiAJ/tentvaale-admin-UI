"use client";

import { ListPlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

/** One function of the event (Haldi, Sangeet ...) as the form holds it. Lines point at it by `key`. */
export interface FunctionValues {
  key: string;
  name: string;
  date: string;
  startTime: string;
  venue: string;
}

const QUICK = ["Haldi", "Mehendi", "Sangeet", "Wedding", "Reception", "Cocktail"];

/**
 * The event's functions. A function is saved on the lines that are for it, so one with no product is not kept; the card
 * says so rather than losing it quietly.
 */
export function FunctionsCard({
  functions,
  counts,
  errors,
  disabled,
  onAdd,
  onChange,
  onRemove,
  onChooseProducts,
}: {
  functions: FunctionValues[];
  /** How many lines (and new sets) are for each function key. */
  counts: Map<string, number>;
  /** The first problem with each function, by position. */
  errors: (string | undefined)[];
  disabled: boolean;
  onAdd: (name: string) => void;
  onChange: (index: number, patch: Partial<FunctionValues>) => void;
  onRemove: (index: number) => void;
  onChooseProducts: (key: string) => void;
}) {
  const used = new Set(functions.map((f) => f.name.trim().toLowerCase()));

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center gap-1.5">
        <CardTitle className="mr-2">Functions (optional)</CardTitle>
        {[...QUICK.filter((name) => !used.has(name.toLowerCase())), ""].map((name) => (
          <button
            key={name || "other"}
            type="button"
            disabled={disabled}
            onClick={() => onAdd(name)}
            className="rounded-full border border-border px-2.5 py-1 text-xs transition-colors hover:bg-muted"
          >
            + {name || "Other"}
          </button>
        ))}
      </CardHeader>
      {functions.length > 0 ? (
        <CardContent className="divide-y divide-border border-t border-border">
          {functions.map((fn, index) => {
            const count = counts.get(fn.key) ?? 0;
            const label = fn.name || `function ${index + 1}`;
            return (
              <div key={fn.key} className="py-2 first:pt-0 last:pb-0">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_8rem]">
                  <Input
                    value={fn.name}
                    onChange={(e) => onChange(index, { name: e.target.value })}
                    maxLength={200}
                    placeholder="Function name"
                    aria-label={`Name of function ${index + 1}`}
                    aria-invalid={Boolean(errors[index])}
                    disabled={disabled}
                    className="font-medium"
                  />
                  <Input
                    type="date"
                    value={fn.date}
                    onChange={(e) => onChange(index, { date: e.target.value })}
                    aria-label={`Date of ${label}`}
                    disabled={disabled}
                  />
                  <Input
                    type="time"
                    value={fn.startTime}
                    onChange={(e) => onChange(index, { startTime: e.target.value })}
                    aria-label={`Start time of ${label}`}
                    disabled={disabled}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Input
                    value={fn.venue}
                    onChange={(e) => onChange(index, { venue: e.target.value })}
                    maxLength={500}
                    placeholder="Venue (optional)"
                    aria-label={`Venue of ${label}`}
                    disabled={disabled}
                    className="min-w-48 flex-1"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={() => onChooseProducts(fn.key)} disabled={disabled}>
                    <ListPlus />
                    Add products{count ? ` (${count})` : ""}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(index)}
                    disabled={disabled}
                    aria-label={`Remove ${label}`}
                    title="Remove function (its products stay)"
                  >
                    <Trash2 />
                  </Button>
                </div>
                {errors[index] ? <p className="mt-1 text-xs text-destructive">{errors[index]}</p> : null}
                {count ? null : <p className="mt-1 text-xs text-muted-foreground">Add a product, or this function is not saved.</p>}
              </div>
            );
          })}
        </CardContent>
      ) : null}
    </Card>
  );
}
