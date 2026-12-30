import { apiFetch } from "@/services/api-client";
import type {
  AvailabilityRow,
  DateStockRequest,
  DateStockResult,
  MovedLineView,
  RecordStockMovementRequest,
  StockMovementFilters,
  ReturnLineRequest,
  StockMovementRow,
  StockMovementView,
} from "@/features/inventory/types";

/**
 * Real-backend side of inventory: the wire shapes of StockMovementAdminController and the mapping to
 * the shapes the screens were built on.
 *
 * The backend speaks numeric ids for products, variants, warehouses and companies; the screens
 * compare string ids (an order line's productId against a movement line's), so every id is turned
 * into a string here. Without that, nothing on an order screen matches its movements and an order
 * that has been fully dispatched still reads "0 / 12 dispatched".
 */

const BASE = "/admin/inventory";

interface WireMovedLine {
  id: string;
  productId: number;
  variantId?: number | null;
  quantity: number;
  notReturned?: number;
  notReturnedReason?: string | null;
  neverSent?: number;
  colourId?: number | null;
  colour?: string | null;
}

interface WireMovement {
  id: string;
  companyId: number;
  orderId: string;
  movementNumber: string;
  direction: StockMovementView["direction"];
  movedOn: string;
  warehouseId?: number | null;
  remarks?: string | null;
  lines: WireMovedLine[];
}

interface WireMovementRow extends WireMovement {
  orderNumber?: string | null;
  challanId?: string | null;
  challanNumber?: string | null;
}

interface WireAvailability {
  productId: number;
  sku: string;
  productName: string;
  inStock: number;
  onRent: number;
  variants: { variantId: number; variantName: string; inStock: number; onRent: number }[];
}

function lineFromWire(line: WireMovedLine): MovedLineView {
  return {
    id: line.id,
    productId: String(line.productId),
    variantId: line.variantId == null ? null : String(line.variantId),
    quantity: line.quantity,
    notReturned: line.notReturned ?? 0,
    notReturnedReason: line.notReturnedReason ?? null,
    neverSent: line.neverSent ?? 0,
    colourId: line.colourId == null ? null : String(line.colourId),
    colour: line.colour ?? null,
  };
}

function movementFromWire(movement: WireMovement): StockMovementView {
  return {
    id: movement.id,
    companyId: String(movement.companyId),
    orderId: movement.orderId,
    movementNumber: movement.movementNumber,
    direction: movement.direction,
    movedOn: movement.movedOn,
    warehouseId: movement.warehouseId == null ? null : String(movement.warehouseId),
    remarks: movement.remarks ?? null,
    lines: movement.lines.map(lineFromWire),
  };
}

/**
 * Movements across every order, newest first, narrowed by direction, order, or text (movement or
 * order number). Nothing matching is an empty list, not an error.
 */
export async function listStockMovements(
  filters: StockMovementFilters,
  signal?: AbortSignal,
): Promise<StockMovementRow[]> {
  const params = new URLSearchParams({ limit: String(filters.limit) });
  if (filters.direction) params.set("direction", filters.direction);
  if (filters.orderId) params.set("orderId", filters.orderId);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  const rows = await apiFetch<WireMovementRow[]>(`${BASE}/stock-movements?${params}`, { signal });
  return rows.map((row) => ({
    ...movementFromWire(row),
    orderNumber: row.orderNumber ?? null,
    challanId: row.challanId ?? null,
    challanNumber: row.challanNumber ?? null,
  }));
}

/** Newest first. An order with no movements returns an empty list, not a 404. */
export async function listStockMovementsByOrder(
  orderId: string,
  signal?: AbortSignal,
): Promise<StockMovementView[]> {
  const rows = await apiFetch<WireMovement[]>(
    `${BASE}/stock-movements/by-order/${encodeURIComponent(orderId)}`,
    { signal },
  );
  return rows.map(movementFromWire);
}

/** What came back, from every warehouse at once: one return movement per warehouse. */
export async function recordReturn(
  orderId: string,
  request: { movedOn?: string; remarks?: string; lines: ReturnLineRequest[] },
): Promise<StockMovementView[]> {
  const created = await apiFetch<WireMovement[]>(`${BASE}/orders/${encodeURIComponent(orderId)}/returns`, {
    method: "POST",
    body: {
      movedOn: request.movedOn || undefined,
      remarks: request.remarks || undefined,
      lines: request.lines.map((line) => ({
        warehouseId: Number(line.warehouseId),
        productId: Number(line.productId),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        notReturned: line.notReturned,
        reason: line.reason || undefined,
        colourId: line.colourId ? Number(line.colourId) : undefined,
      })),
    },
  });
  return created.map(movementFromWire);
}

export async function recordStockMovement(
  request: RecordStockMovementRequest,
): Promise<StockMovementView> {
  const created = await apiFetch<WireMovement>(`${BASE}/stock-movements`, {
    method: "POST",
    body: {
      orderId: request.orderId,
      direction: request.direction,
      movedOn: request.movedOn || undefined,
      warehouseId: Number(request.warehouseId),
      remarks: request.remarks || undefined,
      lines: request.lines.map((line) => ({
        productId: Number(line.productId),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        colourId: line.colourId ? Number(line.colourId) : undefined,
        paint: line.paint,
      })),
    },
  });
  return movementFromWire(created);
}

/**
 * How much of each product is free on a date, for the Inventory column on a quotation: owned stock in active
 * warehouses less what live orders already hold on each day the goods are needed. Read only.
 */
export async function checkDateAvailability(
  request: DateStockRequest,
  signal?: AbortSignal,
): Promise<DateStockResult[]> {
  return apiFetch<DateStockResult[]>(`${BASE}/date-availability`, {
    method: "POST",
    signal,
    body: {
      eventDate: request.eventDate || undefined,
      excludeQuotationId: request.excludeQuotationId || undefined,
      lines: request.lines.map((line) => ({
        key: line.key,
        productId: Number(line.productId),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        rentalDays: line.rentalDays,
        functionDate: line.functionDate || undefined,
      })),
    },
  });
}

/** Current counts per product: on the shelf now, and out on rent. Not date-based (PRD §9). */
export async function deriveAvailability(signal?: AbortSignal): Promise<AvailabilityRow[]> {
  const rows = await apiFetch<WireAvailability[]>(`${BASE}/availability`, { signal });
  return rows.map((row) => ({
    productId: String(row.productId),
    productName: row.productName,
    sku: row.sku,
    inStock: row.inStock,
    onRent: row.onRent,
    variants: (row.variants ?? []).map((variant) => ({ ...variant, variantId: String(variant.variantId) })),
  }));
}
