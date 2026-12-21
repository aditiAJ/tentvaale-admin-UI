"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { getOrder, orderKeys } from "@/features/orders/api";
import { getQuotation, quotationKeys } from "@/features/quotations/api";
import { QuotationForm } from "@/features/quotations/components/QuotationForm";
import { billingKeys, getOrderBalance } from "@/features/billing/api";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Changes an order on its quotation's form (ADR-022), at every stage but cancelled. The order and its quotation change
 * together when saved; the form shows, from the order's payments, whether money will go onto a credit note. What each stage
 * lets change is the server's call, and the form says in a line what that is.
 */
export function EditOrderPage({ orderId }: { orderId: string }) {
  const seesPayments = useCan("PAYMENT_VIEW");
  const order = useQuery({
    queryKey: orderKeys.byId(orderId),
    queryFn: ({ signal }) => getOrder(orderId, signal),
    enabled: orderId !== "",
    retry: false,
  });
  const quotationId = order.data?.quotationId ?? "";
  const quotation = useQuery({
    queryKey: quotationKeys.byId(quotationId),
    queryFn: ({ signal }) => getQuotation(quotationId, signal),
    enabled: quotationId !== "",
    retry: false,
  });
  const balance = useQuery({
    queryKey: billingKeys.order(orderId),
    queryFn: ({ signal }) => getOrderBalance(orderId, signal),
    enabled: seesPayments && orderId !== "",
    retry: false,
  });

  const back = (
    <Link href={orderId ? `/orders?id=${orderId}` : "/orders"} className={buttonVariants({ variant: "outline" })}>
      Back to order
    </Link>
  );
  const stop = (title: string, body?: React.ReactNode) => (
    <div className="space-y-4">
      <PageHeader title="Edit order" actions={back} />
      {body ?? <Alert tone="error" title={title} />}
    </div>
  );

  if (!orderId || (order.isError && order.error instanceof ApiError && order.error.status === 404)) {
    return stop(
      "",
      <Card>
        <EmptyState icon={<ClipboardList />} title="No order with that id" />
      </Card>,
    );
  }
  if (order.isError) return stop(order.error instanceof Error ? order.error.message : "The order could not be loaded");
  if (order.isPending) return <Skeleton className="h-96" />;
  if (order.data.status === "CANCELLED") return stop(`${order.data.orderNumber} is cancelled and cannot be changed.`);
  if (!quotationId) return stop(`${order.data.orderNumber} was not made from a quotation and cannot be edited.`);
  if (quotation.isError) {
    return stop(quotation.error instanceof Error ? quotation.error.message : "The order's quotation could not be loaded");
  }
  if (quotation.isPending || (seesPayments && balance.isPending)) return <Skeleton className="h-96" />;

  const b = balance.data;
  return (
    // Keyed by the quotation, so opening another order starts a fresh form.
    <QuotationForm
      key={quotation.data.id}
      existing={quotation.data}
      revision={{
        orderId,
        orderNumber: order.data.orderNumber,
        stage: order.data.status,
        held: b ? Number(b.verifiedPaid.amount) - Number(b.movedToCredit?.amount ?? 0) : undefined,
        creditApplied: b ? Number(b.creditApplied.amount) : undefined,
        scheduleTotal: b && b.schedule.length > 0 ? b.schedule.reduce((sum, line) => sum + Number(line.amount.amount), 0) : undefined,
        // Painting beyond a colour plan, charged at dispatch, is on the order and not on its quotation; an edit keeps it.
        keptRepaint:
          Math.max(
            Math.round((Number(order.data.repaintAmount?.amount ?? 0) - Number(quotation.data.repaintAmount?.amount ?? 0)) * 100) / 100,
            0,
          ) || undefined,
      }}
    />
  );
}
