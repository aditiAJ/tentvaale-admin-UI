"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, Warehouse, X } from "lucide-react";
import { deriveAvailability, inventoryKeys } from "@/features/inventory/api";
import { listTransferableStock, transferKeys } from "@/features/inventory/api/transfers";
import { AvailabilityPanel } from "@/features/inventory/components/AvailabilityPanel";
import { periodLabel, stockItemKey, useStockOnDate, type StockPeriod } from "@/features/inventory/useStockOnDate";
import type { AvailabilityRow, DateStockResult } from "@/features/inventory/types";
import { listProducts, listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { MediaThumb } from "@/features/master-data";
import { useCan } from "@/features/auth";
import { IS_MOCK } from "@/services/data-source";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

const MAX_DAYS = 365;

/** Today in the user's own time zone, as yyyy-MM-dd. */
function today(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function OnRent({ value }: { value: number }) {
  return value > 0 ? (
    <Badge variant="warning">{formatCount(value)} out</Badge>
  ) : (
    <span className="tabular text-muted-foreground">0</span>
  );
}

function Free({ result }: { result: DateStockResult }) {
  if (result.note) return <span className="text-xs text-muted-foreground">{result.note}</span>;
  return <Badge variant={result.free > 0 ? "success" : "destructive"}>{formatCount(result.free)} free</Badge>;
}

/**
 * What is on the shelf and out on rent today, for all warehouses or one, and what is free on a chosen date. The date
 * figures come from the check a quotation uses, which sits under the quotation permission and always covers every active
 * warehouse together. It is asked only for the rows on screen.
 */
export function AvailabilityPage() {
  const canCheckDate = useCan("QUOTATION_VIEW") && !IS_MOCK;
  const params = useSearchParams();

  // Kept in the address, so coming back from an order finds the list as it was left.
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [categoryId, setCategoryId] = useState(params.get("category") ?? "");
  const [warehouseId, setWarehouseId] = useState(params.get("warehouse") ?? "");
  const [date, setDate] = useState(params.get("date") ?? "");
  const [days, setDays] = useState(params.get("days") ?? "1");
  const [page, setPage] = useState(Math.max(1, Math.floor(Number(params.get("page"))) || 1));
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES.find((size) => size === Number(params.get("size"))) ?? PAGE_SIZES[1]);
  useEffect(() => {
    // After a pause, not on every letter: browsers limit how often the address may change.
    const timer = setTimeout(() => {
      const next = new URLSearchParams(window.location.search);
      const put = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
      put("q", search.trim());
      put("category", categoryId);
      put("warehouse", warehouseId);
      put("date", date);
      put("days", date && days !== "1" ? days : "");
      put("page", page > 1 ? String(page) : "");
      put("size", pageSize === PAGE_SIZES[1] ? "" : String(pageSize));
      const query = next.toString();
      const target = window.location.pathname + (query ? `?${query}` : "");
      if (target !== window.location.pathname + window.location.search) window.history.replaceState(null, "", target);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, categoryId, warehouseId, date, days, page, pageSize]);

  // The open product is in the address too, so the browser's (or phone's) Back closes the panel.
  const openId = params.get("product") ?? "";
  const open = (productId: string) => {
    const next = new URLSearchParams(window.location.search);
    next.set("product", productId);
    window.history.pushState(null, "", `${window.location.pathname}?${next}`);
  };
  const close = useCallback(() => {
    const next = new URLSearchParams(window.location.search);
    next.delete("product");
    const query = next.toString();
    window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : ""));
  }, []);

  const stock = useQuery({
    queryKey: inventoryKeys.availability,
    queryFn: ({ signal }) => deriveAvailability(signal),
    retry: false,
  });
  // Pictures and categories: the same cached list the other screens read.
  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const warehouses = useQuery({
    queryKey: masterDataKeys.warehouses,
    queryFn: ({ signal }) => listWarehouses(signal),
    enabled: !IS_MOCK,
  });
  const inWarehouse = useQuery({
    queryKey: transferKeys.transferable(warehouseId),
    queryFn: ({ signal }) => listTransferableStock(warehouseId, signal),
    enabled: !IS_MOCK && warehouseId !== "",
    retry: false,
  });

  const productById = useMemo(() => new Map((products.data ?? []).map((product) => [product.id, product])), [products.data]);
  const categories = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of stock.data ?? []) {
      const product = productById.get(row.productId);
      if (product?.categoryId) names.set(product.categoryId, product.categoryName ?? product.categoryId);
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [stock.data, productById]);

  // One warehouse: its own counts, for the products it holds. All: the company's counts.
  const rows = useMemo<AvailabilityRow[]>(() => {
    if (!stock.data) return [];
    if (!warehouseId) return stock.data;
    const held = new Map<string, { inStock: number; onRent: number }>();
    for (const line of inWarehouse.data ?? []) {
      const sum = held.get(line.productId) ?? { inStock: 0, onRent: 0 };
      held.set(line.productId, { inStock: sum.inStock + line.movableNow, onRent: sum.onRent + line.onRent });
    }
    return stock.data
      .flatMap((row) => {
        const own = held.get(row.productId);
        return own && (own.inStock > 0 || own.onRent > 0) ? [{ ...row, ...own }] : [];
      })
      .sort((a, b) => b.onRent - a.onRent || a.productName.localeCompare(b.productName));
  }, [stock.data, warehouseId, inWarehouse.data]);

  const term = useDeferredValue(search).trim().toLowerCase();
  const visible = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!categoryId || productById.get(row.productId)?.categoryId === categoryId) &&
          (!term || `${row.productName} ${row.sku}`.toLowerCase().includes(term)),
      ),
    [rows, categoryId, productById, term],
  );
  const shown = paginate(visible, page, pageSize);

  const [earliest] = useState(today);
  const dayCount = Number(days);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= earliest;
  const daysOk = Number.isInteger(dayCount) && dayCount >= 1 && dayCount <= MAX_DAYS;
  const period: StockPeriod | null = canCheckDate && dateOk && daysOk ? { date, days: dayCount } : null;
  const onDate = useStockOnDate(
    period,
    shown.map((row) => ({ productId: row.productId })),
  );

  // A category from the address means nothing until the products are here to say who is in it.
  const failure = [stock, ...(warehouseId ? [inWarehouse] : []), ...(categoryId ? [products] : [])].find((query) => query.isError);
  const isPending =
    !failure && (stock.isPending || (warehouseId !== "" && inWarehouse.isPending) || (categoryId !== "" && products.isPending));
  const filtered = Boolean(search.trim() || categoryId || warehouseId);
  const columns = period ? 7 : 4;
  const opened = openId ? stock.data?.find((row) => row.productId === openId) : undefined;

  const figure = (row: AvailabilityRow, pick: (result: DateStockResult) => React.ReactNode) => {
    const result = onDate.results.get(stockItemKey(row));
    return result ? pick(result) : <span className="text-muted-foreground">{onDate.failed ? "—" : "…"}</span>;
  };

  const clearFilters = (
    <Button
      variant="outline"
      onClick={() => {
        setSearch("");
        setCategoryId("");
        setWarehouseId("");
        setPage(1);
      }}
    >
      Clear filters
    </Button>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Availability"
        description={
          canCheckDate
            ? "What is on the shelf and out on rent today, and what is free on a date you choose."
            : "What is on the shelf across warehouses, and what is out on rent."
        }
      />

      <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
        <div className="relative sm:col-span-2 lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search product or SKU"
            aria-label="Search products"
            className="pl-8"
          />
        </div>
        <div className="lg:w-52">
          <Select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setPage(1);
            }}
            aria-label="Category"
          >
            <option value="">All categories</option>
            {categories.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        {IS_MOCK ? null : (
          <div className="lg:w-52">
            <Select
              value={warehouseId}
              onChange={(event) => {
                setWarehouseId(event.target.value);
                setPage(1);
              }}
              aria-label="Warehouse"
            >
              <option value="">All warehouses</option>
              {(warehouses.data ?? []).map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {canCheckDate ? (
        <Card className="space-y-2 p-3 sm:p-4">
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            <label className="min-w-40 flex-1 space-y-1 text-xs text-muted-foreground sm:max-w-48">
              Check stock for a date
              <Input
                type="date"
                value={date}
                min={earliest}
                onChange={(event) => setDate(event.target.value)}
                aria-invalid={date !== "" && !dateOk}
              />
            </label>
            <label className="w-20 space-y-1 text-xs text-muted-foreground">
              Days
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_DAYS}
                value={days}
                onChange={(event) => setDays(event.target.value)}
                aria-invalid={!daysOk}
              />
            </label>
            {date ? (
              <Button
                variant="outline"
                onClick={() => {
                  setDate("");
                  setDays("1");
                }}
              >
                <X />
                Clear date
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {date && !dateOk
              ? "Choose today or a later date."
              : date && !daysOk
                ? `Enter the number of days, 1 to ${MAX_DAYS}.`
                : period
                  ? `Owned, booked and free are for ${periodLabel(period)}${warehouseId ? ", across all warehouses together, not only the one chosen" : ""}. Click a product to see which orders hold it.`
                  : "See how many of each product are owned, booked and free on that day, and which orders hold them."}
          </p>
        </Card>
      ) : null}

      {onDate.failed ? (
        <Alert tone="error" title="The stock for this date could not be checked. Today's figures are still right.">
          <Button variant="outline" size="sm" onClick={() => onDate.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : null}

      <Card>
        {/* Phones and tablets get a list of cards: the date figures would push a table off the edge. */}
        <ul className="divide-y divide-border lg:hidden">
          {isPending ? (
            <li className="space-y-2 px-4 py-3.5" aria-label="Loading">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </li>
          ) : null}
          {!isPending && !failure
            ? shown.map((row) => (
                <li key={row.productId}>
                  <button
                    type="button"
                    onClick={() => open(row.productId)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted/60"
                  >
                    <MediaThumb media={productById.get(row.productId)?.media} />
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block text-sm font-medium wrap-break-word">{row.productName}</span>
                      <span className="block font-mono text-xs break-all text-muted-foreground">{row.sku}</span>
                      <span className="tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          In stock <b className="font-semibold text-foreground">{formatCount(row.inStock)}</b>
                        </span>
                        <span>
                          On rent <b className="font-semibold text-foreground">{formatCount(row.onRent)}</b>
                        </span>
                      </span>
                      {period ? (
                        <span className="tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {figure(row, (result) => (
                            <>
                              <Free result={result} />
                              {result.note ? null : (
                                <span>
                                  {formatCount(result.blocked)} booked of {formatCount(result.total)}
                                </span>
                              )}
                            </>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))
            : null}
        </ul>

        <TableWrapper className="hidden lg:block">
          <Table>
            <THead>
              <tr>
                <TH>SKU</TH>
                <TH>Product</TH>
                <TH className="text-right">In stock</TH>
                <TH className="text-right">On rent</TH>
                {period ? (
                  <>
                    <TH className="border-l border-border text-right">Owned</TH>
                    <TH className="text-right">Booked</TH>
                    <TH className="text-right">Free</TH>
                  </>
                ) : null}
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={columns} /> : null}
              {!isPending && !failure
                ? shown.map((row) => (
                    <TR key={row.productId} className="cursor-pointer" onClick={() => open(row.productId)}>
                      <TD className="font-mono text-xs">{row.sku}</TD>
                      <TD>
                        <div className="flex items-center gap-2.5">
                          <MediaThumb media={productById.get(row.productId)?.media} />
                          {/* The keyboard's way in; the click is left to the row, so it is not counted twice. */}
                          <button
                            type="button"
                            className="rounded-sm text-left font-medium outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                          >
                            {row.productName}
                          </button>
                        </div>
                      </TD>
                      <TD className="tabular text-right">{formatCount(row.inStock)}</TD>
                      <TD className="text-right">
                        <OnRent value={row.onRent} />
                      </TD>
                      {period ? (
                        <>
                          <TD className="tabular border-l border-border text-right">
                            {figure(row, (result) => (result.note ? "—" : formatCount(result.total)))}
                          </TD>
                          <TD className="tabular text-right">
                            {figure(row, (result) => (result.note ? "—" : formatCount(result.blocked)))}
                          </TD>
                          <TD className="text-right">{figure(row, (result) => <Free result={result} />)}</TD>
                        </>
                      ) : null}
                    </TR>
                  ))
                : null}
            </TBody>
          </Table>
        </TableWrapper>

        {failure ? (
          <EmptyState
            icon={<Warehouse />}
            title="Availability cannot be calculated"
            description={failure.error instanceof Error ? failure.error.message : undefined}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={() => failure.refetch()}>
                  Try again
                </Button>
                {/* A warehouse named in an old link may be gone; without this there would be no way past it. */}
                {warehouseId || categoryId ? clearFilters : null}
              </div>
            }
          />
        ) : null}

        {!isPending && !failure && visible.length === 0 ? (
          <EmptyState
            icon={<Warehouse />}
            title={filtered ? "No products match" : "No products yet"}
            action={
              filtered ? clearFilters : null
            }
          />
        ) : null}

        {!isPending && !failure ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={visible.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            noun="products"
          />
        ) : null}
      </Card>

      {opened ? (
        <AvailabilityPanel
          key={opened.productId}
          row={opened}
          category={productById.get(opened.productId)?.categoryName}
          period={period}
          canCheckDate={canCheckDate}
          onClose={close}
        />
      ) : null}
    </div>
  );
}
