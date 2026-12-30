"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Boxes, CalendarDays, ChevronRight, ClipboardList, PiggyBank, SearchX } from "lucide-react";
import { listOrders, orderKeys } from "@/features/orders/api";
import type { OrderStatus, OrderView } from "@/features/orders/types";
import { OrderDetail } from "@/features/orders/components/OrderDetail";
import { DEPOSIT_VARIANT, ORDER_STATUS_HINT, ORDER_STATUS_VARIANT, formatEventDate } from "@/features/orders/display";
import { inventoryKeys, listStockMovementsByOrder } from "@/features/inventory/api";
import { orderFulfilment } from "@/features/inventory/fulfilment";
import { depositKeys, getDepositByOrder } from "@/features/deposits/api";
import { DEPOSIT_STATUS_LABEL } from "@/features/deposits/types";
import { useCan } from "@/features/auth";
import { formatMoney } from "@/lib/money";
import { statusLabel } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import {
  WorkspaceLayout,
  WorkspaceListSkeleton,
  WorkspaceSearch,
  workspaceHref,
  type WorkspaceFilter,
} from "@/components/workspace";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";

const stage = (status: OrderStatus, urgent = false): WorkspaceFilter & { status: OrderStatus } => ({
  key: status.toLowerCase(),
  label: statusLabel(status),
  status,
  hint: ORDER_STATUS_HINT[status],
  urgent,
});

/** The stages down the side, in lifecycle order. "" is all. `urgent` ones are waiting on the team. */
const TABS: (WorkspaceFilter & { status?: OrderStatus })[] = [
  { key: "", label: "All orders" },
  stage("CONFIRMED", true),
  stage("DISPATCHED", true),
  stage("INSTALLATION", true),
  stage("RETURNED", true),
  stage("COMPLETED"),
  stage("CANCELLED"),
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hrefFor = (filterKey: string, id?: string) => workspaceHref("/orders", filterKey, id);

/**
 * The order workspace: a list of stages beside every order, or one order opened. The stage and the open order come from
 * the URL (`?status=`, `?id=`), so the links conversion, deposits and credit notes make (`/orders?id=…`) land on their
 * order.
 */
export function OrdersPage({ orderId, status }: { orderId: string; status: string }) {
  const tab = TABS.find((candidate) => candidate.key === status.toLowerCase()) ?? TABS[0];
  // Kept here, not in the list, so that Back from an order finds the same search and page.
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[1]);
  const [paging, setPaging] = useState({ of: "", page: 1 });

  // Fresh on every visit: an order converted, moved or cancelled a moment ago changes the list and its counts.
  const list = useQuery({
    queryKey: orderKeys.list,
    queryFn: ({ signal }) => listOrders(signal),
    staleTime: 0,
    retry: false,
  });

  const counts = useMemo(() => {
    const byStatus = new Map<string, number>();
    for (const order of list.data ?? []) byStatus.set(order.status, (byStatus.get(order.status) ?? 0) + 1);
    return byStatus;
  }, [list.data]);

  return (
    <div className="space-y-4">
      <PageHeader title="Orders" />

      <WorkspaceLayout
        navLabel="Order stages"
        filters={TABS}
        activeKey={tab.key}
        counts={list.data ? counts : undefined}
        total={list.data?.length}
        hrefFor={(key) => hrefFor(key)}
        recordOpen={Boolean(orderId)}
      >
        {orderId ? (
          <OrderDetail key={orderId} orderId={orderId} backHref={hrefFor(tab.key)} />
        ) : (
          <OrderList
            orders={list.data}
            isPending={list.isPending}
            error={list.error}
            onRetry={() => list.refetch()}
            tab={tab}
            search={search}
            onSearch={setSearch}
            pageSize={pageSize}
            onPageSize={(size) => {
              setPageSize(size);
              setPaging({ of: "", page: 1 });
            }}
            paging={paging}
            onPaging={setPaging}
          />
        )}
      </WorkspaceLayout>
    </div>
  );
}

function OrderList({
  orders,
  isPending,
  error,
  onRetry,
  tab,
  search,
  onSearch,
  pageSize,
  onPageSize,
  paging,
  onPaging,
}: {
  orders: OrderView[] | undefined;
  isPending: boolean;
  error: Error | null;
  onRetry: () => void;
  tab: (typeof TABS)[number];
  search: string;
  onSearch: (value: string) => void;
  pageSize: number;
  onPageSize: (size: number) => void;
  paging: { of: string; page: number };
  onPaging: (paging: { of: string; page: number }) => void;
}) {
  const deferredSearch = useDeferredValue(search);
  const term = deferredSearch.trim().toLowerCase();

  const inTab = useMemo(() => (orders ?? []).filter((order) => !tab.status || order.status === tab.status), [orders, tab.status]);
  const visible = useMemo(() => {
    if (!term) return inTab;
    return inTab.filter(
      (order) =>
        order.customerName.toLowerCase().includes(term) ||
        order.orderNumber.toLowerCase().includes(term) ||
        (order.customerEmail ?? "").toLowerCase().includes(term) ||
        order.id.toLowerCase() === term ||
        order.quotationId?.toLowerCase() === term,
    );
  }, [inTab, term]);

  // Another stage or another search starts at its first page.
  const listed = `${tab.key}|${term}`;
  const page = paging.of === listed ? paging.page : 1;

  // A pasted id is still openable directly, including one the list does not hold.
  const pastedId = UUID.test(deferredSearch.trim()) ? deferredSearch.trim() : "";

  return (
    <>
      <WorkspaceSearch
        value={search}
        onChange={onSearch}
        placeholder="Search by customer, email or order number…"
        label="Search orders by customer, email or order number"
        summary={
          orders ? (
            <>
              {visible.length} of {inTab.length}
              {tab.hint ? ` · ${tab.hint}` : ""}
            </>
          ) : undefined
        }
      />

      {pastedId && !visible.some((order) => order.id === pastedId) ? (
        <Link
          href={hrefFor(tab.key, pastedId)}
          className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-4 py-3 text-sm hover:border-primary/40 hover:bg-muted/50"
        >
          <span className="min-w-0 break-all">
            Open order <span className="font-mono text-xs">{pastedId}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {isPending ? <WorkspaceListSkeleton /> : null}

      {error ? (
        <Card>
          <EmptyState
            title="Could not load orders"
            description={error.message}
            action={
              <Button variant="outline" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : null}

      {orders && visible.length === 0 ? (
        <Card>
          {term ? (
            <EmptyState
              icon={<SearchX />}
              title={`No orders match “${deferredSearch.trim()}”`}
              action={
                <Button variant="outline" onClick={() => onSearch("")}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState icon={<ClipboardList />} title={tab.status ? `No ${tab.label.toLowerCase()} orders` : "No orders yet"} description={tab.status ? undefined : "Orders appear when a quotation is accepted."} />
          )}
        </Card>
      ) : null}

      {visible.length > 0 ? (
        <>
          {/* As many cards to a row as fit the space. */}
          <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
            {paginate(visible, page, pageSize).map((order) => (
              <li key={order.id}>
                <OrderCard order={order} href={hrefFor(tab.key, order.id)} />
              </li>
            ))}
          </ul>
          {visible.length > PAGE_SIZES[0] ? (
            <Card className="[&>nav]:border-t-0">
              <Pagination
                noun="orders"
                page={page}
                pageSize={pageSize}
                total={visible.length}
                onPageChange={(next) => onPaging({ of: listed, page: next })}
                onPageSizeChange={onPageSize}
              />
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/**
 * One order as a card: who, when, how much is out, where the goods are and what the deposit is doing. Its deposit and goods
 * come from the same per-order reads the order page makes, so opening the order finds them already loaded.
 */
function OrderCard({ order, href }: { order: OrderView; href: string }) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const canReadStock = useCan("STOCK_VIEW");
  const canReadDeposit = useCan("DEPOSIT_VIEW");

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

  const ordered = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  const fulfilment = movements.data ? orderFulfilment(order, movements.data) : null;
  const dispatched = fulfilment ? [...fulfilment.byProduct.values()].reduce((sum, entry) => sum + entry.dispatched, 0) : null;
  const sentPercent = dispatched !== null && ordered > 0 ? Math.min(100, Math.round((dispatched / ordered) * 100)) : null;

  /** Where the goods are, in a few words: derived, never a status of its own. */
  const goods = (() => {
    if (order.status === "CANCELLED") return "Nothing dispatched";
    if (!fulfilment) return null;
    if (order.status === "CONFIRMED") return "Ready for dispatch";
    if (order.status === "DISPATCHED" || order.status === "INSTALLATION") {
      return [`${fulfilment.stillOut} out on rent`, fulfilment.leftToDispatch > 0 ? `${fulfilment.leftToDispatch} to dispatch` : null]
        .filter(Boolean)
        .join(" · ");
    }
    return "All returned";
  })();

  return (
    <Link
      href={href}
      className="flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-4 outline-none transition-colors hover:border-primary/60 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/50"
      aria-label={`Open ${order.orderNumber} for ${order.customerName}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{order.customerName}</p>
          <p className="font-mono text-xs text-muted-foreground">{order.orderNumber}</p>
        </div>
        <Badge variant={ORDER_STATUS_VARIANT[order.status]}>{statusLabel(order.status)}</Badge>
      </div>

      <div className="space-y-1.5 text-sm">
        <p className="flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="tabular">{formatEventDate(order.eventDate)}</span>
        </p>
        <p className="flex items-center gap-2 text-muted-foreground">
          <Boxes className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {ordered} {ordered === 1 ? "item" : "items"}
            {goods ? ` · ${goods}` : ""}
          </span>
        </p>
      </div>

      {sentPercent !== null && order.status !== "CANCELLED" ? (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${dispatched} of ${ordered} dispatched`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${sentPercent}%` }} />
          </div>
          <p className="tabular mt-1 text-xs text-muted-foreground">
            {dispatched} of {ordered} dispatched
          </p>
        </div>
      ) : null}

      {seesMoney ? (
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-t border-border pt-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <PiggyBank className="size-3" aria-hidden="true" />
              <span className="tabular">Deposit {formatMoney(order.securityDeposit)}</span>
            </p>
            {deposit.data ? (
              <Badge variant={DEPOSIT_VARIANT[deposit.data.status]} className="mt-1">
                {DEPOSIT_STATUS_LABEL[deposit.data.status]}
              </Badge>
            ) : null}
          </div>
          <p className="ml-auto text-right">
            <span className="block text-xs text-muted-foreground">Total</span>
            <span className="tabular text-base font-semibold">{formatMoney(order.totalAmount)}</span>
          </p>
        </div>
      ) : null}
    </Link>
  );
}
