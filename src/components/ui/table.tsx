import { cn } from "@/lib/utils";

/**
 * A column left out on a phone: put its figures in small text under the row's name instead. The cells stay in the table,
 * empty and with no width, so that rows spanning several columns still line up.
 */
export const PHONE_HIDDEN = "max-sm:w-0 max-sm:px-0! max-sm:text-[0px] max-sm:*:hidden";

/**
 * Horizontal scroll lives on the wrapper, never on the page body. It is `relative` because screen-reader-only text in a
 * far column is absolutely positioned: without a positioned parent it escapes the scroll box and widens the whole page.
 */
export function TableWrapper({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("relative w-full overflow-x-auto", className)} {...props} />;
}

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return <table className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />;
}

export function THead({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead className={cn("[&_th]:border-b [&_th]:border-border", className)} {...props} />;
}

export function TBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      className={cn("[&_tr:not(:last-child)]:border-b [&_tr]:border-border", className)}
      {...props}
    />
  );
}

export function TR({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("transition-colors hover:bg-muted/60", className)} {...props} />;
}

export function TH({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      className={cn(
        "px-3 py-2 text-left text-xs font-medium text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn("px-3 py-2.5 align-middle", className)} {...props} />;
}
