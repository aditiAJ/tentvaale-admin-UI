"use client";

import { useQuotationRights } from "@/features/quotations/rights";
import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, FileText, MapPin, Pencil, Plus, SearchX } from "lucide-react";
import { getQuotation, listQuotations, quotationKeys } from "@/features/quotations/api";
import type { QuotationView } from "@/features/quotations/types";
import { bucketOf, isFromStorefront, type QuotationBucket } from "@/features/quotations/source";
import { QuotationVersions } from "@/features/quotations/components/QuotationPanels";
import { QuotationPlanPanel } from "@/features/quotations/components/QuotationPlanPanel";
import { ReceivedCards, ReceivedDetail } from "@/features/quotations/components/ReceivedView";
import { RepaintNotice } from "@/features/quotations/components/RepaintNotice";
import {
  LinesByFunction,
  PriceGrid,
  StatusBadge,
  StatusStepper,
  VenueRow,
  formatEventDate,
} from "@/features/quotations/components/QuotationParts";
import { QuotationActions } from "@/features/quotations/components/QuotationActions";
import { useCan } from "@/features/auth";
import { VenueDialog } from "@/features/quotations/components/VenueDialog";
import { EventDateDialog } from "@/features/quotations/components/EventDateDialog";
import { ConvertToOrderDialog } from "@/features/orders";
import { OrderBillingPanel } from "@/features/billing";
import { IS_MOCK } from "@/services/data-source";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { WorkspaceLayout, WorkspaceListSkeleton, WorkspaceSearch, type WorkspaceFilter } from "@/components/workspace";
import { BackButton } from "@/components/back-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";

/**
 * The status chips of the "Quotations" side, in the order a quotation moves through them. Requests from the storefront that
 * nobody has priced yet are not here: they have their own tab, "Received".
 */
const FILTERS: { key: string; label: string; status?: QuotationBucket }[] = [
  { key: "all", label: "All" },
  ...(IS_MOCK
    ? [
        { key: "new", label: "New", status: "NEW" as const },
        { key: "reviewed", label: "Reviewed", status: "REVIEWED" as const },
      ]
    : []),
  { key: "draft", label: "Draft", status: "DRAFT" },
  { key: "sent", label: "Sent", status: "SENT" },
  { key: "accepted", label: "Accepted", status: "ACCEPTED" },
  { key: "converted", label: "Order placed", status: "CONVERTED" },
  { key: "rejected", label: "Closed", status: "REJECTED" },
  { key: "expired", label: "Expired", status: "EXPIRED" },
  ...(IS_MOCK ? [{ key: "discarded", label: "Discarded", status: "DISCARDED" as const }] : []),
];

/** What each stage means, shown beside the list's count. */
const STAGE_HINT: Record<string, string> = {
  draft: "Being prepared, not sent",
  sent: "With the customer",
  accepted: "Approved, ready for an order",
  converted: "Became an order",
  rejected: "Closed by staff or the customer",
  expired: "Past its validity date",
  new: "Newly raised",
  reviewed: "Looked at",
  discarded: "Set aside",
};

/** The list beside the page: what customers sent in, then each stage of the flow. */
const STAGES: WorkspaceFilter[] = [
  { key: "received", label: "Received", status: "RECEIVED", urgent: true },
  ...FILTERS.map((filter, index) => ({ ...filter, group: index === 0 ? "Quotations" : undefined })),
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The page URL for a tab or chip, optionally with a quotation open in it. */
function hrefFor(status: string, id?: string) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (id) params.set("id", id);
  const query = params.toString();
  return query ? `/quotations?${query}` : "/quotations";
}

/**
 * Quotations in two places. "Received" holds what customers sent in from the storefront and nobody has priced yet, as cards
 * you open to price and send back. "Quotations" holds everything that is in the flow (draft, sent, accepted, order placed,
 * rejected, expired), whoever started it. `?status=` picks the tab or chip and `?id=` opens one, so every view can be
 * linked to and reloaded.
 */
export function QuotationsPage({ quotationId, status }: { quotationId: string; status: string }) {
  const canWrite = useCan("QUOTATION_ADD");
  // Kept here, not in the list, so that Back from a quotation finds the same search and page.
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[1]);
  const [paging, setPaging] = useState({ of: "", page: 1 });

  // Fresh on every visit: a quotation raised, edited or converted a moment ago changes what the list shows.
  const list = useQuery({
    queryKey: quotationKeys.list,
    queryFn: ({ signal }) => listQuotations(signal),
    staleTime: 0,
    retry: false,
  });

  const received = useMemo(() => (list.data ?? []).filter((q) => bucketOf(q) === "RECEIVED"), [list.data]);
  const inFlow = useMemo(() => (list.data ?? []).filter((q) => bucketOf(q) !== "RECEIVED"), [list.data]);
  const counts = useMemo(() => {
    const byBucket = new Map<string, number>();
    for (const q of list.data ?? []) byBucket.set(bucketOf(q), (byBucket.get(bucketOf(q)) ?? 0) + 1);
    return byBucket;
  }, [list.data]);

  // With nothing asked for, a visit starts on Received when something is waiting there.
  const tab: "received" | "flow" = status.toLowerCase() === "received" ? "received" : status === "" && received.length > 0 && list.data ? "received" : "flow";
  const chip = FILTERS.find((f) => f.key === status.toLowerCase()) ?? FILTERS[0];
  const tabKey = tab === "received" ? "received" : chip.key;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quotations"
        actions={
          canWrite ? (
            <Link href="/quotations/new" className={buttonVariants()}>
              <Plus />
              New quotation
            </Link>
          ) : null
        }
      />

      <WorkspaceLayout
        navLabel="Quotation sections"
        filters={STAGES}
        activeKey={tabKey}
        counts={list.data ? counts : undefined}
        total={inFlow.length}
        hrefFor={(key) => hrefFor(key)}
        recordOpen={Boolean(quotationId)}
      >
          {quotationId ? (
            <QuotationDetail
              key={quotationId}
              quotationId={quotationId}
              backHref={hrefFor(tabKey)}
            />
          ) : list.error ? (
            <Card>
              <EmptyState
                title="Could not load quotations"
                description={list.error.message}
                action={
                  <Button variant="outline" onClick={() => list.refetch()}>
                    Try again
                  </Button>
                }
              />
            </Card>
          ) : list.isPending ? (
            <WorkspaceListSkeleton />
          ) : tab === "received" ? (
            <ReceivedCards quotations={received} hrefFor={(id) => hrefFor("received", id)} />
          ) : (
            <QuotationList
              quotations={inFlow}
              chip={chip}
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

function QuotationList({
  quotations,
  chip,
  search,
  onSearch,
  pageSize,
  onPageSize,
  paging,
  onPaging,
}: {
  quotations: QuotationView[];
  chip: (typeof FILTERS)[number];
  search: string;
  onSearch: (value: string) => void;
  pageSize: number;
  onPageSize: (size: number) => void;
  paging: { of: string; page: number };
  onPaging: (paging: { of: string; page: number }) => void;
}) {
  const deferred = useDeferredValue(search);
  const term = deferred.trim().toLowerCase();
  const inChip = useMemo(() => quotations.filter((q) => !chip.status || bucketOf(q) === chip.status), [quotations, chip.status]);
  const visible = useMemo(
    () =>
      !term
        ? inChip
        : inChip.filter(
            (q) =>
              q.customerName.toLowerCase().includes(term) ||
              q.quotationNumber.toLowerCase().includes(term) ||
              (q.customerEmail ?? "").toLowerCase().includes(term) ||
              q.id.toLowerCase() === term,
          ),
    [inChip, term],
  );
  // Another stage or another search starts at its first page.
  const listed = `${chip.key}|${term}`;
  const page = paging.of === listed ? paging.page : 1;
  // A pasted id still opens directly, including one the list does not hold.
  const pastedId = UUID.test(deferred.trim()) ? deferred.trim() : "";

  return (
    <div className="space-y-4">
      <WorkspaceSearch
        value={search}
        onChange={onSearch}
        placeholder="Search by customer, email or number…"
        label="Search quotations by customer, email or quotation number"
        summary={
          <>
            {visible.length} of {inChip.length}
            {STAGE_HINT[chip.key] ? ` · ${STAGE_HINT[chip.key]}` : ""}
          </>
        }
      />

      {pastedId && !visible.some((q) => q.id === pastedId) ? (
        <Link
          href={hrefFor(chip.key, pastedId)}
          className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-4 py-3 text-sm hover:border-primary/40 hover:bg-muted/50"
        >
          <span className="min-w-0 break-all">
            Open quotation <span className="font-mono text-xs">{pastedId}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      {visible.length === 0 ? (
        <Card>
          {term ? (
            <EmptyState
              icon={<SearchX />}
              title={`No quotations match “${deferred.trim()}”`}
              action={
                <Button variant="outline" onClick={() => onSearch("")}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<FileText />}
              title={chip.status ? `No ${chip.label.toLowerCase()} quotations` : "No quotations yet"}
              description={chip.status ? undefined : "Use New quotation to raise one."}
            />
          )}
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {paginate(visible, page, pageSize).map((q) => (
              <li key={q.id}>
                <Link
                  href={hrefFor(chip.key, q.id)}
                  className="group flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 sm:gap-4"
                  aria-label={`Open ${q.quotationNumber} for ${q.customerName}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-sm font-semibold">{q.customerName}</span>
                      <StatusBadge bucket={bucketOf(q)} />
                      {isFromStorefront(q) ? <Badge variant="outline">From storefront</Badge> : null}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="font-mono">{q.quotationNumber}</span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3" /> {formatEventDate(q.eventDate)}
                      </span>
                      {q.venue?.text ? (
                        <span className="inline-flex max-w-56 items-center gap-1 truncate">
                          <MapPin className="size-3 shrink-0" /> <span className="truncate">{q.venue.text}</span>
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular text-sm font-semibold">{formatMoney(q.totalAmount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {q.lines.length} line{q.lines.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination
            noun="quotations"
            page={page}
            pageSize={pageSize}
            total={visible.length}
            onPageChange={(next) => onPaging({ of: listed, page: next })}
            onPageSizeChange={onPageSize}
          />
        </Card>
      )}
    </div>
  );
}

/** One quotation, opened. A request nobody has priced yet gets the request view; everything else the quotation view. */
/** `backHref` is where Back goes when there is no screen of ours behind this one: the list it was opened from. */
function QuotationDetail({ quotationId, backHref }: { quotationId: string; backHref: string }) {
  const [converting, setConverting] = useState(false);
  const canReadPayments = useCan("PAYMENT_VIEW");

  const { data, isPending, isError, error } = useQuery({
    queryKey: quotationKeys.byId(quotationId),
    queryFn: ({ signal }) => getQuotation(quotationId, signal),
    retry: false,
  });
  const notFound = isError && error instanceof ApiError && error.status === 404;

  return (
    <div className="space-y-4">
      <BackButton fallback={backHref} />

      {isPending ? <Skeleton className="h-48" /> : null}

      {notFound ? (
        <Card>
          <EmptyState icon={<FileText />} title="No quotation with that id" description="Either the id is wrong, or the quotation belongs to another company." />
        </Card>
      ) : null}
      {isError && !notFound ? <Alert tone="error" title={error instanceof Error ? error.message : "Lookup failed"} /> : null}

      {data && bucketOf(data) === "RECEIVED" ? (
        <ReceivedDetail quotation={data} actions={<QuotationActions quotation={data} received onConvert={() => setConverting(true)} />} />
      ) : null}

      {data && bucketOf(data) !== "RECEIVED" ? (
        <FlowDetail quotation={data} onConvert={() => setConverting(true)} showBilling={canReadPayments} />
      ) : null}

      {data && converting ? <ConvertToOrderDialog quotation={data} onClose={() => setConverting(false)} /> : null}
    </div>
  );
}

function FlowDetail({ quotation: q, onConvert, showBilling }: { quotation: QuotationView; onConvert: () => void; showBilling: boolean }) {
  const bucket = bucketOf(q);
  const rights = useQuotationRights();
  const [editingVenue, setEditingVenue] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  // Any status but closed or expired; once it has an order the server also refuses after the first dispatch.
  const canEditDate = rights.mayMove(q.status) && q.status !== "REJECTED" && q.status !== "EXPIRED";
  return (
    <>
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold wrap-break-word">{q.customerName}</h2>
              <StatusBadge bucket={bucket} />
              {isFromStorefront(q) ? <Badge variant="outline">From storefront</Badge> : null}
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono text-foreground">{q.quotationNumber}</span>
              {q.customerEmail ? ` · ${q.customerEmail}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:flex-auto">
            <QuotationActions quotation={q} onConvert={onConvert} />
          </div>
        </div>
        <StatusStepper status={q.status} wasSent={Boolean(q.sentAt)} />
        {q.changeRequestNote ? <Alert tone="warning" title={`Customer asked for changes: ${q.changeRequestNote}`} /> : null}
        {q.status === "REJECTED" && q.rejectionReason ? <Alert tone="error" title={`Closed: ${q.rejectionReason}`} /> : null}
      </Card>

      <RepaintNotice quotation={q} />

      <Card className="space-y-4 p-4 sm:p-5">
        {/* The dates across the top, the bill under them, the venue at the bottom: each uses the full width. */}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
          <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5">
            <dt className="text-xs text-muted-foreground">Event date</dt>
            <dd className="tabular mt-0.5 flex items-center gap-1 text-sm font-medium">
              {formatEventDate(q.eventDate, true)}
              {canEditDate ? (
                <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Change event date" onClick={() => setEditingDate(true)}>
                  <Pencil className="size-3.5" />
                </Button>
              ) : null}
            </dd>
          </div>
          {q.sentAt ? (
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5">
              <dt className="text-xs text-muted-foreground">Sent to customer</dt>
              <dd className="tabular mt-0.5 text-sm font-medium">{formatDateTime(q.sentAt)}</dd>
            </div>
          ) : null}
          {q.acceptedAt ? (
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5">
              <dt className="text-xs text-muted-foreground">Accepted</dt>
              <dd className="tabular mt-0.5 text-sm font-medium">{formatDateTime(q.acceptedAt)}</dd>
            </div>
          ) : null}
          {(q.policies ?? []).length > 0 ? (
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5">
              <dt className="text-xs text-muted-foreground">Policies (current versions)</dt>
              <dd className="mt-0.5 text-sm font-medium">{(q.policies ?? []).map((p) => `${p.kind.toLowerCase()} v${p.version}`).join(", ")}</dd>
            </div>
          ) : null}
        </dl>
        <PriceGrid quotation={q} />
        <VenueRow
          venue={q.venue}
          onEdit={canEditDate ? () => setEditingVenue(true) : undefined}
        />
        {editingVenue ? <VenueDialog quotation={q} onClose={() => setEditingVenue(false)} /> : null}
        {editingDate ? <EventDateDialog quotation={q} onClose={() => setEditingDate(false)} /> : null}
      </Card>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Items</h3>
        <LinesByFunction quotation={q} />
        {isFromStorefront(q) && !q.lines.some((l) => l.functionName) ? <QuotationPlanPanel quotation={q} /> : null}
      </section>

      {showBilling && (q.status === "SENT" || q.status === "ACCEPTED") ? (
        <OrderBillingPanel quotationId={q.id} acceptsOnPayment={q.status === "SENT"} />
      ) : null}

      <QuotationVersions quotationId={q.id} />

      <p className="px-1 text-xs text-muted-foreground">
        Prices are fixed when a quotation is raised: a later rate change does not alter it.
      </p>
    </>
  );
}
