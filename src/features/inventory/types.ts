/** Mirrors com.tentvaale.inventory.api.MovementDirection. */
export const MOVEMENT_DIRECTIONS = ["OUTWARD", "INWARD"] as const;
export type MovementDirection = (typeof MOVEMENT_DIRECTIONS)[number];

export const DIRECTION_MEANING: Record<MovementDirection, string> = {
  OUTWARD: "Goods dispatched to the customer.",
  INWARD: "Goods returned to the warehouse.",
};

/**
 * Mirrors com.tentvaale.inventory.api.MovedLineView, plus the variant: stock
 * is held per warehouse + product + variant, so a line for a product with
 * variants says which one moved. Null for a product without them.
 */
export interface MovedLineView {
  id: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  /** On a return: how many of `quantity` did not come back, and why. */
  notReturned?: number;
  notReturnedReason?: string | null;
  /** Pieces recorded with `quantity` that an order edit found were never sent; `quantity` no longer has them. */
  neverSent?: number;
  /** The colour that went out or came back, for a paintable item. */
  colourId?: string | null;
  colour?: string | null;
}

/** One line of a return. `quantity` is every piece settled, `notReturned` of them did not come back. */
export interface ReturnLineRequest {
  warehouseId: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  notReturned: number;
  reason?: string;
  colourId?: string | null;
}

/**
 * Mirrors com.tentvaale.inventory.api.StockMovementView.
 *
 * warehouseId is the warehouse the goods left or came back to. Every movement
 * recorded now names one; null survives only for legacy rows. There is also deliberately no sub-event id — a movement is recorded against
 * a whole order, so a multi-event order cannot attribute stock to one event.
 */
export interface StockMovementView {
  id: string;
  companyId: string;
  orderId: string;
  movementNumber: string;
  direction: MovementDirection;
  movedOn: string;
  warehouseId: string | null;
  remarks: string | null;
  lines: MovedLineView[];
}

/**
 * One row of the stock movement list: a movement plus the number of its order, so the list can show
 * "SO-000024" instead of an id. Mirrors com.tentvaale.inventory.api.StockMovementListItem.
 */
export interface StockMovementRow extends StockMovementView {
  orderNumber?: string | null;
  /** The delivery challan whose loading recorded it; null for a movement recorded by hand. */
  challanId?: string | null;
  challanNumber?: string | null;
}

/** What the list can be narrowed by. `q` matches the movement number or the order number. */
export interface StockMovementFilters {
  direction?: MovementDirection;
  orderId?: string;
  q?: string;
  /** How many to load, newest first. The backend caps it at 200. */
  limit: number;
}

/**
 * Availability has no backend at all — no entity, no table, no endpoint, so
 * this shape is this UI's invention. In mock mode, in stock is the warehouse
 * counts, which movements decrease and increase, and on rent is outward minus
 * inward from the same movements.
 */
export interface AvailabilityRow {
  productId: string;
  productName: string;
  sku: string;
  /** On the shelf, summed across warehouses and variants. */
  inStock: number;
  /** Dispatched and not yet returned. */
  onRent: number;
  /** The same counts for each variant. Absent in mock mode. */
  variants?: { variantId: string; variantName: string; inStock: number; onRent: number }[];
}

/**
 * One line of a movement. Mirrors StockMovementAdminController.MovementLineRequest,
 * plus the variant, which is required for a product with variants and must be
 * absent for one without.
 */
export interface RecordMovementLineRequest {
  productId: string;
  variantId?: string | null;
  quantity: number;
  colourId?: string | null;
  /** Asked as a paintable item is dispatched (ADR-019). */
  paint?: import("@/features/orders/challans/paint").PaintAnswerRequest;
}

/**
 * Mirrors StockMovementAdminController.RecordMovementRequest.
 *
 * `movedOn` is optional because the controller substitutes today when it is
 * absent. `warehouseId` is required: stock is taken from, or put back into,
 * that warehouse. There is still no sub-event id, deliberately — a movement
 * belongs to a whole order, so a multi-event order cannot say which event the
 * stock went to.
 *
 * The movement drives the order: an outward one dispatches a CONFIRMED order,
 * and the inward one that brings the last of its goods back makes it RETURNED.
 * Lines must be products on the order, outward never more than was ordered or
 * than the warehouse holds, inward never more than is out from that warehouse.
 */
export interface RecordStockMovementRequest {
  orderId: string;
  direction: MovementDirection;
  movedOn?: string;
  warehouseId: string;
  remarks?: string;
  lines: RecordMovementLineRequest[];
}

// ---- stock on a date (the Inventory column on a quotation) -------------------------------------

/** How a line stands against the stock free on its date. NO_DATE: there is no date to check against. */
export type DateStockStatus = "AVAILABLE" | "PARTIAL" | "UNAVAILABLE" | "NO_DATE";

export interface DateStockLineRequest {
  /** Handed back unchanged on the result, so the caller can match results to lines. */
  key: string;
  productId: string;
  variantId?: string;
  quantity: number;
  rentalDays: number;
  /** yyyy-MM-dd. A line that serves a function starts on that day instead of the event date. */
  functionDate?: string;
}

export interface DateStockRequest {
  /** yyyy-MM-dd. */
  eventDate?: string;
  /** The quotation being looked at, so an order raised from it does not count as blocking it. */
  excludeQuotationId?: string;
  lines: DateStockLineRequest[];
}

/** A live order holding some of the goods, and the days it holds them. */
export interface DateStockBlocker {
  orderNumber: string;
  quantity: number;
  from: string;
  to: string;
}

export interface DateStockResult {
  key: string;
  status: DateStockStatus;
  needed: number;
  /** What is left for this line: after live orders and the lines above it, the smallest over its days. */
  free: number;
  /** Owned stock in active warehouses. */
  total: number;
  /** The most live orders hold on any one of the line's days. */
  blocked: number;
  note?: string | null;
  blockedBy: DateStockBlocker[];
}
