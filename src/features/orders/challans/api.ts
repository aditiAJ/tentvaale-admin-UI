import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";

/**
 * Delivery challans: an order's goods split into truck and porter loads (ChallanAdminController). Ids of warehouses,
 * products and variants stay numbers here, as the backend sends them; challan, line and order ids are UUID strings.
 */

export type ChallanStatus = "OPEN" | "LOADED" | "CANCELLED";
export type TransportMode = "OWN_TRUCK" | "PORTER";
export type NotLoadedReason = "DAMAGED" | "NOT_FOUND" | "NO_SPACE" | "OTHER";

export const NOT_LOADED_LABEL: Record<NotLoadedReason, string> = {
  DAMAGED: "Damaged",
  NOT_FOUND: "Not found",
  NO_SPACE: "No space in truck",
  OTHER: "Other",
};

export interface ChallanItem {
  productId: number;
  variantId: number | null;
  /** A paintable item's colour (the name already says it); absent for every other. */
  colourId?: number | null;
  name: string;
  ordered: number;
  dispatched: number;
  onChallans: number;
  /** Pieces set aside as not deliverable; not counted in `left`. */
  notDeliverable: number;
  left: number;
}

export interface ChallanOneTimeItem {
  orderLineId: string;
  name: string;
  ordered: number;
  onChallans: number;
  notDeliverable: number;
  left: number;
}

/** Pieces set aside as not deliverable, with the remark why. */
export interface NotDeliverableMark {
  id: string;
  colourId?: number | null;
  productId: number | null;
  variantId: number | null;
  orderLineId: string | null;
  itemName: string;
  quantity: number;
  remark: string;
  createdBy: string | null;
  createdAt: string;
}

/** What one warehouse can still give this order of one product: `free` = available less this order's open challans. */
export interface ChallanStockRow {
  /** Units of one product are shared by its colour rows: `free` is for all of them together. */
  colourId?: number | null;
  warehouseId: number;
  warehouseName: string;
  productId: number;
  variantId: number | null;
  name: string;
  available: number;
  onChallans: number;
  free: number;
}

export interface ChallanLine {
  id: string;
  colourId?: number | null;
  colour?: string | null;
  /** Set once loaded: how many needed no painting. */
  alreadyInColour?: number | null;
  warehouseId: number | null;
  warehouseName: string | null;
  productId: number | null;
  variantId: number | null;
  orderLineId: string | null;
  itemName: string;
  quantity: number;
  loadedQuantity: number | null;
  notLoadedReason: NotLoadedReason | null;
  notLoadedNote: string | null;
}

export interface Challan {
  id: string;
  challanNumber: string;
  status: ChallanStatus;
  transportMode: TransportMode;
  truckId: number | null;
  vehicleNumber: string | null;
  vehicleType: string | null;
  /** One of the company's drivers, for our own truck; the name and phone are the challan's own copy. */
  driverId: number | null;
  driverName: string | null;
  driverPhone: string | null;
  porterCompany: string | null;
  bookingReference: string | null;
  fare: number | null;
  dropAddress: string | null;
  /** yyyy-MM-dd */
  dispatchOn: string | null;
  /** HH:MM */
  dispatchTime: string | null;
  notes: string | null;
  loadedAt: string | null;
  loadedBy: string | null;
  sentWithoutPayment: boolean;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string | null;
  lines: ChallanLine[];
}

export interface ChallanBoard {
  orderId: string;
  orderNumber: string;
  status: string;
  /** Why the first dispatch would be held back (no payment yet); null when nothing holds it. */
  paymentBlocker: string | null;
  items: ChallanItem[];
  oneTimeItems: ChallanOneTimeItem[];
  stock: ChallanStockRow[];
  challans: Challan[];
  notDeliverable: NotDeliverableMark[];
}

export interface ChallanRequest {
  transportMode: TransportMode;
  truckId?: number | null;
  vehicleNumber?: string;
  vehicleType?: string;
  /** Our own truck only: the server copies this driver's name and phone, and ignores the typed ones. */
  driverId?: number | null;
  driverName?: string;
  driverPhone?: string;
  porterCompany?: string;
  bookingReference?: string;
  fare?: number | null;
  dropAddress?: string;
  dispatchOn?: string | null;
  dispatchTime?: string;
  notes?: string;
  lines: { warehouseId?: number; productId?: number; variantId?: number | null; colourId?: number | null; orderLineId?: string; quantity: number }[];
}

export interface AcceptRequest {
  lines: { lineId: string; loadedQuantity: number; reason?: NotLoadedReason | null; note?: string; paint?: import("./paint").PaintAnswerRequest }[];
  dispatchWithoutPayment: boolean;
}

const BASE = "/admin/inventory";

/** Under the order's own key, so anything that refreshes the order refreshes its challans too. */
export const challanKeys = { board: (orderId: string) => ["orders", orderId, "challans"] as const };

export function getChallanBoard(orderId: string, signal?: AbortSignal): Promise<ChallanBoard> {
  return apiFetch<ChallanBoard>(`${BASE}/orders/${orderId}/challans`, { signal });
}

export function createChallan(orderId: string, request: ChallanRequest): Promise<Challan> {
  return apiFetch<Challan>(`${BASE}/orders/${orderId}/challans`, { method: "POST", body: request });
}

export function updateChallan(challanId: string, request: ChallanRequest): Promise<Challan> {
  return apiFetch<Challan>(`${BASE}/challans/${challanId}`, { method: "PUT", body: request });
}

export function cancelChallan(challanId: string, reason: string): Promise<Challan> {
  return apiFetch<Challan>(`${BASE}/challans/${challanId}/cancel`, { method: "POST", body: { reason } });
}

export function acceptChallan(challanId: string, request: AcceptRequest): Promise<Challan> {
  return apiFetch<Challan>(`${BASE}/challans/${challanId}/accept`, { method: "POST", body: request });
}

/** A product as the board lists it (`productId`, `variantId`), or a one-time item (`orderLineId`). */
export function markNotDeliverable(
  orderId: string,
  request: { productId?: number; variantId?: number | null; colourId?: number | null; orderLineId?: string; quantity: number; remark: string },
): Promise<NotDeliverableMark> {
  return apiFetch<NotDeliverableMark>(`${BASE}/orders/${orderId}/not-deliverable`, { method: "POST", body: request });
}

export function removeNotDeliverable(markId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/not-deliverable/${markId}`, { method: "DELETE" });
}

/** The order's challans. Not in the demo data, which has no warehouses to load from. */
export function useChallanBoard(orderId: string, enabled = true) {
  return useQuery({
    queryKey: challanKeys.board(orderId),
    queryFn: ({ signal }) => getChallanBoard(orderId, signal),
    enabled: enabled && !IS_MOCK && orderId !== "",
    retry: false,
  });
}

/** The challans still in play: open or loaded. */
export const liveChallans = (board: ChallanBoard | undefined) =>
  (board?.challans ?? []).filter((challan) => challan.status !== "CANCELLED");

/** Whether a warehouse stock row is for this item of the order (a product-level item takes any variant). */
export const rowIsFor = (row: ChallanStockRow, item: ChallanItem) =>
  row.productId === item.productId && (item.variantId == null || row.variantId === item.variantId) && (row.colourId ?? null) === (item.colourId ?? null);

/** Whether two rows draw on the same units on the shelf (colour rows of one product do). */
export const sameStock = (a: ChallanStockRow, b: ChallanStockRow) =>
  a.warehouseId === b.warehouseId && a.productId === b.productId && (a.variantId ?? null) === (b.variantId ?? null);

/** "GJ06 AB 1234 · Tempo" or the porter: what the vehicle is, in one line. */
export function vehicleLine(challan: Challan, typeLabel: (code: string | null) => string | null): string {
  const parts = [
    challan.transportMode === "PORTER" ? (challan.porterCompany ?? "Porter") : null,
    challan.vehicleNumber,
    typeLabel(challan.vehicleType),
  ].filter(Boolean);
  return parts.join(" · ") || (challan.transportMode === "PORTER" ? "Porter" : "Truck");
}
