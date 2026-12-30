"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { SetHeadingRow } from "@/features/quotations/components/SetHeadingRow";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CalendarDays,
  CircleCheck,
  Clock,
  ClipboardList,
  FileText,
  MapPin,
  Pencil,
  PiggyBank,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import { getOrder, orderKeys } from "@/features/orders/api";
import { ORDER_STATUS_MEANING, type OrderLineView, type OrderStatus, type OrderView } from "@/features/orders/types";
import {
  OrderActionDialog,
  type OrderAction,
} from "@/features/orders/components/OrderActionDialog";
import { ORDER_STATUS_VARIANT, DEPOSIT_VARIANT, formatEventDate } from "@/features/orders/display";
import { dispatchDetailsKey, getDispatchDetails, getQuotation, quotationKeys } from "@/features/quotations/api";
import { inventoryKeys, listStockMovementsByOrder } from "@/features/inventory/api";
import type { MovementDirection } from "@/features/inventory/types";
import { orderFulfilment, type OrderFulfilment } from "@/features/inventory/fulfilment";
import { RecordMovementDialog } from "@/features/inventory/components/RecordMovementDialog";
import { DispatchWorkspace } from "@/features/orders/challans/DispatchWorkspace";
import { liveChallans, useChallanBoard } from "@/features/orders/challans/api";
import { depositKeys, getDepositByOrder } from "@/features/deposits/api";
import { ALLOWED_NEXT, DEPOSIT_STATUS_LABEL, type DepositLedgerView } from "@/features/deposits/types";
import {
  SettleDepositDialog,
  type SettleAction,
} from "@/features/deposits/components/SettleDepositDialog";
import { useCan } from "@/features/auth";
import { OrderBillingPanel } from "@/features/billing";
import { VenueDialog } from "@/features/quotations/components/VenueDialog";
import { EventDateDialog } from "@/features/quotations/components/EventDateDialog";
import { VenueRow, formatTime } from "@/features/quotations/components/QuotationParts";
import { MediaThumb, useLineMedia } from "@/features/master-data";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { statusLabel } from "@/lib/format";
import { BackButton } from "@/components/back-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PHONE_HIDDEN, Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { UnitTag, unitFromWire, useProductUnits } from "@/features/master-data/units";

const FLOW: OrderStatus[] = ["CONFIRMED", "DISPATCHED", "INSTALLATION", "RETURNED", "COMPLETED"];

/** The deposit transition a settle button takes, named as the deposits screen names it. */
const SETTLE_FOR: Record<string, { action: SettleAction; label: string }> = {
  REFUND_PENDING: { action: "request-refund", label: "Request refund" },
  REFUNDED: { action: "confirm-refunded", label: "Confirm refunded" },
  FORFEITED: { action: "forfeit", label: "Forfeit deposit" },
};

/** One order opened in the workspace, loaded by id so any link to it works. */
export function OrderDetail({
  orderId,
  backHref,
}: {
  orderId: string;
  /** Where Back goes when there is no screen of ours behind this one: the list it was opened from. */
  backHref: string;
}) {
  const { data, isPending, isError, error } = useQuery({
    queryKey: orderKeys.byId(orderId),
    queryFn: ({ signal }) => getOrder(orderId, signal),
    retry: false,
  });

  const notFound = isError && error instanceof ApiError && error.status === 404;

  return (
    <>
      <BackButton fallback={backHref} />

      {isPending ? <Skeleton className="h-48" /> : null}

      {notFound ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title="No order with that id"
            description="Either the id is wrong, or the order belongs to another company."
          />
        </Card>
      ) : null}

      {isError && !notFound ? (
        <Alert tone="error" title={error instanceof Error ? error.message : "Lookup failed"} />
      ) : null}

      {data ? <OrderWorkspace order={data} /> : null}
    </>
  );
}

function OrderWorkspace({ order }: { order: OrderView }) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const queryClient = useQueryClient();
  const [moving, setMoving] = useState<MovementDirection | null>(null);
  const [acting, setActing] = useState<OrderAction | null>(null);
  const [settling, setSettling] = useState<SettleAction | null>(null);
  const canProgress = useCan("ORDER_PROGRESS");
  const canCancel = useCan("ORDER_CANCEL");
  const canChangeOrder = useCan("ORDER_EDIT");
  // Items, rates and charges, on the quotation's form (ADR-022), at every stage but cancelled; the server limits what each stage lets change.
  const canReviseOrder = useCan("ORDER_REVISE") && order.status !== "CANCELLED" && Boolean(order.quotationId);
  const canReadStock = useCan("STOCK_VIEW");
  const canWriteStock = useCan("STOCK_MOVE");
  const canReadDeposit = useCan("DEPOSIT_VIEW");
  const canReadPayments = useCan("PAYMENT_VIEW");
  const canWriteDeposit = useCan("DEPOSIT_SETTLE");
  const canReadQuotation = useCan("QUOTATION_VIEW");
  const [editingVenue, setEditingVenue] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  /** The venue can be set or corrected until the first dispatch (the server enforces the same rule). */
  const canEditVenue = canChangeOrder && order.status === "CONFIRMED";
  const productMedia = useLineMedia();

  // The workspace's list and counts are keyed apart from this order, so a
  // status change made here (a dispatch, a return, a cancel) reaches them too.
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: orderKeys.list });
  }, [order.status, queryClient]);

  const movements = useQuery({
    queryKey: inventoryKeys.movementsByOrder(order.id),
    queryFn: ({ signal }) => listStockMovementsByOrder(order.id, signal),
    enabled: canReadStock,
    retry: false,
  });

  const deposit = useQuery({
    queryKey: depositKeys.byOrder(order.id),
    queryFn: ({ signal }) => getDepositByOrder(order.id, signal),
    enabled: canReadDeposit,
    retry: false,
  });

  const quotation = useQuery({
    queryKey: quotationKeys.byId(order.quotationId ?? ""),
    queryFn: ({ signal }) => getQuotation(order.quotationId ?? "", signal),
    enabled: canReadQuotation && Boolean(order.quotationId),
    retry: false,
  });

  // Venue and functions, without prices: for everyone who may see the order.
  const details = useQuery({
    queryKey: dispatchDetailsKey(order.id),
    queryFn: ({ signal }) => getDispatchDetails(order.id, order.quotationId ?? "", signal),
    enabled: Boolean(order.quotationId),
    retry: false,
  });

  // Trucks loaded through challans: dispatching by hand beside them is allowed, with a warning.
  const challanBoard = useChallanBoard(order.id, order.status !== "CANCELLED");
  // The order page shows either the order, or its dispatch lists and vehicles.
  const [view, setView] = useState<"order" | "dispatch">("order");
  const truckCount = liveChallans(challanBoard.data).length;
  const showTrucks =
    challanBoard.isSuccess && (order.status === "CONFIRMED" || order.status === "DISPATCHED" || order.status === "INSTALLATION" || truckCount > 0);
  const startMove = (direction: MovementDirection) => {
    if (
      direction === "OUTWARD" &&
      liveChallans(challanBoard.data).length > 0 &&
      !window.confirm("This order is dispatched with truck challans. Goods dispatched here are not on any challan. Continue?")
    ) {
      return;
    }
    setMoving(direction);
  };

  const fulfilment = useMemo(
    () => (movements.data ? orderFulfilment(order, movements.data) : null),
    [order, movements.data],
  );

  const ordered = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  const dispatched = fulfilment
    ? [...fulfilment.byProduct.values()].reduce((sum, entry) => sum + entry.dispatched, 0)
    : null;
  const returned = fulfilment
    ? [...fulfilment.byProduct.values()].reduce((sum, entry) => sum + entry.returned, 0)
    : null;

  return (
    <>
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg wrap-break-word">{order.customerName}</CardTitle>
              <Badge
                variant={ORDER_STATUS_VARIANT[order.status]}
                title={ORDER_STATUS_MEANING[order.status]}
              >
                {statusLabel(order.status)}
              </Badge>
            </div>
            <p className="font-mono text-sm">{order.orderNumber}</p>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {order.customerEmail ? <span>{order.customerEmail}</span> : null}
              {order.quotationId ? (
                <span>
                  {order.customerEmail ? "· " : ""}From quotation{" "}
                  {canReadQuotation ? (
                    <Link
                      href={`/quotations?id=${order.quotationId}`}
                      className="font-mono text-foreground hover:underline"
                    >
                      {details.data?.quotationNumber ?? order.quotationId}
                    </Link>
                  ) : (
                    <span className="font-mono text-foreground">{details.data?.quotationNumber ?? order.quotationId}</span>
                  )}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canReviseOrder ? (
              <Link href={`/orders/edit?id=${order.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Pencil />
                Edit order
              </Link>
            ) : null}
            {order.status !== "CANCELLED" ? (
              <>
                <Link href={`/orders/dispatch?id=${order.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <ClipboardList />
                  Dispatch list
                </Link>
                <Link href={`/orders/challan?id=${order.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <FileText />
                  Delivery challan
                </Link>
              </>
            ) : null}
            {order.status === "CONFIRMED" && canCancel ? (
              <Button size="sm" variant="outline" onClick={() => setActing("cancel")}>
                <X />
                Cancel order
              </Button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <OrderProgress status={order.status} />

          <NextStep
            order={order}
            fulfilment={fulfilment}
            deposit={deposit.data}
            canReadDeposit={canReadDeposit}
            can={{
              progressOrder: canProgress,
              writeStock: canWriteStock,
              writeDeposit: canWriteDeposit,
            }}
            onMove={startMove}
            onAct={setActing}
            onSettle={setSettling}
          />

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Event date</dt>
              <dd className="tabular mt-0.5 flex items-center gap-1 text-lg font-semibold">
                {formatEventDate(order.eventDate)}
                {canEditVenue && quotation.data ? (
                  <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Change event date" onClick={() => setEditingDate(true)}>
                    <Pencil className="size-3.5" />
                  </Button>
                ) : null}
              </dd>
            </div>
            <div className={seesMoney ? undefined : "hidden"}>
              <dt className="text-xs text-muted-foreground">Total</dt>
              <dd className="tabular mt-0.5 text-lg font-semibold">
                {formatMoney(order.totalAmount)}
              </dd>
            </div>
            <div className={seesMoney ? undefined : "hidden"}>
              <dt className="text-xs text-muted-foreground">Security deposit</dt>
              <dd className="tabular mt-0.5 text-lg font-semibold">
                {formatMoney(order.securityDeposit)}
              </dd>
              {deposit.data ? (
                <Badge variant={DEPOSIT_VARIANT[deposit.data.status]} className="mt-1">
                  {DEPOSIT_STATUS_LABEL[deposit.data.status]}
                </Badge>
              ) : null}
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Goods</dt>
              <dd className="tabular mt-0.5 text-sm">
                {fulfilment ? (
                  <>
                    <span className="text-lg font-semibold">{dispatched}</span>
                    <span className="text-muted-foreground"> / {ordered} dispatched</span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${dispatched} of ${ordered} dispatched`}>
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${ordered > 0 ? Math.min(100, Math.round(((dispatched ?? 0) / ordered) * 100)) : 0}%` }}
                      />
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {fulfilment.stillOut} out on rent · {returned} returned
                    </span>
                  </>
                ) : (
                  <span className="text-lg font-semibold">{ordered} ordered</span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {showTrucks ? (
        <div role="tablist" aria-label="Order view" className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          {(
            [
              ["order", "Order details", ClipboardList, null],
              ["dispatch", "Dispatch & trucks", Truck, truckCount || null],
            ] as const
          ).map(([key, label, Icon, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors sm:px-4",
                view === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
              {count ? (
                <span className={cn("tabular rounded-full px-1.5 text-xs", view === key ? "bg-primary-foreground/20" : "bg-muted")}>{count}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {showTrucks && view === "dispatch" ? (
        <DispatchWorkspace order={order} venue={details.data?.venue?.text ?? null} />
      ) : (
        <>
      {details.data && (details.data.venue || (canEditVenue && quotation.data)) ? (
        <Card className="space-y-3 p-4 sm:p-5">
          <h3 className="text-sm font-semibold">Event</h3>
          <VenueRow venue={details.data.venue} onEdit={canEditVenue && quotation.data ? () => setEditingVenue(true) : undefined} />
        </Card>
      ) : null}

      {editingVenue && quotation.data ? <VenueDialog quotation={quotation.data} onClose={() => setEditingVenue(false)} /> : null}
      {editingDate && quotation.data ? <EventDateDialog quotation={quotation.data} onClose={() => setEditingDate(false)} /> : null}

      {canReadDeposit ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle>Deposit</CardTitle>
            <Link
              href={`/deposits?orderId=${order.id}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Open deposit
            </Link>
          </CardHeader>
          <CardContent>
            {deposit.isPending ? <Skeleton className="h-12" /> : null}
            {deposit.isError ? (
              <p className="text-sm text-muted-foreground">
                {deposit.error instanceof ApiError && deposit.error.status === 404
                  ? "No deposit is held against this order."
                  : "The deposit could not be loaded."}
              </p>
            ) : null}
            {deposit.data ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-muted-foreground">Status</dt>
                  <dd className="mt-1">
                    <Badge variant={DEPOSIT_VARIANT[deposit.data.status]}>
                      {DEPOSIT_STATUS_LABEL[deposit.data.status]}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Held</dt>
                  <dd className="tabular mt-0.5 font-semibold">
                    {formatMoney(deposit.data.amountHeld)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Refunded</dt>
                  <dd className="tabular mt-0.5 font-semibold">
                    {formatMoney(deposit.data.amountRefunded)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Forfeited</dt>
                  <dd className="tabular mt-0.5 font-semibold">
                    {formatMoney(deposit.data.amountForfeited)}
                  </dd>
                </div>
              </dl>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {canReadPayments ? (
        <OrderBillingPanel
          orderId={order.id}
          dispatched={order.status !== "CONFIRMED" && order.status !== "CANCELLED"}
        />
      ) : null}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Items</h3>
          {canReadStock ? (
            <Link href={`/inventory/stock-movements?orderId=${order.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {movements.data?.length === 1 ? "1 movement" : `${movements.data?.length ?? 0} movements`}
            </Link>
          ) : null}
        </div>
        <OrderLines order={order} fulfilment={fulfilment} functions={functionsOf(order, details.data?.lines)} media={productMedia} />
      </section>
        </>
      )}

      {moving ? (
        <RecordMovementDialog
          orderId={order.id}
          initialDirection={moving}
          onClose={() => setMoving(null)}
        />
      ) : null}

      {acting ? (
        <OrderActionDialog
          action={acting}
          order={order}
          deposit={deposit.data}
          onClose={() => setActing(null)}
        />
      ) : null}

      {settling && deposit.data ? (
        <SettleDepositDialog
          action={settling}
          deposit={deposit.data}
          onClose={() => setSettling(null)}
        />
      ) : null}
    </>
  );
}

/**
 * What happens next, and the button that does it. Every action here is one the
 * screen already offered, under the same conditions — the order's status, the
 * goods still to send or still out, the deposit's allowed next steps and the
 * user's permissions. This only puts the one that matters now up front.
 */
function NextStep({
  order,
  fulfilment,
  deposit,
  canReadDeposit,
  can,
  onMove,
  onAct,
  onSettle,
}: {
  order: OrderView;
  fulfilment: OrderFulfilment | null;
  deposit: DepositLedgerView | undefined;
  canReadDeposit: boolean;
  can: { progressOrder: boolean; writeStock: boolean; writeDeposit: boolean };
  onMove: (direction: MovementDirection) => void;
  onAct: (action: OrderAction) => void;
  onSettle: (action: SettleAction) => void;
}) {
  const settled = deposit?.status === "REFUNDED" || deposit?.status === "FORFEITED";
  const settleButtons = (primary: boolean) =>
    deposit && can.writeDeposit
      ? ALLOWED_NEXT[deposit.status].map((next, index) => {
          const step = SETTLE_FOR[next];
          return (
            <Button
              key={next}
              size="sm"
              variant={primary && index === 0 ? "default" : "outline"}
              onClick={() => onSettle(step.action)}
            >
              <PiggyBank />
              {step.label}
            </Button>
          );
        })
      : null;

  let icon = <Truck />;
  let heading: string;
  let detail: string | null = null;
  let actions: React.ReactNode = null;

  switch (order.status) {
    case "CONFIRMED":
      heading = "Ready for dispatch";
      detail = `${order.lines.reduce((sum, line) => sum + line.quantity, 0)} items to send`;
      actions = can.writeStock ? (
        <Button size="sm" onClick={() => onMove("OUTWARD")}>
          <ArrowUpRight />
          Record dispatch
        </Button>
      ) : null;
      break;
    case "INSTALLATION":
      icon = <Wrench />;
      heading = "Being installed";
      detail = fulfilment
        ? [`${fulfilment.stillOut} out at the venue`, fulfilment.leftToDispatch > 0 ? `${fulfilment.leftToDispatch} still to dispatch` : null]
            .filter(Boolean)
            .join(" · ")
        : null;
      actions = can.writeStock ? (
        <>
          <Button size="sm" onClick={() => onMove("INWARD")}>
            <ArrowDownLeft />
            Record return
          </Button>
          {/* Items added to the order during installation can still be sent (ADR-022). */}
          {(fulfilment?.leftToDispatch ?? 0) > 0 ? (
            <Button size="sm" variant="outline" onClick={() => onMove("OUTWARD")}>
              <ArrowUpRight />
              Dispatch the rest
            </Button>
          ) : null}
        </>
      ) : null;
      break;
    case "DISPATCHED":
      heading = "Out on rent";
      detail = fulfilment
        ? [
            `${fulfilment.stillOut} out on rent`,
            fulfilment.leftToDispatch > 0 ? `${fulfilment.leftToDispatch} still to dispatch` : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : null;
      actions = can.writeStock || can.progressOrder ? (
        <>
          {/* No return here: goods only come back once installation has started (owner's rule, 2026-10-15). */}
          {can.progressOrder ? (
            <Button size="sm" onClick={() => onAct("start-installation")}>
              <Wrench />
              Start installation
            </Button>
          ) : null}
          {can.writeStock && (fulfilment?.leftToDispatch ?? 0) > 0 ? (
            <Button size="sm" variant="outline" onClick={() => onMove("OUTWARD")}>
              <ArrowUpRight />
              Dispatch the rest
            </Button>
          ) : null}
        </>
      ) : null;
      break;
    case "RETURNED":
      if (canReadDeposit && deposit && !settled) {
        icon = <PiggyBank />;
        heading = "Settle the deposit";
        detail = `${formatMoney(deposit.amountHeld)} · ${deposit.status.replace("_", " ").toLowerCase()}`;
        actions = settleButtons(true);
      } else {
        icon = <CircleCheck />;
        heading = "Ready to complete";
        detail = deposit ? `Deposit ${deposit.status.toLowerCase()}` : null;
        actions = can.progressOrder ? (
          <Button size="sm" onClick={() => onAct("complete")}>
            <Check />
            Complete order
          </Button>
        ) : null;
      }
      break;
    case "COMPLETED":
      icon = <CircleCheck />;
      heading = "Order complete";
      detail = deposit ? `Deposit ${deposit.status.toLowerCase()}` : null;
      break;
    case "CANCELLED":
      icon = <X />;
      heading = "Cancelled";
      detail = deposit ? `Deposit ${deposit.status.replace("_", " ").toLowerCase()}` : null;
      actions = deposit && !settled ? settleButtons(true) : null;
      break;
  }

  const done = order.status === "COMPLETED";
  const cancelled = order.status === "CANCELLED";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3",
        cancelled
          ? "border-destructive/30 bg-destructive/5"
          : done
            ? "border-border bg-muted/40"
            : "border-primary/30 bg-primary/5",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            "shrink-0 [&_svg]:size-5",
            cancelled ? "text-destructive" : done ? "text-muted-foreground" : "text-primary",
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{heading}</p>
          {detail ? <p className="tabular text-xs text-muted-foreground">{detail}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/**
 * The four steps an order walks through, with the current one marked. A
 * cancelled order shows where it stopped instead.
 */
/**
 * Where a stage sits relative to the order's status. Derived from the status
 * and the order of the steps alone; the lifecycle itself lives in the store.
 * "final" is the current stage of a finished order, and "cancelled" the current
 * stage of a cancelled one — both current, but ended rather than in progress.
 */
type StageState = "completed" | "current" | "final" | "cancelled" | "upcoming";

const STAGE_STATE_LABEL: Record<StageState, string> = {
  completed: "completed",
  current: "current stage",
  final: "completed, final stage",
  cancelled: "current stage, cancelled",
  upcoming: "upcoming",
};

/**
 * The lifecycle as a stepper: filled check nodes for stages already passed, a
 * ringed node for where the order is now, hollow dashed nodes for what is still
 * to come, and connectors that are solid up to the current stage and dashed
 * after it. Shape, fill and label weight carry the distinction as much as
 * colour does, and each stage's state is also spelled out for screen readers.
 *
 * A cancelled order shows the path it actually took — Confirmed, then
 * Cancelled — rather than a full lifecycle it can no longer follow.
 */
function OrderProgress({ status }: { status: OrderStatus }) {
  const steps: OrderStatus[] = status === "CANCELLED" ? ["CONFIRMED", "CANCELLED"] : FLOW;
  const reached = steps.indexOf(status);

  const stateOf = (step: OrderStatus, index: number): StageState => {
    if (index < reached) return "completed";
    if (index > reached) return "upcoming";
    if (step === "CANCELLED") return "cancelled";
    return step === "COMPLETED" ? "final" : "current";
  };

  return (
    <ol className="flex max-w-xl items-start" aria-label="Order progress">
      {steps.map((step, index) => {
        const state = stateOf(step, index);
        const isCurrent = index === reached;
        return (
          <li
            key={step}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
            aria-current={isCurrent ? "step" : undefined}
            title={ORDER_STATUS_MEANING[step]}
          >
            {/* The connector leading into this stage, from the previous one's centre. */}
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-3.5 right-1/2 left-[-50%] -translate-y-1/2",
                  state === "upcoming"
                    ? "border-t-2 border-dashed border-border"
                    : state === "cancelled"
                      ? "h-0.5 bg-destructive/60"
                      : "h-0.5 bg-primary",
                )}
              />
            ) : null}

            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                state === "completed" && "border-primary bg-primary text-primary-foreground",
                state === "current" && "border-primary bg-card ring-4 ring-primary/20",
                state === "final" && "border-success bg-success text-card ring-4 ring-success/20",
                state === "cancelled" &&
                  "border-destructive bg-destructive text-destructive-foreground ring-4 ring-destructive/20",
                state === "upcoming" && "border-dashed border-muted-foreground/40 bg-card",
              )}
            >
              {state === "completed" || state === "final" ? (
                <Check className="size-4" strokeWidth={3} />
              ) : state === "cancelled" ? (
                <X className="size-4" strokeWidth={3} />
              ) : state === "current" ? (
                <span className="size-2.5 rounded-full bg-primary" />
              ) : null}
            </span>

            <span
              className={cn(
                "max-w-full truncate px-0.5 text-xs",
                state === "completed" && "text-foreground",
                (state === "current" || state === "final") && "font-semibold text-foreground",
                state === "cancelled" && "font-semibold text-destructive",
                state === "upcoming" && "text-muted-foreground",
              )}
            >
              {statusLabel(step)}
              <span className="sr-only">, {STAGE_STATE_LABEL[state]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

interface LineFunction {
  name: string;
  date: string | null;
  startTime: string | null;
  venue: string | null;
}

/**
 * Which function each order line serves. The order copies its lines from the quotation, so a line is matched to the first
 * quotation line with the same product, variant and quantity that is not matched yet. A line with no match (or a quotation
 * written before functions were kept) is on no function.
 */
function functionsOf(
  order: OrderView,
  quoted:
    | {
        productId: string;
        variantId?: string | null;
        quantity: number;
        functionName?: string | null;
        functionDate?: string | null;
        functionStartTime?: string | null;
        functionVenue?: string | null;
      }[]
    | undefined,
): Map<string, LineFunction> {
  const found = new Map<string, LineFunction>();
  if (!quoted) return found;
  const used = new Set<number>();
  for (const line of order.lines) {
    const at = quoted.findIndex(
      (q, index) =>
        !used.has(index) && q.productId === line.productId && (q.variantId ?? null) === (line.variantId ?? null) && q.quantity === line.quantity,
    );
    if (at < 0) continue;
    used.add(at);
    const q = quoted[at];
    if (q.functionName) {
      found.set(line.id, { name: q.functionName, date: q.functionDate ?? null, startTime: q.functionStartTime ?? null, venue: q.functionVenue ?? null });
    }
  }
  return found;
}

const splitVariant = (name: string): { name: string; variant: string | null } => {
  const match = /^(.*?)\s*\(([^()]+)\)$/.exec(name);
  return match ? { name: match[1], variant: match[2] } : { name, variant: null };
};

/** The order's lines, one card per function when the quotation says which, with what has gone out and come back. */
function OrderLines({
  order,
  fulfilment,
  functions,
  media,
}: {
  order: OrderView;
  fulfilment: OrderFulfilment | null;
  functions: Map<string, LineFunction>;
  media: ReturnType<typeof useLineMedia>;
}) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const { unitOf } = useProductUnits();
  // Movements are counted per product, so a product on two lines shows its totals once, on the first.
  const firstOf = new Set(
    order.lines.filter((line, index) => order.lines.findIndex((o) => o.productId === line.productId) === index).map((l) => l.id),
  );

  const groups = new Map<string, { fn: LineFunction | null; lines: OrderLineView[] }>();
  for (const line of order.lines) {
    const fn = functions.get(line.id) ?? null;
    const key = fn ? `${fn.name}|${fn.date ?? ""}` : "";
    const group = groups.get(key) ?? { fn, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  const list = [...groups.values()];

  const table = (lines: OrderLineView[]) => (
    <TableWrapper>
      <Table>
        <THead>
          <tr>
            <TH>Item</TH>
            <TH className="text-right">Qty</TH>
            <TH className={cn("text-right", PHONE_HIDDEN)}>Days</TH>
            {fulfilment ? (
              <>
                <TH className={cn("text-right", PHONE_HIDDEN)}>Dispatched</TH>
                <TH className={cn("text-right", PHONE_HIDDEN)}>Returned</TH>
              </>
            ) : null}
            <TH className="text-right">Amount</TH>
          </tr>
        </THead>
        <TBody>
          {lines.map((line, index) => {
            const progress = firstOf.has(line.id) ? fulfilment?.byProduct.get(line.productId) : undefined;
            const { name, variant } = splitVariant(line.productName);
            const set = line.set;
            const startsSet = set && lines[index - 1]?.set?.groupId !== set.groupId;
            return (
              <Fragment key={line.id}>
              {startsSet ? (
                <SetHeadingRow
                  name={set.name}
                  sets={set.sets}
                  days={line.rentalDays}
                  discountPercent={set.discountPercent}
                  lineTotals={lines.filter((l) => l.set?.groupId === set.groupId).map((l) => Number(l.lineTotal?.amount ?? 0))}
                  before={0}
                  between={fulfilment ? 5 : 3}
                />
              ) : null}
              <TR>
                <TD>
                  <div className="flex items-center gap-2.5">
                    <MediaThumb media={media(line.productId, line.variantId)} />
                    <div className="min-w-0">
                      <span className="font-medium">{name}</span>
                      {variant ? <Badge className="ml-1.5 align-middle">{variant}</Badge> : null}
                      {!line.productId ? <Badge className="ml-1.5 align-middle">One-time</Badge> : null}
                      {line.paint ? <Badge className="ml-1.5 align-middle">{line.paint.colour}</Badge> : null}
                      {line.remark ? <span className="block text-xs italic text-muted-foreground">{line.remark}</span> : null}
                      <span className="tabular block text-xs text-muted-foreground sm:hidden">
                        {line.rentalDays} {line.rentalDays === 1 ? "day" : "days"}
                        {progress ? ` · ${progress.dispatched} dispatched · ${progress.returned} returned` : ""}
                      </span>
                    </div>
                  </div>
                </TD>
                <TD className="text-right tabular">
                  {line.quantity}
                  {line.productId ? <UnitTag unit={line.rateType ? unitFromWire(line.rateType) : unitOf(line.productId)} /> : null}
                </TD>
                <TD className={cn("text-right tabular", PHONE_HIDDEN)}>{line.rentalDays}</TD>
                {fulfilment ? (
                  <>
                    <TD className={cn("text-right tabular", PHONE_HIDDEN)}>{progress?.dispatched ?? ""}</TD>
                    <TD className={cn("text-right tabular", PHONE_HIDDEN)}>{progress?.returned ?? ""}</TD>
                  </>
                ) : null}
                <TD className="text-right tabular font-medium">
                  {seesMoney ? formatMoney(line.lineTotal) : null}
                  {seesMoney && line.paint ? (
                    <span className="block text-xs font-normal text-muted-foreground">+ {formatMoney({ amount: line.paint.amount, currency: "INR" })} repaint</span>
                  ) : null}
                  {line.paint?.sources != null && line.repaint ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      Colour plan: paint {line.repaint.planned ?? 0} of {line.quantity}
                    </span>
                  ) : null}
                  {line.repaint?.extra ? (
                    <span className="block text-xs font-normal text-[var(--warning)]">
                      {line.repaint.extra} painted beyond the plan
                      {seesMoney && line.paint ? `, ${formatMoney({ amount: line.repaint.extra * line.paint.rate, currency: "INR" })} added, plus GST` : ""}
                    </span>
                  ) : null}
                  {line.repaint && line.repaint.waived + line.repaint.notSent + line.repaint.charged > 0 ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {[
                        line.repaint.waived ? `${line.repaint.waived} already the colour` : null,
                        line.repaint.notSent ? `${line.repaint.notSent} not sent` : null,
                        line.repaint.charged ? `${line.repaint.charged} charged` : null,
                        line.repaint.pending ? `${line.repaint.pending} pending` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  ) : null}
                </TD>
              </TR>
              </Fragment>
            );
          })}
        </TBody>
      </Table>
    </TableWrapper>
  );

  if (!list.some((g) => g.fn)) {
    return <Card className="overflow-hidden">{table(order.lines)}</Card>;
  }

  return (
    <div className="space-y-3">
      {list.map((group) => {
        const total = group.lines.reduce((sum, l) => sum + Number(l.lineTotal?.amount ?? 0), 0);
        const time = formatTime(group.fn?.startTime);
        return (
          <Card key={group.fn ? `${group.fn.name}|${group.fn.date}` : "whole"} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border bg-muted/40 px-4 py-3">
              <h4 className="text-sm font-semibold">{group.fn?.name ?? "Whole event"}</h4>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {group.fn?.date ? (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="size-3.5" /> {formatEventDate(group.fn.date)}
                  </span>
                ) : null}
                {time ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" /> {time}
                  </span>
                ) : null}
                {group.fn?.venue ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" /> {group.fn.venue}
                  </span>
                ) : null}
              </span>
              {seesMoney ? <span className="tabular ml-auto text-sm font-semibold">{formatMoney({ amount: total, currency: "INR" })}</span> : null}
            </div>
            {table(group.lines)}
          </Card>
        );
      })}
    </div>
  );
}
