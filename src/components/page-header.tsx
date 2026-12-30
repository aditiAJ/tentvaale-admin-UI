import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  /** Only for something the reader needs to know. A line that says the title again in other words is left out. */
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

/** The page's name with its buttons beside it, also on a phone; the description, when there is one, runs under both. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 text-xl font-semibold tracking-tight wrap-break-word">{title}</h1>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {description ? <p className="max-w-3xl text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}
