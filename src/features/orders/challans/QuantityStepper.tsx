"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** − 3 + : a number someone can change with taps as well as by typing. Never below 0 or above `max`. */
export function QuantityStepper({
  value,
  max,
  label,
  onChange,
  className,
}: {
  value: string;
  max: number;
  label: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const n = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  const over = n > max;
  const step = (by: number) => onChange(String(Math.min(Math.max(n + by, 0), max)));
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center overflow-hidden rounded-lg border bg-card",
        over ? "border-destructive" : "border-border",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={n <= 0}
        aria-label={`One less ${label}`}
        className="flex h-full w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Minus className="size-4" />
      </button>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        inputMode="numeric"
        placeholder="0"
        aria-label={`How many ${label}`}
        aria-invalid={over}
        className={cn("tabular h-full w-12 bg-transparent text-center text-sm font-semibold outline-none", over && "text-destructive")}
      />
      <button
        type="button"
        onClick={() => step(1)}
        disabled={n >= max}
        aria-label={`One more ${label}`}
        className="flex h-full w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Plus className="size-4" />
      </button>
    </span>
  );
}
