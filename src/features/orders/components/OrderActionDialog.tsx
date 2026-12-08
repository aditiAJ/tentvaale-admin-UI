"use client";

import { useCan } from "@/features/auth";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cancelOrder, completeOrder, orderKeys, startInstallation } from "@/features/orders/api";
import type { OrderView } from "@/features/orders/types";
import { previewRepaintCredit } from "@/features/orders/challans/paint";
import { IS_MOCK } from "@/services/data-source";
import { depositKeys } from "@/features/deposits/api";
import type { DepositLedgerView } from "@/features/deposits/types";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export type OrderAction = "cancel" | "complete" | "start-installation";

/**
 * Confirms one of the order transitions that are not a stock movement. Cancel and
 * complete are terminal, which is why they ask first; installation only marks the stage.
 */
export function OrderActionDialog({
  action,
  order,
  deposit,
  onClose,
}: {
  action: OrderAction;
  order: OrderView;
  deposit: DepositLedgerView | undefined;
  onClose: () => void;
}) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const cancelling = action === "cancel";
  const installing = action === "start-installation";
  // Paintable units never sent are credited as installation starts, so the amount is shown first.
  const neverSent = installing && order.lines.some((line) => (line.repaint?.pending ?? 0) > 0);
  const preview = useQuery({
    queryKey: ["orders", order.id, "repaint-preview"],
    queryFn: () => previewRepaintCredit(order.id, [], true),
    enabled: neverSent && !IS_MOCK,
    staleTime: 0,
    gcTime: 0,
  });

  const mutation = useMutation({
    mutationFn: () =>
      cancelling
        ? cancelOrder(order.id, reason.trim())
        : installing
          ? startInstallation(order.id)
          : completeOrder(order.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(orderKeys.byId(order.id), updated);
      queryClient.invalidateQueries({ queryKey: orderKeys.list });
      // Cancelling moves a held deposit to refund pending.
      queryClient.invalidateQueries({ queryKey: depositKeys.byOrder(order.id) });
      // A repaint charge may have just been credited.
      queryClient.invalidateQueries({ queryKey: ["billing"] });
      queryClient.invalidateQueries({ queryKey: ["credit-notes"] });
      toast.success(
        `${updated.orderNumber} ${cancelling ? "cancelled" : installing ? "moved to installation" : "completed"}`,
      );
      onClose();
    },
    onError: (mutationError) =>
      setError(
        mutationError instanceof ApiError ? mutationError.message : "Could not update the order.",
      ),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        cancelling
          ? `Cancel ${order.orderNumber}`
          : installing
            ? `Start installation for ${order.orderNumber}`
            : `Complete ${order.orderNumber}`
      }
      description={
        cancelling
          ? "Nothing has been dispatched, so no stock moves. This cannot be undone."
          : installing
            ? "Marks the goods as being installed at the venue. No stock moves; record the return when they are back."
            : "Closes the order. This cannot be undone."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Back
          </Button>
          <Button
            variant={cancelling ? "destructive" : "default"}
            disabled={mutation.isPending || (neverSent && preview.isFetching)}
            onClick={() => {
              setError(null);
              mutation.mutate();
            }}
          >
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {cancelling ? "Cancel order" : installing ? "Start installation" : "Complete order"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error" title={error} /> : null}
        {neverSent && preview.data && Number(preview.data.credit?.amount) > 0 ? (
          <Alert tone="warning" title={`${formatMoney(preview.data.credit)} will be credited to the customer`}>
            Some paintable items were never sent, so their repaint charge is not due. This can&apos;t be undone.
          </Alert>
        ) : null}

        {cancelling ? (
          <Field label="Reason" hint="Optional. Kept on the order.">
            {(props) => (
              <Input
                {...props}
                value={reason}
                maxLength={1000}
                onChange={(event) => setReason(event.target.value)}
                disabled={mutation.isPending}
              />
            )}
          </Field>
        ) : null}

        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Customer</dt>
            <dd className="mt-0.5 text-sm font-medium">{order.customerName}</dd>
          </div>
          <div className={seesMoney ? undefined : "hidden"}>
            <dt className="text-xs text-muted-foreground">Security deposit</dt>
            <dd className="mt-0.5 text-sm font-medium">
              {deposit ? (
                <>
                  <span className="tabular">{formatMoney(deposit.amountHeld)}</span>
                  {" · "}
                  {cancelling && deposit.status === "HELD"
                    ? "moves to refund pending"
                    : deposit.status.replace("_", " ").toLowerCase()}
                </>
              ) : (
                formatMoney(order.securityDeposit)
              )}
            </dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}
