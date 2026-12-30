"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, ChevronRight, Plus, X } from "lucide-react";
import {
  listTransfers,
  transferKeys,
  type TransferFilters,
  type TransferSide,
} from "@/features/inventory/api/transfers";
import { listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { useCan } from "@/features/auth";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatCount } from "@/components/ui/stat";

const COLUMNS = 6;
const LIMITS = [50, 100, 200] as const;
const WHEN = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function formatWhen(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : WHEN.format(date);
}

/** Waits for typing to pause, so the list is asked for once rather than per keystroke. */
function useSettled(value: string, delayMs = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/** Every stock transfer between warehouses, newest first. Completed transfers are never edited. */
export function StockTransfersPage() {
  const canTransfer = useCan("STOCK_TRANSFER");
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [side, setSide] = useState<TransferSide>("EITHER");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [limit, setLimit] = useState<number>(LIMITS[0]);

  const settledSearch = useSettled(search);
  const filters: TransferFilters = useMemo(
    () => ({
      warehouseId: warehouseId || undefined,
      side,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      q: settledSearch.trim() || undefined,
      limit,
    }),
    [warehouseId, side, fromDate, toDate, settledSearch, limit],
  );

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: transferKeys.list(filters),
    queryFn: ({ signal }) => listTransfers(filters, signal),
    staleTime: 0,
    retry: false,
  });
  const warehouses = useQuery({
    queryKey: masterDataKeys.warehouses,
    queryFn: ({ signal }) => listWarehouses(signal),
    retry: false,
  });

  const rows = data ?? [];
  const narrowed = warehouseId !== "" || fromDate !== "" || toDate !== "" || settledSearch.trim() !== "";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock transfers"
        description="A transfer is final once confirmed."
        actions={
          canTransfer ? (
            <Link href="/inventory/stock-transfers/new" className={buttonVariants()}>
              <Plus />
              New transfer
            </Link>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Transfer number, product or SKU"
          aria-label="Search transfers"
          className="w-full sm:w-64"
        />
        <Select
          value={warehouseId}
          onChange={(event) => setWarehouseId(event.target.value)}
          aria-label="Warehouse"
          className="w-full sm:w-52"
        >
          <option value="">All warehouses</option>
          {(warehouses.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
        {warehouseId ? (
          <Select
            value={side}
            onChange={(event) => setSide(event.target.value as TransferSide)}
            aria-label="Transfers out of or into the warehouse"
            className="w-full sm:w-40"
          >
            <option value="EITHER">Out or in</option>
            <option value="FROM">Out of it</option>
            <option value="TO">Into it</option>
          </Select>
        ) : null}
        <label className="flex w-full items-center gap-1.5 text-xs text-muted-foreground sm:w-auto">
          Since
          <Input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(event) => setFromDate(event.target.value)}
            aria-label="From day"
            className="w-full sm:w-40"
          />
        </label>
        <label className="flex w-full items-center gap-1.5 text-xs text-muted-foreground sm:w-auto">
          Until
          <Input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
            aria-label="To day"
            className="w-full sm:w-40"
          />
        </label>
        <Select
          value={String(limit)}
          onChange={(event) => setLimit(Number(event.target.value))}
          aria-label="How many to load"
          className="w-full sm:w-32"
        >
          {LIMITS.map((value) => (
            <option key={value} value={value}>
              Last {value}
            </option>
          ))}
        </Select>
        {narrowed ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setWarehouseId("");
              setSide("EITHER");
              setFromDate("");
              setToDate("");
            }}
          >
            <X />
            Clear filters
          </Button>
        ) : null}
      </div>

      {isError ? (
        <Alert tone="error" title={error instanceof Error ? error.message : "Could not load stock transfers"}>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </Alert>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {isPending
          ? "Loading…"
          : `${rows.length} transfer${rows.length === 1 ? "" : "s"}${
              rows.length === limit ? ` (the latest ${limit}; raise "How many" to see more)` : ""
            }${isFetching && !isPending ? " · refreshing" : ""}`}
      </p>

      <Card>
        <TableWrapper>
          <Table className="stacked">
            <THead>
              <tr>
                <TH>Transfer</TH>
                <TH>From → To</TH>
                <TH>What moved</TH>
                <TH className="text-right">Units</TH>
                <TH>By</TH>
                <TH className="w-8">
                  <span className="sr-only">Open</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={COLUMNS} /> : null}
              {rows.map((t) => {
                const href = `/inventory/stock-transfers/view?id=${t.id}`;
                const shown = t.products.slice(0, 2);
                const more = t.products.length - shown.length;
                return (
                  <TR
                    key={t.id}
                    className="cursor-pointer"
                    onClick={(event) => {
                      // The number is a real link (new tab, keyboard); the rest of the row opens it too.
                      if (!(event.target instanceof Element && event.target.closest("a"))) router.push(href);
                    }}
                  >
                    <TD data-wide className="whitespace-nowrap">
                      <Link
                        href={href}
                        className="font-mono text-sm font-medium hover:underline"
                        aria-label={`Open transfer ${t.transferNumber}`}
                      >
                        {t.transferNumber}
                      </Link>
                      <span className="tabular block text-xs text-muted-foreground">{formatWhen(t.transferredAt)}</span>
                    </TD>
                    <TD data-wide className="sm:whitespace-nowrap">
                      {t.fromWarehouseName}
                      <ArrowRight className="mx-1.5 inline size-3.5 text-muted-foreground" aria-label="to" />
                      {t.toWarehouseName}
                    </TD>
                    <TD data-wide data-label="What moved" className="sm:max-w-80">
                      {shown.length ? (
                        <>
                          <span className="block truncate">{shown.join(", ")}</span>
                          {more > 0 ? (
                            <span className="text-xs text-muted-foreground">
                              and {more} more product{more === 1 ? "" : "s"}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {t.lineCount} product{t.lineCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </TD>
                    <TD data-label="Units" className="tabular text-right font-semibold">{formatCount(t.units)}</TD>
                    <TD data-label="By" className="text-muted-foreground">{t.transferredBy ?? "—"}</TD>
                    <TD className="max-sm:hidden!">
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableWrapper>

        {!isPending && !isError && rows.length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight />}
            title={narrowed ? "No transfer matches those filters" : "No stock has been transferred yet"}
            description={
              narrowed
                ? "Try a different warehouse, day or search term."
                : "A transfer appears here as soon as it is confirmed."
            }
          />
        ) : null}
      </Card>
    </div>
  );
}
