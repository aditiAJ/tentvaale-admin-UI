import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import type { StockColour } from "@/features/inventory/api/transfers";

/** Repaint products' stock by colour (ADR-019). Real backend only: in mock mode every call is refused. */

/** Listed as one more colour: units whose colour nobody has set. */
export const NO_COLOUR = 0;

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

export const listRepaintJobs = (signal?: AbortSignal): Promise<RepaintJob[]> =>
  IS_MOCK ? needsBackend() : apiFetch(`${BASE}/repaint-jobs`, { signal });

export const repaintKeys = {
  stock: ["inventory", "paintable-stock"] as const,
  jobs: ["inventory", "repaint-jobs"] as const,
};
