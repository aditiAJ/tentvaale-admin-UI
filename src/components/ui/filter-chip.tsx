import { cn } from "@/lib/utils";

/** The row filter choices sit in: one line that scrolls sideways on a phone, wrapping where there is room. */
export function FilterRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="group"
      className={cn(
        // The padding and margin give a focused choice's ring somewhere to be drawn.
        "-m-1 flex min-w-0 max-w-[calc(100%+0.5rem)] gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden",
        className,
      )}
      {...props}
    />
  );
}

interface FilterChipProps extends Omit<React.ComponentProps<"button">, "type"> {
  active: boolean;
  /** How many rows it would show; left out until they are counted. */
  count?: number;
}

/** One choice in a row of filters, such as "Active 4". Every list draws its filters with this, so they look the same. */
export function FilterChip({ active, count, className, children, ...props }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-9",
        active ? "border-primary bg-primary/10 font-medium text-primary" : "border-border bg-card hover:bg-muted",
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className={cn("tabular text-xs font-normal", active ? "text-primary" : "text-muted-foreground")}>{count}</span>
      ) : null}
    </button>
  );
}
