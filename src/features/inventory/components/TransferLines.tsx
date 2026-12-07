import { ArrowDown, ArrowRight, MapPin } from "lucide-react";
import { lineKey, lineName, type TransferLineView } from "@/features/inventory/api/transfers";
import { Badge } from "@/components/ui/badge";
import { formatCount } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

/** One labelled figure and how it changes: "Placed   100 → 50". */
function Figure({ label, from, to, hint }: { label: string; from: number; to: number; hint?: string }) {
  const changed = from !== to;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="text-sm text-muted-foreground" title={hint}>
        {label}
      </dt>
      <dd className="tabular flex items-center gap-1.5 text-sm">
        {changed ? (
          <>
            <span className="text-muted-foreground">{formatCount(from)}</span>
            <ArrowRight className="size-3 text-muted-foreground" aria-label="becomes" />
            <strong className="font-semibold">{formatCount(to)}</strong>
          </>
        ) : (
          <span className="text-muted-foreground">{formatCount(to)} (no change)</span>
        )}
      </dd>
    </div>
  );
}

/** One side of a transfer line: the warehouse's figures before and after. */
function Side({ role, name, children }: { role: "From" | "To"; name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 flex-1 rounded-md border border-border bg-muted/30 px-3 py-2">
      <p className="mb-1 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {role} · <span className="normal-case text-foreground">{name}</span>
      </p>
      <dl className="divide-y divide-border/60">{children}</dl>
    </div>
  );
}

/**
 * The lines of a transfer, one card each: how many moved and from which kind of stock, the figures at both warehouses
 * before and after with their names on them, and the racks the placed units came out of. Used by the review step (what
 * will happen) and by the transfer's page (what happened).
 */
export function TransferLines({
  lines,
  fromName,
  toName,
}: {
  lines: TransferLineView[];
  fromName: string;
  toName: string;
}) {
  return (
    <ul className="space-y-3">
      {lines.map((line) => (
        <li key={lineKey(line)} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">{lineName(line)}</p>
              {line.variantSku || line.sku ? (
                <p className="font-mono text-xs text-muted-foreground">{line.variantSku ?? line.sku}</p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="tabular text-lg font-semibold leading-tight">
                {formatCount(line.total)} <span className="text-sm font-normal text-muted-foreground">moved</span>
              </p>
              <p className="flex flex-wrap justify-end gap-1 pt-1">
                {line.fromPlaced > 0 ? <Badge variant="outline">{formatCount(line.fromPlaced)} from placed</Badge> : null}
                {line.fromUnplaced > 0 ? (
                  <Badge variant="outline">{formatCount(line.fromUnplaced)} from unplaced</Badge>
                ) : null}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-col items-stretch gap-2 md:flex-row">
            <Side role="From" name={fromName}>
              <Figure label="In stock" from={line.sourceOwnedBefore} to={line.sourceOwnedAfter} />
              <Figure label="Placed" hint="Kept at a zone, rack or bin" from={line.sourcePlacedBefore} to={line.sourcePlacedAfter} />
              <Figure label="Unplaced" hint="Not given a location yet" from={line.sourceUnplacedBefore} to={line.sourceUnplacedAfter} />
              {line.sourceOnRent > 0 ? (
                <div className="flex items-baseline justify-between gap-3 py-1">
                  <dt className="text-sm text-muted-foreground">Out on rent</dt>
                  <dd className="tabular text-sm text-muted-foreground">{formatCount(line.sourceOnRent)} (not moved)</dd>
                </div>
              ) : null}
            </Side>
            <ArrowRight className="mx-auto hidden size-5 shrink-0 self-center text-muted-foreground md:block" aria-hidden />
            <ArrowDown className="mx-auto size-5 shrink-0 text-muted-foreground md:hidden" aria-hidden />
            <Side role="To" name={toName}>
              <Figure label="In stock" from={line.destOwnedBefore} to={line.destOwnedAfter} />
              <Figure label="Unplaced" hint="Not given a location yet" from={line.destUnplacedBefore} to={line.destUnplacedAfter} />
              <p className="pt-1 text-xs text-[var(--warning)]">Arrives unplaced: needs a location</p>
            </Side>
          </div>

          {line.colours.length ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Colours moved: {line.colours.map((c) => `${formatCount(c.quantity)} ${c.name}`).join(", ")}
            </p>
          ) : null}

          {line.takenFrom.length ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <MapPin className="size-3.5" />
                Taken from
              </span>
              {line.takenFrom.map((t) => (
                <span
                  key={t.locationId}
                  className={cn("tabular rounded-full border border-border bg-muted px-2 py-0.5")}
                  title={`${formatCount(t.quantityBefore)} were kept here; ${formatCount(t.quantityBefore - t.quantity)} left`}
                >
                  <span className="font-mono">{t.locationCode ?? `location ${t.locationId}`}</span>
                  <span className="text-muted-foreground"> · </span>
                  <strong className="font-semibold">{formatCount(t.quantity)}</strong>
                  <span className="text-muted-foreground"> of {formatCount(t.quantityBefore)}</span>
                </span>
              ))}
            </div>
          ) : line.fromPlaced === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">Only unplaced stock moved; no location changed.</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
