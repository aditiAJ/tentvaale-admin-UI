"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCan } from "@/features/auth";
import {
  MODE_LABEL,
  PAYMENT_MODES,
  STATUS_LABEL,
  billingKeys,
  getLedger,
  type LedgerFilter,
  type PaymentMode,
  type PaymentStatus,
} from "@/features/billing/api";
import { PaymentRowActions, PaymentStatusCell } from "@/features/billing/components/PaymentParts";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** "" is every status; the page opens on what Accounts have to check. */
type StatusChoice = PaymentStatus | "";

/**
 * Every payment of the company, for Accounts: the ones waiting to be checked first, and a way to search the rest by
 * order, UTR or receipt number, mode and date. Verify, reject, edit, void and history work from here as they do on
 * an order.
 */
export function PaymentQueuePage() {
  const canEdit = useCan("PAYMENT_EDIT");
  const canVerify = useCan("PAYMENT_VERIFY");
  const canVoid = useCan("PAYMENT_VOID");
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusChoice>("RECORDED");
  const [mode, setMode] = useState<PaymentMode | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  /** Counts from 1 here (the Pagination control); the server counts from 0. */
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // The search waits for a pause in typing so each keystroke is not a request.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filter: LedgerFilter = {
    status: status || undefined,
    mode: mode || undefined,
    from: from || undefined,
    to: to || undefined,
    q: q || undefined,
    page: page - 1,
    size: pageSize,
  };
  const ledger = useQuery({
    queryKey: billingKeys.ledger(filter),
    queryFn: ({ signal }) => getLedger(filter, signal),
    placeholderData: keepPreviousData,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["billing"] });
  const changeFilter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments"
        description="Only verified payments reduce an order's balance. Nothing is deleted: edit a mistake before it is verified, void it after."
      />

      <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3">
        <Select
          className="w-full sm:w-52"
          value={status}
          onChange={(e) => changeFilter(() => setStatus(e.target.value as StatusChoice))}
          aria-label="Status"
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS_LABEL) as PaymentStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select
          className="w-full sm:w-40"
          value={mode}
          onChange={(e) => changeFilter(() => setMode(e.target.value as PaymentMode | ""))}
          aria-label="Mode"
        >
          <option value="">Any mode</option>
          {PAYMENT_MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </Select>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-1.5">
          Paid from
          <Input className="w-full sm:w-40" type="date" value={from} onChange={(e) => changeFilter(() => setFrom(e.target.value))} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-1.5">
          to
          <Input className="w-full sm:w-40" type="date" value={to} onChange={(e) => changeFilter(() => setTo(e.target.value))} />
        </label>
        <Input
          className="col-span-2 sm:w-64"
          type="search"
          placeholder="Order, UTR or receipt number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search payments"
        />
      </div>

      {ledger.isPending ? <Skeleton className="h-40" /> : null}
      {ledger.isError ? <Alert tone="error" title="The payments could not be loaded." /> : null}
      {ledger.data && ledger.data.items.length === 0 ? (
        <Card>
          <EmptyState title="Nothing here" description="No payments match these filters." />
        </Card>
      ) : null}
      {ledger.data && ledger.data.items.length > 0 ? (
        <Card>
        <TableWrapper>
          <Table className="stacked">
            <THead>
              <TR>
                <TH>Order</TH>
                <TH>Date</TH>
                <TH>For</TH>
                <TH>Mode</TH>
                <TH>Reference</TH>
                <TH className="text-right">Amount</TH>
                <TH>Status</TH>
                <TH>Recorded by</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {ledger.data.items.map((p) => (
                <TR key={p.id}>
                  <TD data-label="Order">
                    <Link href={p.orderId ? `/orders?id=${p.orderId}` : `/quotations?id=${p.quotationId}`} className="whitespace-nowrap underline">
                      {p.orderNumber ?? p.quotationNumber}
                    </Link>
                  </TD>
                  <TD data-label="Date" className="whitespace-nowrap">{formatDate(p.paidOn)}</TD>
                  <TD data-label="For">{p.purpose === "DEPOSIT" ? "Deposit" : "Rental"}</TD>
                  <TD data-label="Mode">{MODE_LABEL[p.mode]}</TD>
                  <TD data-label="Reference">
                    {p.reference ?? "—"}
                    {p.proofUrl ? (
                      <a href={p.proofUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs underline">
                        proof
                      </a>
                    ) : null}
                  </TD>
                  <TD data-label="Amount" className="tabular text-right">{formatMoney(p.amount)}</TD>
                  <TD data-label="Status">
                    <PaymentStatusCell payment={p} />
                  </TD>
                  <TD data-label="Recorded by">{p.recordedBy}</TD>
                  <TD data-wide>
                    <PaymentRowActions
                      payment={p}
                      canEdit={canEdit}
                      canVerify={canVerify}
                      canVoid={canVoid}
                      onChanged={refresh}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination
            page={page}
            pageSize={pageSize}
            total={ledger.data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            noun="payments"
          />
        </TableWrapper>
        </Card>
      ) : null}
    </div>
  );
}
