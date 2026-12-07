import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";

/**
 * Stock transfers between warehouses (ADR-018): the calls of StockTransferAdminController and the shapes the screens
 * use. The backend speaks numeric ids for warehouses, products and variants; the screens compare string ids, as
 * everywhere else in the app, so they are turned into strings here.
 *
 * There is no demo data for transfers: in mock mode every call is refused, so nothing ever looks as if it worked.
 */

const BASE = "/admin/inventory";
const NEEDS_BACKEND = "Stock transfers need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";
const needsBackend = <T>() => Promise.reject<T>(new ApiError(NEEDS_BACKEND, 422));

// ---- shapes -----------------------------------------------------------------------------------------

/** Units of one colour of a paintable product (ADR-019). */
export interface StockColour {
  colourId: number;
  name: string;
  quantity: number;
}

/** What a warehouse holds of one product (variant) and what of it can move now. */
export interface TransferableLine {
  productId: string;
  variantId: string | null;
  productName: string;
  sku: string | null;
  variantName: string | null;
  variantSku: string | null;
  owned: number;
  placed: number;
  unplaced: number;
  onRent: number;
  /** Owned minus out on rent: the most that can move in total. */
  movableNow: number;
  /** The most that can come from placed stock (never more than movableNow). */
  movablePlaced: number;
  /** The most that can come from unplaced stock (never more than movableNow). */
  movableUnplaced: number;
  /** A paintable product: a transfer names the colour of every unit it moves. */
  paintable: boolean;
  colours: StockColour[];
}

export interface TransferLineRequest {
  productId: string;
  variantId: string | null;
  fromPlaced: number;
  fromUnplaced: number;
  colours?: { colourId: number; quantity: number }[];
}

export interface TransferRequest {
  /** Made once when the form opens and sent again unchanged on a retry, so a retry never transfers twice. */
  requestId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  notes?: string;
  lines: TransferLineRequest[];
}

/** A source location placed units come (or came) out of. */
export interface TakenFrom {
  locationId: string;
  locationCode: string | null;
  quantityBefore: number;
  quantity: number;
}

/** One line with the stock at both ends before and after. */
export interface TransferLineView {
  productId: string;
  variantId: string | null;
  productName: string;
  sku: string | null;
  variantName: string | null;
  variantSku: string | null;
  fromPlaced: number;
  fromUnplaced: number;
  total: number;
  sourceOwnedBefore: number;
  sourceOwnedAfter: number;
  sourcePlacedBefore: number;
  sourcePlacedAfter: number;
  sourceUnplacedBefore: number;
  sourceUnplacedAfter: number;
  sourceOnRent: number;
  destOwnedBefore: number;
  destOwnedAfter: number;
  destPlacedBefore: number;
  destUnplacedBefore: number;
  destUnplacedAfter: number;
  takenFrom: TakenFrom[];
  colours: StockColour[];
}

export interface TransferProblem {
  /** Index of the line in the request; null when it concerns the whole transfer. */
  line: number | null;
  message: string;
}

/** A live order needing a product being moved, within the next 30 days. Information only. */
export interface TransferDemand {
  productId: string;
  variantId: string | null;
  orderNumber: string;
  from: string;
  to: string;
  quantity: number;
}

export interface TransferPreview {
  ok: boolean;
  problems: TransferProblem[];
  from: { id: string; name: string; active: boolean };
  to: { id: string; name: string; active: boolean };
  lines: TransferLineView[];
  upcomingDemand: TransferDemand[];
}

export interface TransferView {
  id: string;
  transferNumber: string;
  transferredAt: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  notes: string | null;
  transferredBy: string | null;
  units: number;
  lines: TransferLineView[];
}

export interface TransferListItem {
  id: string;
  transferNumber: string;
  transferredAt: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  lineCount: number;
  units: number;
  transferredBy: string | null;
  /** What moved, one name per line ("Chair (Red)"), in line order. Empty from a backend older than this field. */
  products: string[];
}

export type TransferSide = "FROM" | "TO" | "EITHER";

export interface TransferFilters {
  warehouseId?: string;
  side?: TransferSide;
  /** Inclusive days, "2026-12-02". */
  fromDate?: string;
  toDate?: string;
  q?: string;
  limit: number;
}

// ---- wire mapping -------------------------------------------------------------------------------------

type Id = number | string | null | undefined;
const str = (id: Id): string | null => (id == null ? null : String(id));

/* eslint-disable @typescript-eslint/no-explicit-any -- wire objects are mapped field by field below */
const lineFromWire = (l: any): TransferLineView => ({
  ...l,
  productId: String(l.productId),
  variantId: str(l.variantId),
  colours: l.colours ?? [],
  takenFrom: (l.takenFrom ?? []).map((t: any) => ({ ...t, locationId: String(t.locationId) })),
});

const transferFromWire = (t: any): TransferView => ({
  ...t,
  fromWarehouseId: String(t.fromWarehouseId),
  toWarehouseId: String(t.toWarehouseId),
  lines: (t.lines ?? []).map(lineFromWire),
});
/* eslint-enable @typescript-eslint/no-explicit-any */

function requestToWire(request: TransferRequest) {
  return {
    requestId: request.requestId,
    fromWarehouseId: Number(request.fromWarehouseId),
    toWarehouseId: Number(request.toWarehouseId),
    notes: request.notes?.trim() || undefined,
    lines: request.lines.map((line) => ({
      productId: Number(line.productId),
      variantId: line.variantId ? Number(line.variantId) : undefined,
      fromPlaced: line.fromPlaced,
      fromUnplaced: line.fromUnplaced,
      colours: line.colours,
    })),
  };
}

// ---- calls ----------------------------------------------------------------------------------------------

/** Every stock line of a warehouse with what of it can move now. */
export async function listTransferableStock(warehouseId: string, signal?: AbortSignal): Promise<TransferableLine[]> {
  if (IS_MOCK) return needsBackend();
  const rows = await apiFetch<
    (Omit<TransferableLine, "productId" | "variantId"> & { productId: number; variantId: number | null })[]
  >(`${BASE}/warehouses/${encodeURIComponent(warehouseId)}/transferable-stock`, { signal });
  return rows.map((r) => ({ ...r, productId: String(r.productId), variantId: str(r.variantId) }));
}

/** What the transfer would do now, with every problem found. Writes nothing. */
export async function previewTransfer(request: TransferRequest, signal?: AbortSignal): Promise<TransferPreview> {
  if (IS_MOCK) return needsBackend();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mapped field by field
  const p = await apiFetch<any>(`${BASE}/stock-transfers/preview`, {
    method: "POST",
    body: requestToWire(request),
    signal,
  });
  return {
    ok: p.ok,
    problems: p.problems ?? [],
    from: { ...p.from, id: String(p.from.id) },
    to: { ...p.to, id: String(p.to.id) },
    lines: (p.lines ?? []).map(lineFromWire),
    upcomingDemand: (p.upcomingDemand ?? []).map((d: TransferDemand) => ({
      ...d,
      productId: String(d.productId),
      variantId: str(d.variantId),
    })),
  };
}

/**
 * Transfers the stock, all lines or none. 422 names every problem; 409 means someone changed this stock at the same
 * moment, and sending the same request again is safe (the request id makes a repeat return the first transfer).
 */
export async function createTransfer(request: TransferRequest): Promise<TransferView> {
  if (IS_MOCK) return needsBackend();
  return transferFromWire(await apiFetch(`${BASE}/stock-transfers`, { method: "POST", body: requestToWire(request) }));
}

export async function listTransfers(filters: TransferFilters, signal?: AbortSignal): Promise<TransferListItem[]> {
  if (IS_MOCK) return needsBackend();
  const params = new URLSearchParams({ limit: String(filters.limit) });
  if (filters.warehouseId) {
    params.set("warehouseId", filters.warehouseId);
    params.set("side", filters.side ?? "EITHER");
  }
  if (filters.fromDate) params.set("fromDate", filters.fromDate);
  if (filters.toDate) params.set("toDate", filters.toDate);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mapped field by field
  const rows = await apiFetch<any[]>(`${BASE}/stock-transfers?${params}`, { signal });
  return rows.map((r) => ({
    ...r,
    fromWarehouseId: String(r.fromWarehouseId),
    toWarehouseId: String(r.toWarehouseId),
    products: r.products ?? [],
  }));
}

export async function getTransfer(id: string, signal?: AbortSignal): Promise<TransferView> {
  if (IS_MOCK) return needsBackend();
  return transferFromWire(await apiFetch(`${BASE}/stock-transfers/${encodeURIComponent(id)}`, { signal }));
}

export const transferKeys = {
  /** Prefix of every transfer list, so one call refreshes them all. */
  lists: ["inventory", "transfers"] as const,
  list: (filters: TransferFilters) => ["inventory", "transfers", filters] as const,
  detail: (id: string) => ["inventory", "transfer", id] as const,
  transferable: (warehouseId: string) => ["inventory", "transferable", warehouseId] as const,
};

/** "Round Table (Red)"; the plain variant ("Standard") is not named. */
export function lineName(line: { productName: string; variantName: string | null }): string {
  return line.variantName && line.variantName !== "Standard" && line.variantName !== line.productName
    ? `${line.productName} (${line.variantName})`
    : line.productName;
}

export const lineKey = (line: { productId: string; variantId: string | null }) =>
  `${line.productId}:${line.variantId ?? ""}`;
