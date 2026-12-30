"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Boxes, FileText, Plus, X } from "lucide-react";
import { inventoryKeys, listStockMovements } from "@/features/inventory/api";
import {
  DIRECTION_MEANING,
  MOVEMENT_DIRECTIONS,
  type MovementDirection,
  type StockMovementRow,
} from "@/features/inventory/types";
import { ChooseOrderDialog } from "@/features/inventory/components/ChooseOrderDialog";
import { RecordMovementDialog } from "@/features/inventory/components/RecordMovementDialog";
import { listProducts, listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { useCan } from "@/features/auth";
import { PageHeader } from "@/components/page-header";
import { statusLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useProductUnits } from "@/features/master-data/units";
import { ProductPicture } from "@/features/master-data/components/BundleProductLibrary";

const COLUMNS = 6;
/** Goods shown before the rest fold under "more". */
const SHOWN = 2;
const LINK = "font-mono text-xs font-medium text-primary underline-offset-2 hover:underline";
const LIMITS = [50, 100, 200] as const;
const DAY = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

/** A date-only value ("2026-10-02") shown as a day, without a timezone shifting it. */
function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : DAY.format(date);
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

/** The goods past the first few. The button stays below the list, so "Show less" is at its end. */
function MoreGoods({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (count === 0) return null;
  return (
    <>
      {open ? <ul className="divide-y divide-border/60 border-t border-border/60">{children}</ul> : null}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="cursor-pointer py-1 text-xs font-medium text-primary hover:underline"
      >
        {open ? "Show less" : `Show ${count} more`}
      </button>
    </>
  );
}

/**
 * Every dispatch and return across all orders, newest first. `initialOrderId` comes from
 * `?orderId=`, so an order can link to its own movements; the list then shows only that order until
 * it is cleared.
 */
export function StockMovementsPage({ initialOrderId = "" }: { initialOrderId?: string }) {
  const canWrite = useCan("STOCK_MOVE");

  const [orderId, setOrderId] = useState(initialOrderId);
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<"" | MovementDirection>("");
  const [limit, setLimit] = useState<number>(LIMITS[0]);

  // Picking an order to record against: first choose it, then the existing record dialog opens.
  const [choosing, setChoosing] = useState(false);
  const [recordingFor, setRecordingFor] = useState<string | null>(null);

  const settledSearch = useSettled(search);
  const filters = useMemo(
    () => ({
      direction: direction || undefined,
      orderId: orderId || undefined,
      q: settledSearch.trim() || undefined,
      limit,
    }),
    [direction, orderId, settledSearch, limit],
  );

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: inventoryKeys.movementList(filters),
    queryFn: ({ signal }) => listStockMovements(filters, signal),
    // Fresh on every visit: a movement recorded a moment ago on the order screen belongs here.
    staleTime: 0,
    retry: false,
  });

  /**
   * A movement line carries a product id and, for a product with variants, a variant id — the
   * backend does not denormalise names the way quotation and order lines do, so resolving them is
   * the UI's job. An id with no match renders as the id rather than as an error; a retired product
   * falls into that case honestly, since the product list returns active products only.
   */
  const products = useQuery({
    queryKey: masterDataKeys.products,
    queryFn: ({ signal }) => listProducts(signal),
  });
  const productById = useMemo(
    () => new Map((products.data ?? []).map((product) => [product.id, product])),
    [products.data],
  );
  const { unitOf } = useProductUnits();

  const warehouses = useQuery({
    queryKey: masterDataKeys.warehouses,
    queryFn: ({ signal }) => listWarehouses(signal),
    retry: false,
  });
  const warehouseName = (warehouseId: string | null) =>
    warehouseId
      ? (warehouses.data?.find((warehouse) => warehouse.id === warehouseId)?.name ?? warehouseId)
      : "—";

  const goodLine = (line: StockMovementRow["lines"][number], index: number) => {
    const product = productById.get(line.productId);
    // A product's only variant ("Standard") says nothing; name it only when there is a choice.
    const variant =
      line.variantId && (product?.variants.length ?? 2) > 1
        ? (product?.variants.find((v) => v.id === line.variantId)?.name ?? line.variantId)
        : null;
    return (
      <li key={index} className="flex items-center gap-2 py-1">
        <ProductPicture product={product} variantId={line.variantId ?? undefined} className="size-7 shrink-0 rounded" />
        <span className="min-w-0 flex-1 truncate" title={`${product?.name ?? line.productId}${variant ? ` (${variant})` : ""}`}>
          {product?.name ?? line.productId}
          {variant ? <span className="text-muted-foreground"> · {variant}</span> : null}
          {line.notReturned ? (
            <span className="block truncate text-xs text-destructive">
              {line.notReturned} not back · {line.notReturnedReason}
            </span>
          ) : null}
          {line.neverSent ? (
            <span className="block truncate text-xs text-muted-foreground">
              Recorded as {line.quantity + line.neverSent}; {line.neverSent} never sent, corrected on the order
            </span>
          ) : null}
        </span>
        <span className="tabular shrink-0 font-medium">
          × {line.quantity}
          {unitOf(line.productId) ? <span className="font-normal text-muted-foreground"> {unitOf(line.productId)}</span> : null}
        </span>
      </li>
    );
  };

  const goods = (movement: StockMovementRow) => {
    const pieces = movement.lines.reduce((sum, line) => sum + line.quantity, 0);
    const rest = movement.lines.slice(SHOWN);
    return (
      <div className="min-w-64">
        <p className="text-xs text-muted-foreground">
          {movement.lines.length} product{movement.lines.length === 1 ? "" : "s"} · {pieces} piece{pieces === 1 ? "" : "s"}
        </p>
        <ul className="divide-y divide-border/60">{movement.lines.slice(0, SHOWN).map(goodLine)}</ul>
        <MoreGoods count={rest.length}>{rest.map((line, i) => goodLine(line, SHOWN + i))}</MoreGoods>
      </div>
    );
  };

  // The order a link from the order screen narrowed the list to, named by its number once known.
  const narrowedTo = orderId
    ? (data?.find((row) => row.orderId === orderId)?.orderNumber ?? "this order")
    : null;

  const narrowed = orderId !== "" || direction !== "" || settledSearch.trim() !== "";
  const rows = data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock movement"
        actions={
          canWrite ? (
            <Button onClick={() => (orderId ? setRecordingFor(orderId) : setChoosing(true))}>
              <Plus />
              Record movement
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by order or movement number"
          aria-label="Search movements"
          className="w-full sm:w-72"
        />
        <Select
          value={direction}
          onChange={(event) => setDirection(event.target.value as "" | MovementDirection)}
          aria-label="Direction"
          className="w-full sm:w-52"
        >
          <option value="">All directions</option>
          {MOVEMENT_DIRECTIONS.map((value) => (
            <option key={value} value={value}>
              {value === "OUTWARD" ? "Outward (dispatched)" : "Inward (returned)"}
            </option>
          ))}
        </Select>
        <Select
          value={String(limit)}
          onChange={(event) => setLimit(Number(event.target.value))}
          aria-label="How many to load"
          className="w-full sm:w-36"
        >
          {LIMITS.map((value) => (
            <option key={value} value={value}>
              Last {value}
            </option>
          ))}
        </Select>
      </div>

      {narrowedTo ? (
        <div className="flex items-center gap-2 text-sm">
          <Badge variant="outline">Showing {narrowedTo} only</Badge>
          <Button variant="ghost" size="sm" onClick={() => setOrderId("")}>
            <X />
            Show all orders
          </Button>
        </div>
      ) : null}

      {isError ? (
        <Alert
          tone="error"
          title={error instanceof Error ? error.message : "Could not load stock movements"}
        >
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </Alert>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {isPending
          ? "Loading…"
          : `${rows.length} movement${rows.length === 1 ? "" : "s"}${
              rows.length === limit ? ` (the latest ${limit}; raise "How many" to see more)` : ""
            }${isFetching && !isPending ? " · refreshing" : ""}`}
      </p>

      <Card>
        <TableWrapper>
          <Table className="stacked">
            <THead>
              <tr>
                <TH>Date</TH>
                <TH>Movement</TH>
                <TH>Order</TH>
                <TH>Direction</TH>
                <TH>Warehouse</TH>
                <TH>Goods</TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={COLUMNS} /> : null}

              {rows.map((movement) => (
                <TR key={movement.id}>
                  <TD data-label="Date" className="tabular whitespace-nowrap text-muted-foreground">
                    {formatDay(movement.movedOn)}
                  </TD>
                  <TD data-label="Movement" className="whitespace-nowrap">
                    <span className="block font-mono text-xs">{movement.movementNumber}</span>
                    {movement.challanId ? (
                      <Link
                        href={`/orders/challan?id=${movement.orderId}&challan=${movement.challanId}`}
                        className={`${LINK} mt-1 inline-flex items-center gap-1`}
                        title="Open the delivery challan"
                      >
                        <FileText className="size-3.5" />
                        {movement.challanNumber ?? "Challan"}
                      </Link>
                    ) : null}
                  </TD>
                  <TD data-label="Order">
                    <Link
                      href={`/orders?id=${movement.orderId}`}
                      className={LINK}
                      aria-label={`Open order ${movement.orderNumber ?? movement.orderId}`}
                    >
                      {movement.orderNumber ?? movement.orderId}
                    </Link>
                  </TD>
                  <TD data-label="Direction">
                    <Badge
                      variant={movement.direction === "OUTWARD" ? "warning" : "success"}
                      title={DIRECTION_MEANING[movement.direction]}
                    >
                      {movement.direction === "OUTWARD" ? <ArrowUpRight /> : <ArrowDownLeft />}
                      {statusLabel(movement.direction)}
                    </Badge>
                  </TD>
                  <TD data-label="Warehouse">{warehouseName(movement.warehouseId)}</TD>
                  <TD data-wide data-label="Goods" className="max-w-md">
                    {goods(movement)}
                    {/* A challan's own "Loaded on delivery challan …" remark repeats the link beside it. */}
                    {movement.remarks && !movement.challanId ? (
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Remarks: {movement.remarks}
                      </span>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>

        {!isPending && !isError && rows.length === 0 ? (
          <EmptyState
            icon={<Boxes />}
            title={narrowed ? "No movement matches those filters" : "Nothing has moved yet"}
            description={
              narrowed
                ? "Try a different order number, direction or search term."
                : "A dispatch or return appears here as soon as it is recorded against an order."
            }
          />
        ) : null}
      </Card>

      {choosing ? (
        <ChooseOrderDialog
          onClose={() => setChoosing(false)}
          onChoose={(chosen) => {
            setChoosing(false);
            setRecordingFor(chosen);
          }}
        />
      ) : null}

      {recordingFor ? (
        <RecordMovementDialog orderId={recordingFor} onClose={() => setRecordingFor(null)} />
      ) : null}
    </div>
  );
}
