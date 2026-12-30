"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listOrders, orderKeys } from "@/features/orders/api";
import { useCan } from "@/features/auth";
import type { AvailabilityRow, DateStockResult } from "@/features/inventory/types";
import { daysLabel, periodLabel, stockItemKey, useStockOnDate, type StockPeriod } from "@/features/inventory/useStockOnDate";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

function Figures({ items }: { items: { label: string; value: number; tone?: string }[] }) {
  return (
    <dl className="flex rounded-lg border border-border bg-muted/30 p-4">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 flex-1">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className={cn("tabular mt-0.5 text-xl font-semibold", item.tone)}>{formatCount(item.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The orders holding the goods. A number links to its order for someone who may open orders. */
function Holders({ result }: { result: DateStockResult }) {
  const canOpenOrders = useCan("ORDER_VIEW");
  // The stock check names an order by its number only; the orders list (shared with the Orders page) gives its id.
  const orders = useQuery({
    queryKey: orderKeys.list,
    queryFn: ({ signal }) => listOrders(signal),
    enabled: canOpenOrders && result.blockedBy.length > 0,
  });
  if (result.blockedBy.length === 0) return <p className="text-sm text-muted-foreground">No order is holding it.</p>;
  const idOf = new Map((orders.data ?? []).map((order) => [order.orderNumber, order.id]));
  return (
    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
      {result.blockedBy.map((holder) => {
        const orderId = idOf.get(holder.orderNumber);
        return (
          <li key={`${holder.orderNumber}-${holder.from}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="min-w-0">
              {orderId ? (
                <Link
                  href={`/orders?id=${encodeURIComponent(orderId)}`}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {holder.orderNumber}
                </Link>
              ) : (
                <span className="font-medium">{holder.orderNumber}</span>
              )}
              <span className="block text-xs text-muted-foreground">{daysLabel(holder.from, holder.to)}</span>
            </span>
            <span className="tabular font-semibold">{formatCount(holder.quantity)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One product's stock in a panel over the list: today, on the chosen days, who holds it, and each variant. */
export function AvailabilityPanel({
  row,
  category,
  period,
  canCheckDate,
  onClose,
}: {
  row: AvailabilityRow;
  category?: string | null;
  period: StockPeriod | null;
  canCheckDate: boolean;
  onClose: () => void;
}) {
  // A single variant is the product itself.
  const variants = row.variants && row.variants.length > 1 ? row.variants : [];
  const whole = useStockOnDate(period, [{ productId: row.productId }]);
  const byVariant = useStockOnDate(
    period,
    variants.map((variant) => ({ productId: row.productId, variantId: variant.variantId })),
  );
  const result = whole.results.get(stockItemKey({ productId: row.productId }));

  return (
    <Dialog
      open
      side
      className="max-w-lg"
      onClose={onClose}
      title={row.productName}
      description={[row.sku, category].filter(Boolean).join(" · ")}
    >
      <div className="space-y-6">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Today, all warehouses</h3>
          <Figures
            items={[
              { label: "In stock", value: row.inStock },
              { label: "On rent", value: row.onRent },
            ]}
          />
        </section>

        {period ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{periodLabel(period)}</h3>
            {whole.failed ? (
              <Alert tone="error" title="The stock for these days could not be checked">
                <Button variant="outline" size="sm" onClick={() => whole.refetch()}>
                  Try again
                </Button>
              </Alert>
            ) : !result ? (
              <Skeleton className="h-20" />
            ) : result.note ? (
              <p className="text-sm text-muted-foreground">{result.note}</p>
            ) : (
              <>
                <Figures
                  items={[
                    { label: "Owned", value: result.total },
                    { label: "Booked", value: result.blocked },
                    { label: "Free", value: result.free, tone: result.free > 0 ? "text-[var(--success)]" : "text-destructive" },
                  ]}
                />
                {result.blocked > result.total ? (
                  <Alert tone="warning" title={`${formatCount(result.blocked - result.total)} more booked than owned.`} />
                ) : null}
                {result.total !== row.inStock + row.onRent ? (
                  <p className="text-xs text-muted-foreground">
                    Owned counts active warehouses only, up to the product&apos;s maximum orderable if one is set.
                  </p>
                ) : null}
                <h4 className="pt-2 text-xs font-medium text-muted-foreground">Held by</h4>
                <Holders result={result} />
              </>
            )}
          </section>
        ) : canCheckDate ? (
          <p className="text-sm text-muted-foreground">
            Choose an event date above the list to see what is free then, and which orders hold the rest.
          </p>
        ) : null}

        {variants.length > 0 ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Variants</h3>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-left font-medium">Variant</th>
                  <th className="py-1.5 pl-3 text-right font-medium">In stock</th>
                  <th className="py-1.5 pl-3 text-right font-medium">On rent</th>
                  {period ? <th className="py-1.5 pl-3 text-right font-medium">Free then</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {variants.map((variant) => {
                  const then = byVariant.results.get(stockItemKey({ productId: row.productId, variantId: variant.variantId }));
                  return (
                    <tr key={variant.variantId}>
                      <td className="py-2 wrap-anywhere">{variant.variantName}</td>
                      <td className="tabular py-2 pl-3 text-right">{formatCount(variant.inStock)}</td>
                      <td className="tabular py-2 pl-3 text-right">{formatCount(variant.onRent)}</td>
                      {period ? (
                        <td className="tabular py-2 pl-3 text-right font-semibold" title={then?.note ?? undefined}>
                          {then ? (then.note ? "—" : formatCount(then.free)) : byVariant.failed ? "—" : "…"}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : null}
      </div>
    </Dialog>
  );
}
