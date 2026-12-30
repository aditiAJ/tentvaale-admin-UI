"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { ChevronRight, Mail, MapPin, MessageCircle, Pencil, Phone } from "lucide-react";
import { getCustomer, masterDataKeys } from "@/features/master-data/api";
import type { CustomerView } from "@/features/master-data/types";
import { telUrl, whatsappUrl } from "@/features/master-data/supplierUtils";
import { CustomerDialog } from "@/features/master-data/components/CustomerDialog";
import { CustomerTypeBadge, PricingLabel } from "@/features/master-data/components/PricingLabel";
import { listQuotationsByCustomer, quotationKeys } from "@/features/quotations/api";
import { bucketOf } from "@/features/quotations/source";
import { StatusBadge as QuotationStatusBadge } from "@/features/quotations/components/QuotationParts";
import { listOrdersByCustomer, orderKeys } from "@/features/orders/api";
import { ORDER_STATUS_VARIANT, formatEventDate } from "@/features/orders/display";
import { creditNoteKeys, getCustomerCreditBalance, listCreditNotesByCustomer } from "@/features/credit-notes/api";
import { CREDIT_NOTE_STATUS_VARIANT } from "@/features/credit-notes/display";
import { remainingCredit } from "@/features/credit-notes/types";
import { billingKeys, getOrderBalance } from "@/features/billing/api";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount, StatTile } from "@/components/ui/stat";

const LIST = "/master-data/customers";

type Tab = "quotations" | "orders" | "credit-notes";

/** A smaller figure on a phone, so a large amount stays on one line. */
const TILE = "min-w-0 p-3 sm:p-4 [&>p:nth-child(2)]:text-lg sm:[&>p:nth-child(2)]:text-2xl";

const titleCase = (status: string) => status.charAt(0) + status.slice(1).toLowerCase();
const inr = (amount: number) => formatMoney({ amount, currency: "INR" });

/**
 * One customer: how to reach them, how they are priced, and everything raised for them. Opened from the list by
 * `?customer=<id>`, with the open tab in the address too, so coming back from an order lands where it was left. It only
 * reads; each part is asked for, and shown, only for someone whose access includes it.
 */
export function CustomerDetail({ customerId }: { customerId: string }) {
  const canEdit = useCan("CUSTOMER_EDIT");
  const [editing, setEditing] = useState(false);

  const { data: customer, isPending, error, refetch } = useQuery({
    queryKey: masterDataKeys.customer(customerId),
    queryFn: ({ signal }) => getCustomer(customerId, signal),
  });
  const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400);

  return (
    <div className="space-y-4">
      <BackButton fallback={LIST} label="Customers" />

      {isPending ? (
        <>
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-64" />
        </>
      ) : null}

      {!customer && error ? (
        <Card>
          <EmptyState
            title={notFound ? "This customer was not found" : "Could not load this customer"}
            description={notFound ? "They may have been removed, or the link is out of date." : error.message}
            action={
              notFound ? undefined : (
                <Button variant="outline" onClick={() => refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      ) : null}

      {customer ? (
        <>
          <PageHeader
            title={customer.fullName}
            description={customer.companyName || undefined}
            actions={
              <>
                <CustomerTypeBadge customer={customer} />
                {canEdit ? (
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    <Pencil />
                    Edit
                  </Button>
                ) : null}
              </>
            }
          />
          <Contact customer={customer} />
          <Records customerId={customerId} />
          {editing ? <CustomerDialog existing={customer} onClose={() => setEditing(false)} /> : null}
        </>
      ) : null}
    </div>
  );
}

function Detail({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-break-word">{children || <span className="text-muted-foreground">Not given</span>}</dd>
    </div>
  );
}

function Contact({ customer }: { customer: CustomerView }) {
  const call = telUrl(customer.phone);
  const chat = whatsappUrl(customer.phone);
  const address = [customer.addressLine, customer.postalCode].filter(Boolean).join(", ");

  return (
    <Card className="p-4">
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Detail label="Phone">
          {customer.phone ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {call ? (
                <a href={call} className="tabular inline-flex items-center gap-1.5 hover:underline">
                  <Phone className="size-3.5 shrink-0" aria-hidden="true" />
                  {customer.phone}
                </a>
              ) : (
                <span className="tabular">{customer.phone}</span>
              )}
              {chat ? (
                <a
                  href={chat}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-success hover:underline"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
              ) : null}
            </span>
          ) : null}
        </Detail>
        <Detail label="Email">
          {customer.email ? (
            <a href={`mailto:${customer.email}`} className="inline-flex max-w-full items-start gap-1.5 hover:underline">
              <Mail className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-all">{customer.email}</span>
            </a>
          ) : null}
        </Detail>
        <Detail label="Pricing">
          <PricingLabel customer={customer} />
        </Detail>
        <Detail label="GSTIN">{customer.gstin ? <span className="font-mono text-xs">{customer.gstin}</span> : null}</Detail>
        <Detail label="State">{customer.state}</Detail>
        <Detail label="Address" className="lg:col-span-2">
          {address ? (
            <span className="inline-flex items-start gap-1.5">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              {address}
            </span>
          ) : null}
        </Detail>
        <Detail label="Customer ID">
          <span className="font-mono text-xs break-all">{customer.id}</span>
        </Detail>
      </dl>
    </Card>
  );
}

function Records({ customerId }: { customerId: string }) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const seesQuotations = useCan("QUOTATION_VIEW");
  const seesOrders = useCan("ORDER_VIEW");
  const seesCredit = useCan("CREDIT_NOTE_VIEW");
  const seesDue = useCan("PAYMENT_VIEW") && seesOrders && seesMoney;

  // Fresh on every visit, like the quotation and order lists: something raised a moment ago belongs here.
  const quotations = useQuery({
    queryKey: quotationKeys.byCustomer(customerId),
    queryFn: ({ signal }) => listQuotationsByCustomer(customerId, signal),
    enabled: seesQuotations,
    staleTime: 0,
  });
  const orders = useQuery({
    queryKey: orderKeys.byCustomer(customerId),
    queryFn: ({ signal }) => listOrdersByCustomer(customerId, signal),
    enabled: seesOrders,
    staleTime: 0,
  });
  const notes = useQuery({
    queryKey: creditNoteKeys.byCustomer(customerId),
    queryFn: ({ signal }) => listCreditNotesByCustomer(customerId, signal),
    enabled: seesCredit,
    staleTime: 0,
  });
  const credit = useQuery({
    queryKey: creditNoteKeys.balance(customerId),
    queryFn: ({ signal }) => getCustomerCreditBalance(customerId, signal),
    enabled: seesCredit && seesMoney,
    staleTime: 0,
  });

  // What is still to be paid is worked out by the server for one order at a time. A cancelled order owes nothing.
  const billed = seesDue ? (orders.data ?? []).filter((order) => order.status !== "CANCELLED") : [];
  const balances = useQueries({
    queries: billed.map((order) => ({
      queryKey: billingKeys.order(order.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getOrderBalance(order.id, signal),
    })),
  });
  const dueOf = new Map(billed.map((order, i) => [order.id, balances[i].data ? Number(balances[i].data.balance.amount) : undefined]));
  const dueFailed = orders.isError || balances.some((b) => b.isError);
  const dueKnown = orders.isSuccess && balances.every((b) => b.isSuccess);
  // Never a part-sum: until every order has answered there is no figure, and a failure says so.
  const due = [...dueOf.values()].reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const owing = [...dueOf.values()].filter((value) => (value ?? 0) > 0).length;

  const tabs = [
    seesQuotations ? { id: "quotations" as const, label: "Quotations", count: quotations.data?.length } : null,
    seesOrders ? { id: "orders" as const, label: "Orders", count: orders.data?.length } : null,
    seesCredit ? { id: "credit-notes" as const, label: "Credit notes", count: notes.data?.length } : null,
  ].filter((tab) => tab !== null);

  const params = useSearchParams();
  const active = tabs.find((tab) => tab.id === params.get("tab"))?.id ?? tabs[0]?.id;
  const choose = (tab: Tab) => {
    const next = new URLSearchParams(window.location.search);
    next.set("tab", tab);
    window.history.replaceState(null, "", `${window.location.pathname}?${next}`);
  };

  if (!active) return null;

  return (
    <>
      {/* Two across on a phone, where an odd last one takes the whole row. */}
      <div className="grid gap-3 min-[360px]:max-lg:grid-cols-2 min-[360px]:max-lg:[&>:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-3">
        {seesOrders ? (
          <StatTile
            className={TILE}
            label="Orders"
            value={orders.data ? formatCount(orders.data.length) : orders.isError ? "—" : "…"}
            hint={orders.isError ? "Could not be loaded" : undefined}
          />
        ) : null}
        {seesDue ? (
          <StatTile
            className={TILE}
            label="Amount due"
            value={dueFailed ? "—" : dueKnown ? inr(due) : "…"}
            hint={
              dueFailed
                ? "Could not be worked out"
                : dueKnown
                  ? owing > 0
                    ? `On ${owing} ${owing === 1 ? "order" : "orders"}`
                    : "Nothing to pay on orders"
                  : undefined
            }
          />
        ) : null}
        {seesCredit && seesMoney ? (
          <StatTile
            className={TILE}
            label="Unused credit"
            value={credit.data ? formatMoney(credit.data.availableCredit) : credit.isError ? "—" : "…"}
            hint={credit.isError ? "Could not be loaded" : "On credit notes"}
          />
        ) : null}
      </div>

      <div role="tablist" aria-label="Customer records" className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`customer-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls="customer-panel"
            onClick={() => choose(tab.id)}
            className={cn(
              "shrink-0 border-b-2 px-2.5 py-2.5 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:text-primary sm:px-3",
              active === tab.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
            {tab.count !== undefined ? <span className="tabular ml-1.5 text-xs text-muted-foreground">{tab.count}</span> : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="customer-panel" aria-labelledby={`customer-tab-${active}`}>
        {active === "quotations" ? (
          <RecordList key="quotations" query={quotations} noun="quotations">
            {(q) => (
              <RecordRow
                key={q.id}
                href={`/quotations?id=${q.id}`}
                number={q.quotationNumber}
                badge={<QuotationStatusBadge bucket={bucketOf(q)} />}
                detail={`Event date: ${formatEventDate(q.eventDate)}`}
                amount={seesMoney ? formatMoney(q.totalAmount) : undefined}
              />
            )}
          </RecordList>
        ) : null}
        {active === "orders" ? (
          <RecordList key="orders" query={orders} noun="orders">
            {(order) => {
              const owed = dueOf.get(order.id);
              return (
                <RecordRow
                  key={order.id}
                  href={`/orders?id=${order.id}`}
                  number={order.orderNumber}
                  badge={<Badge variant={ORDER_STATUS_VARIANT[order.status]}>{titleCase(order.status)}</Badge>}
                  detail={`Event date: ${formatEventDate(order.eventDate)}`}
                  amount={seesMoney ? formatMoney(order.totalAmount) : undefined}
                  note={owed === undefined ? undefined : owed > 0 ? `${inr(owed)} due` : "Paid"}
                  noteWarns={(owed ?? 0) > 0}
                />
              );
            }}
          </RecordList>
        ) : null}
        {active === "credit-notes" ? (
          <RecordList key="credit-notes" query={notes} noun="credit notes">
            {(note) => (
              <RecordRow
                key={note.id}
                href={`/credit-notes?id=${note.id}`}
                number={note.creditNoteNumber}
                badge={<Badge variant={CREDIT_NOTE_STATUS_VARIANT[note.status]}>{titleCase(note.status)}</Badge>}
                detail={[formatEventDate(note.issuedOn.slice(0, 10)), note.reason].filter(Boolean).join(" · ")}
                amount={seesMoney ? formatMoney(note.amount) : undefined}
                note={seesMoney && note.status === "ISSUED" ? `${inr(remainingCredit(note))} unused` : undefined}
              />
            )}
          </RecordList>
        ) : null}
      </div>
    </>
  );
}

/** One tab's records, a page at a time, with its own loading, failed and empty states. */
function RecordList<T>({
  query,
  noun,
  children,
}: {
  query: UseQueryResult<T[]>;
  noun: string;
  children: (row: T) => React.ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);

  if (query.isPending) return <Skeleton className="h-40" />;
  if (!query.data) {
    return (
      <Card>
        <EmptyState
          title={`Could not load the ${noun}`}
          description={query.error?.message}
          action={
            <Button variant="outline" onClick={() => query.refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }
  if (query.data.length === 0) {
    return (
      <Card>
        <EmptyState title={`No ${noun} for this customer yet`} />
      </Card>
    );
  }
  return (
    <Card>
      <ul className="divide-y divide-border">{paginate(query.data, page, pageSize).map(children)}</ul>
      <Pagination
        page={page}
        pageSize={pageSize}
        total={query.data.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        noun={noun}
      />
    </Card>
  );
}

function RecordRow({
  href,
  number,
  badge,
  detail,
  amount,
  note,
  noteWarns,
}: {
  href: string;
  number: string;
  badge: React.ReactNode;
  detail: string;
  amount?: string;
  note?: string;
  noteWarns?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-medium">{number}</span>
            {badge}
          </span>
          <span className="line-clamp-2 text-xs text-muted-foreground">{detail}</span>
        </span>
        <span className="shrink-0 text-right">
          {amount ? <span className="tabular block text-sm font-semibold">{amount}</span> : null}
          {note ? (
            <span className={cn("tabular block text-xs", noteWarns ? "text-warning" : "text-muted-foreground")}>{note}</span>
          ) : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
