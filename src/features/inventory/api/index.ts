import * as backend from "@/features/inventory/api/backend";
import { IS_MOCK } from "@/services/data-source";
import {
  mockDeriveAvailability,
  mockListStockMovements,
  mockListStockMovementsByOrder,
  mockRecordStockMovement,
} from "@/mock-data/store";
import type {
  AvailabilityRow,
  DateStockRequest,
  DateStockResult,
  RecordStockMovementRequest,
  ReturnLineRequest,
  StockMovementFilters,
  StockMovementRow,
  StockMovementView,
} from "@/features/inventory/types";

/**
 * Movements across every order, newest first, each with its order's number. Optionally narrowed by
 * direction, by one order, or by text (matches the movement number or the order number). Capped at
 * 200. Nothing matching is an empty list, not an error.
 */
export function listStockMovements(
  filters: StockMovementFilters,
  signal?: AbortSignal,
): Promise<StockMovementRow[]> {
  if (IS_MOCK) return mockListStockMovements(filters);
  return backend.listStockMovements(filters, signal);
}

/**
 * Movements read back for one order, newest first. The order screens use this; the Stock movement
 * list uses `listStockMovements`.
 *
 * An order with no movements returns an empty list, not a 404.
 */
export function listStockMovementsByOrder(
  orderId: string,
  signal?: AbortSignal,
): Promise<StockMovementView[]> {
  if (IS_MOCK) return mockListStockMovementsByOrder(orderId);
  return backend.listStockMovementsByOrder(orderId, signal);
}

/**
 * Records a dispatch or a return. Needs STOCK_MOVE, and answers 201 with
 * the movement.
 *
 * 404 when the order, warehouse, product or variant does not exist; 422 when
 * the order's status does not allow the direction, a line is not on the
 * order, or the warehouse cannot supply (outward) or did not send (inward) the
 * quantity. It moves the order to DISPATCHED or RETURNED — see
 * RecordStockMovementRequest — so the caller's copy of the order is stale.
 */
export function recordStockMovement(
  request: RecordStockMovementRequest,
): Promise<StockMovementView> {
  if (IS_MOCK) return mockRecordStockMovement(request);
  return backend.recordStockMovement(request);
}

/** What came back for an order, from every warehouse at once. Mock mode has no not-back split. */
export async function recordReturn(
  orderId: string,
  request: { movedOn?: string; remarks?: string; lines: ReturnLineRequest[] },
): Promise<StockMovementView[]> {
  if (!IS_MOCK) return backend.recordReturn(orderId, request);
  const byWarehouse = new Map<string, ReturnLineRequest[]>();
  for (const line of request.lines) byWarehouse.set(line.warehouseId, [...(byWarehouse.get(line.warehouseId) ?? []), line]);
  const recorded: StockMovementView[] = [];
  for (const [warehouseId, lines] of byWarehouse) {
    recorded.push(
      await mockRecordStockMovement({
        orderId,
        direction: "INWARD",
        movedOn: request.movedOn,
        warehouseId,
        remarks: request.remarks,
        lines: lines.map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: line.quantity })),
      }),
    );
  }
  return recorded;
}

/**
 * Current stock per product: on the shelf now, and out on rent. Counts only: nothing here is
 * date-based or holds stock back for orders that have not been dispatched yet (PRD §9).
 */
export function deriveAvailability(signal?: AbortSignal): Promise<AvailabilityRow[]> {
  if (IS_MOCK) return mockDeriveAvailability();
  return backend.deriveAvailability(signal);
}

/**
 * How much of each product is free on a date. The real backend only: in the demo data there is no order history to
 * hold stock back, so it answers with nothing and the quotation shows no stock column.
 */
export function checkDateAvailability(request: DateStockRequest, signal?: AbortSignal): Promise<DateStockResult[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.checkDateAvailability(request, signal);
}

export const inventoryKeys = {
  /** Prefix of every cached movement list, so one call refreshes them all. */
  movementLists: ["inventory", "movement-list"] as const,
  movementList: (filters: StockMovementFilters) => ["inventory", "movement-list", filters] as const,
  movementsByOrder: (orderId: string) => ["inventory", "movements", orderId] as const,
  availability: ["inventory", "availability"] as const,
};
