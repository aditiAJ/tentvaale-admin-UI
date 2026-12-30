"use client";

import Link from "next/link";
import { useCan } from "@/features/auth";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { dashboardKeys, getDashboard } from "@/features/dashboard/api";
import {
  QuotationPipeline,
  type PipelineStage,
} from "@/features/dashboard/components/QuotationPipeline";
import { ORDER_STATUSES, type OrderStatus } from "@/features/orders/types";
import { ORDER_STATUS_HINT } from "@/features/orders/display";
import { formatMoney } from "@/lib/money";
import { statusLabel } from "@/lib/format";
import { formatCount, StatTile } from "@/components/ui/stat";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

const STAGES: Omit<PipelineStage, "count">[] = [
  {
    label: "Draft",
    color: "--viz-stage-1",
    description: "Started but not yet sent to the customer.",
  },
  {
    label: "Sent",
    color: "--viz-stage-2",
    description: "With the customer, awaiting a decision.",
  },
  {
    label: "Accepted",
    color: "--viz-stage-3",
    description: "Agreed by the customer but not yet turned into an order.",
  },
  {
    label: "Converted",
    color: "--viz-stage-4",
    description: "An order has been created from it.",
  },
];

/** Orders still being worked on: confirmed, dispatched, at installation or returned and not yet settled. */
function openOrders(byStatus: Partial<Record<OrderStatus, number>>): number {
  return ORDER_STATUSES.filter((status) => status !== "COMPLETED" && status !== "CANCELLED").reduce(
    (sum, status) => sum + (byStatus[status] ?? 0),
    0,
  );
}

export function DashboardPage() {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const opensOrders = useCan("ORDER_VIEW");
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: dashboardKeys.all,
    queryFn: ({ signal }) => getDashboard(signal),
  });

  const stages: PipelineStage[] = data
    ? [
        { ...STAGES[0], count: data.draftQuotations },
        { ...STAGES[1], count: data.sentQuotations },
        { ...STAGES[2], count: data.acceptedQuotations },
        { ...STAGES[3], count: data.convertedQuotations },
      ]
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        actions={
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={isFetching ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      {isError ? (
        <Card>
          <EmptyState
            title="Could not load the dashboard"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : null}

      {isPending ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : null}

      {data ? (
        <>
          {/* The tiles share the whole width, however many this person sees. */}
          <div className="grid grid-cols-2 gap-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
            {seesMoney ? <StatTile label="Total order value" value={formatMoney(data.totalOrderValue)} hint="Across all orders" /> : null}
            <StatTile label="Orders" value={formatCount(data.totalOrders)} hint="All time" />
            {data.ordersByStatus ? (
              <StatTile label="Open orders" value={formatCount(openOrders(data.ordersByStatus))} hint="Not yet completed or cancelled" />
            ) : null}
            <StatTile label="Awaiting customer" value={formatCount(data.sentQuotations)} hint="Quotations sent, no decision yet" />
          </div>

          {data.ordersByStatus ? (
            <Card>
              <CardHeader>
                <CardTitle>Orders by status</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {ORDER_STATUSES.map((status) => {
                    const tile = (
                      <StatTile
                        className="h-full"
                        label={statusLabel(status)}
                        value={formatCount(data.ordersByStatus?.[status] ?? 0)}
                        hint={ORDER_STATUS_HINT[status]}
                      />
                    );
                    return opensOrders ? (
                      <Link
                        key={status}
                        href={`/orders?status=${status.toLowerCase()}`}
                        className="rounded-lg outline-none transition-colors hover:[&>div]:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        {tile}
                      </Link>
                    ) : (
                      <div key={status}>{tile}</div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Quotation pipeline</CardTitle>
            </CardHeader>
            <CardContent>
              <QuotationPipeline stages={stages} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
