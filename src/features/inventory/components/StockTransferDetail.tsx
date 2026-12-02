"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowRight, CalendarClock, MapPin, StickyNote, User, Warehouse } from "lucide-react";
import { getTransfer, transferKeys } from "@/features/inventory/api/transfers";
import { TransferLines } from "@/features/inventory/components/TransferLines";
import { formatWhen } from "@/features/inventory/components/StockTransfersPage";
import { useCan } from "@/features/auth";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";

const units = (n: number) => `${formatCount(n)} unit${n === 1 ? "" : "s"}`;

/** A warehouse at one end of the transfer, as a box saying what left or arrived. */
function End({ role, name, warehouseId, note }: { role: string; name: string; warehouseId: string; note: string }) {
  return (
    <Link
      href={`/master-data/warehouses?id=${warehouseId}`}
      className="group min-w-0 flex-1 rounded-lg border border-border bg-muted/30 px-4 py-3 transition-colors hover:border-primary/50"
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{role}</p>
      <p className="mt-0.5 flex items-center gap-1.5 truncate text-base font-semibold group-hover:underline">
        <Warehouse className="size-4 shrink-0 text-muted-foreground" />
        {name}
      </p>
      <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>
    </Link>
  );
}

/** One completed transfer, read only: it is never edited or deleted. */
export function StockTransferDetail({ id }: { id: string }) {
  const canSeeWarehouses = useCan("WAREHOUSE_VIEW");
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: transferKeys.detail(id),
    queryFn: ({ signal }) => getTransfer(id, signal),
    enabled: id !== "",
    retry: false,
  });

  const back = (
    <Link href="/inventory/stock-transfers" className={buttonVariants({ variant: "ghost", size: "sm" })}>
      <ArrowLeft />
      All transfers
    </Link>
  );

  if (!id || isError) {
    return (
      <div className="space-y-4">
        {back}
        <Alert
          tone="error"
          title={!id ? "No transfer was named in the link." : error instanceof Error ? error.message : "Could not load this transfer"}
        >
          {id ? (
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Try again
            </Button>
          ) : null}
        </Alert>
      </div>
    );
  }
  if (isPending || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const lineCount = data.lines.length;
  return (
    <div className="space-y-4">
      {back}

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Stock transfer</p>
            <h1 className="flex flex-wrap items-center gap-2 font-mono text-2xl font-semibold">
              {data.transferNumber}
              <Badge variant="success" className="font-sans">
                Completed
              </Badge>
            </h1>
          </div>
          <div className="text-right">
            <p className="tabular text-2xl font-semibold leading-tight">{formatCount(data.units)}</p>
            <p className="text-sm text-muted-foreground">
              units moved · {lineCount} product{lineCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <End role="From" name={data.fromWarehouseName} warehouseId={data.fromWarehouseId} note={`${units(data.units)} sent`} />
          <ArrowRight className="mx-auto hidden size-5 shrink-0 text-muted-foreground sm:block" aria-label="to" />
          <ArrowDown className="mx-auto size-5 shrink-0 text-muted-foreground sm:hidden" aria-hidden />
          <End
            role="To"
            name={data.toWarehouseName}
            warehouseId={data.toWarehouseId}
            note={`${units(data.units)} received, unplaced`}
          />
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="size-4" />
            {formatWhen(data.transferredAt)}
          </span>
          {data.transferredBy ? (
            <span className="inline-flex items-center gap-1.5">
              <User className="size-4" />
              By {data.transferredBy}
            </span>
          ) : null}
        </div>

        {data.notes ? (
          <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
            <StickyNote className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="text-muted-foreground">Note: </span>
              {data.notes}
            </span>
          </p>
        ) : null}
      </Card>

      <Alert tone="info" title={`These ${units(data.units)} arrived at ${data.toWarehouseName} unplaced`}>
        <p className="text-sm">
          A transfer never puts stock on a rack. If they are not placed yet, give them a zone, rack or bin so staff can
          find them.
        </p>
        {canSeeWarehouses ? (
          <Link
            href={`/master-data/warehouses?id=${data.toWarehouseId}&tab=placement`}
            className={buttonVariants({ size: "sm", className: "mt-2" })}
          >
            <MapPin />
            Place them in {data.toWarehouseName}
          </Link>
        ) : null}
      </Alert>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">What moved</h2>
        <TransferLines lines={data.lines} fromName={data.fromWarehouseName} toName={data.toWarehouseName} />
      </section>
    </div>
  );
}
