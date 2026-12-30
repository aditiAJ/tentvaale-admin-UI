"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, PiggyBank } from "lucide-react";
import { depositKeys, getDepositByOrder } from "@/features/deposits/api";
import {
  ALLOWED_NEXT,
  DEPOSIT_STATUS_LABEL,
  DEPOSIT_STATUS_MEANING,
  DEPOSIT_STATUS_VARIANT,
} from "@/features/deposits/types";
import {
  SettleDepositDialog,
  type SettleAction,
} from "@/features/deposits/components/SettleDepositDialog";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

const ACTION_FOR: Record<string, { action: SettleAction; label: string; destructive: boolean }> = {
  REFUND_PENDING: { action: "request-refund", label: "Request refund", destructive: false },
  REFUNDED: { action: "confirm-refunded", label: "Confirm refunded", destructive: false },
  FORFEITED: { action: "forfeit", label: "Forfeit deposit", destructive: true },
};

/** One order's deposit in a panel over the list: the amounts, the dates and the settle steps. Full width on a phone. */
export function DepositPanel({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const canWrite = useCan("DEPOSIT_SETTLE");
  const [settling, setSettling] = useState<SettleAction | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: depositKeys.byOrder(orderId),
    queryFn: ({ signal }) => getDepositByOrder(orderId, signal),
    retry: false,
  });
  const notFound = isError && error instanceof ApiError && error.status === 404;

  // Escape reaches every open dialog, so while the settle dialog is over this panel only that one may close.
  const closePanel = useCallback(() => {
    if (settling === null) onClose();
  }, [settling, onClose]);
  const closeSettle = useCallback(() => setSettling(null), []);

  // Driven by the same transition table the backend enforces, so only moves the server will accept are offered.
  const steps = data && canWrite ? ALLOWED_NEXT[data.status].map((next) => ACTION_FOR[next]) : [];

  return (
    <>
      <Dialog
        open
        side
        className="max-w-lg"
        onClose={closePanel}
        title={data?.orderNumber ? `Deposit for ${data.orderNumber}` : "Deposit"}
        footer={
          steps.length > 0 ? (
            <>
              {/* The usual step sits last, on the right, as in every other dialog. */}
              {[...steps].reverse().map((step) => (
                <Button
                  key={step.action}
                  variant={step.destructive ? "outline" : "default"}
                  className={step.destructive ? "flex-1 text-destructive sm:flex-none" : "flex-1 sm:flex-none"}
                  onClick={() => setSettling(step.action)}
                >
                  {step.label}
                </Button>
              ))}
            </>
          ) : undefined
        }
      >
        {isPending ? <Skeleton className="h-48" /> : null}

        {notFound ? (
          <EmptyState
            icon={<PiggyBank />}
            title="No deposit is held for this order"
            description="No deposit was taken when the order was made."
          />
        ) : null}

        {isError && !notFound ? (
          <Alert tone="error" title={error instanceof Error ? error.message : "Could not load the deposit"}>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Try again
            </Button>
          </Alert>
        ) : null}

        {data ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <Badge variant={DEPOSIT_STATUS_VARIANT[data.status]}>{DEPOSIT_STATUS_LABEL[data.status]}</Badge>
                <p className="text-xs text-muted-foreground">{DEPOSIT_STATUS_MEANING[data.status]}</p>
              </div>
              <Link href={`/orders?id=${data.orderId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <ExternalLink />
                Open order
              </Link>
            </div>

            {data.refundExceedsHeld ? (
              <Alert
                tone="warning"
                title="More was refunded or kept than was held. This is allowed; please check the amounts."
              />
            ) : null}

            <dl className="rounded-lg border border-border bg-muted/30 p-4">
              <dt className="text-xs text-muted-foreground">Held</dt>
              <dd className="tabular mt-0.5 text-2xl font-semibold">{formatMoney(data.amountHeld)}</dd>
              <div className="mt-3 grid grid-cols-2 gap-4 border-t border-border pt-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Refunded</dt>
                  <dd className="tabular mt-0.5 font-semibold">{formatMoney(data.amountRefunded)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Forfeited</dt>
                  <dd className="tabular mt-0.5 font-semibold">{formatMoney(data.amountForfeited)}</dd>
                </div>
              </div>
            </dl>

            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Held since</dt>
                <dd className="tabular mt-0.5">{formatDateTime(data.heldAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Settled</dt>
                <dd className="tabular mt-0.5">{data.settledAt ? formatDateTime(data.settledAt) : "Not settled"}</dd>
              </div>
              {data.reason ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Reason</dt>
                  <dd className="mt-0.5 wrap-break-word">{data.reason}</dd>
                </div>
              ) : null}
            </dl>

            {!canWrite && ALLOWED_NEXT[data.status].length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Your account does not include refunding or forfeiting deposits.
              </p>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      {settling && data ? <SettleDepositDialog action={settling} deposit={data} onClose={closeSettle} /> : null}
    </>
  );
}
