import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import type { StockColour } from "@/features/inventory/api/transfers";

/** Repainting paintable stock (ADR-019). Real backend only: in mock mode every call is refused. */

export interface PaintableWarehouse {
  warehouseId: number;
  name: string;
  active: boolean;
  owned: number;
  onRent: number;
  colours: StockColour[];
}

export interface PaintableProductStock {
  productId: number;
  name: string;
  sku: string;
  palette: StockColour[];
  warehouses: PaintableWarehouse[];
}

export interface RepaintView {
  id: string;
  productName: string;
  warehouseName: string;
  fromColour: string;
  toColour: string;
  quantity: number;
  cost: number | null;
  doneOn: string;
  notes: string | null;
  doneBy: string | null;
}

export interface RepaintRequest {
  requestId: string;
  productId: number;
  warehouseId: number;
  fromColourId: number;
  toColourId: number;
  quantity: number;
  cost?: number;
  doneOn?: string;
  notes?: string;
  /** The order the units are painted for ahead of dispatch. */
  orderId?: string;
}

export interface RepaintJob {
  orderId: string;
  orderNumber: string;
  eventDate: string | null;
  status: string;
  productId: number;
  productName: string;
  colourId: number;
  colour: string;
  sources: { colourId: number; colour: string; planned: number; done: number }[];
  /** Units still to paint over all sources. */
  left: number;
}

const BASE = "/admin/inventory";
const needsBackend = <T>() => Promise.reject<T>(new ApiError("Repaints need the real backend.", 422));

export const listPaintableStock = (signal?: AbortSignal): Promise<PaintableProductStock[]> =>
  IS_MOCK ? needsBackend() : apiFetch(`${BASE}/paintable-stock`, { signal });

export const listRepaints = (signal?: AbortSignal): Promise<RepaintView[]> =>
  IS_MOCK ? needsBackend() : apiFetch(`${BASE}/repaints?limit=100`, { signal });

export const createRepaint = (body: RepaintRequest): Promise<RepaintView> =>
  IS_MOCK ? needsBackend() : apiFetch(`${BASE}/repaints`, { method: "POST", body });

export const listRepaintJobs = (signal?: AbortSignal): Promise<RepaintJob[]> =>
  IS_MOCK ? needsBackend() : apiFetch(`${BASE}/repaint-jobs`, { signal });

export const repaintKeys = {
  stock: ["inventory", "paintable-stock"] as const,
  history: ["inventory", "repaints"] as const,
  jobs: ["inventory", "repaint-jobs"] as const,
};
