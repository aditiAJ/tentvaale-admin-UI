"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, PiggyBank, Search } from "lucide-react";
import { depositKeys, getDepositSummary, listDeposits } from "@/features/deposits/api";
import {
  DEPOSIT_STATUSES,
  DEPOSIT_STATUS_LABEL,
  DEPOSIT_STATUS_VARIANT,
  type DepositLedgerView,
  type DepositStatus,
} from "@/features/deposits/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { StatTile, formatCount } from "@/components/ui/stat";
import { FilterChip, FilterRow } from "@/components/ui/filter-chip";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

function StatusBadge({ status }: { status: DepositStatus }) {
  return <Badge variant={DEPOSIT_STATUS_VARIANT[status]}>{DEPOSIT_STATUS_LABEL[status]}</Badge>;
}

/** A smaller figure on a phone, so a total in crores stays on one line. */
const TILE = "min-w-0 p-3 sm:p-4 [&>p:nth-child(2)]:text-lg sm:[&>p:nth-child(2)]:text-2xl";

const numberOf = (deposit: DepositLedgerView) => deposit.orderNumber ?? "Order";

/**
 * Every deposit the company holds, with what is held and what is waiting to be paid back.
 * Real backend only: the ledger list and the summary are endpoints. A table from a tablet up, a list of cards on a phone,
 * where six columns would only scroll sideways. Opening one hands its order id to the panel.
 */
export function DepositLedger({ onOpen }: { onOpen: (orderId: string) => void }) {
  const [status, setStatus] = useState<DepositStatus | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[1]);
  const q = search.trim();

  const summary = useQuery({
    queryKey: depositKeys.summary,
    queryFn: ({ signal }) => getDepositSummary(signal),
  });
  const list = useQuery({
    queryKey: depositKeys.list(status || undefined, q),
    queryFn: ({ signal }) => listDeposits({ status: status || undefined, q: q || undefined }, signal),
    placeholderData: keepPreviousData,
  });

  const rows = paginate(list.data ?? [], page, pageSize);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
        <StatTile
          className={TILE}
          label="Held"
          value={summary.data ? formatMoney(summary.data.heldAmount) : summary.isError ? "—" : "…"}
          hint={summary.data ? `${formatCount(summary.data.heldCount)} deposits` : undefined}
        />
        <StatTile
          className={TILE}
          label="Refunds to pay"
          value={summary.data ? formatMoney(summary.data.refundPendingAmount) : summary.isError ? "—" : "…"}
          hint={summary.data ? `${formatCount(summary.data.refundPendingCount)} awaiting payout` : undefined}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:order-last sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search by order number"
            aria-label="Search deposits by order number"
            className="pl-8"
          />
        </div>
        {/* One row that slides sideways on a phone, rather than two or three rows of buttons. */}
        <FilterRow aria-label="Deposit status">
          {(["", ...DEPOSIT_STATUSES] as const).map((value) => (
            <FilterChip
              key={value}
              active={status === value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
            >
              {value ? DEPOSIT_STATUS_LABEL[value] : "All"}
            </FilterChip>
          ))}
        </FilterRow>
      </div>

      {list.isPending ? <Skeleton className="h-40" /> : null}
      {list.error ? (
        <Alert tone="error" title={list.error instanceof Error ? list.error.message : "Could not load deposits"}>
          <Button variant="outline" size="sm" onClick={() => list.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : null}

      {list.data && list.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PiggyBank />}
            title={q || status ? "No deposits match" : "No deposits yet"}
            description={
              q || status
                ? "Try another order number or status."
                : "A deposit is held when an order is created from an accepted quotation with a deposit."
            }
          />
        </Card>
      ) : null}

      {rows.length > 0 ? (
        <Card className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")}>
          <ul className="divide-y divide-border md:hidden">
            {rows.map((deposit) => (
              <li key={deposit.id}>
                <button
                  type="button"
                  onClick={() => onOpen(deposit.orderId)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                >
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-medium">{numberOf(deposit)}</span>
                      <StatusBadge status={deposit.status} />
                    </span>
                    <span className="block text-xs text-muted-foreground">{formatDateTime(deposit.heldAt)}</span>
                  </span>
                  <span className="tabular shrink-0 text-sm font-semibold">{formatMoney(deposit.amountHeld)}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <TableWrapper className="hidden md:block">
            <Table>
              <THead>
                <tr>
                  <TH>Order</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Held</TH>
                  <TH className="text-right">Refunded</TH>
                  <TH className="text-right">Forfeited</TH>
                  <TH>Held on</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((deposit) => (
                  // The whole row opens it for a mouse; the button is what a keyboard and a screen reader use.
                  <TR key={deposit.id} className="cursor-pointer" onClick={() => onOpen(deposit.orderId)}>
                    <TD>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(deposit.orderId);
                        }}
                        className="rounded-sm font-mono text-sm text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        {numberOf(deposit)}
                      </button>
                    </TD>
                    <TD>
                      <StatusBadge status={deposit.status} />
                    </TD>
                    <TD className="text-right tabular">{formatMoney(deposit.amountHeld)}</TD>
                    <TD className="text-right tabular">{formatMoney(deposit.amountRefunded)}</TD>
                    <TD className="text-right tabular">{formatMoney(deposit.amountForfeited)}</TD>
                    <TD className="text-xs whitespace-nowrap text-muted-foreground">{formatDateTime(deposit.heldAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrapper>

          <Pagination
            page={page}
            pageSize={pageSize}
            total={list.data?.length ?? 0}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            noun="deposits"
          />
        </Card>
      ) : null}
    </div>
  );
}
