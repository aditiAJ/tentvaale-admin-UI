import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";

/**
 * A product's finish (ADR-019): fixed, or paintable with a repaint charge, a palette, the colour its photos show and
 * the colour of each warehouse's units. No demo data: in mock mode both calls are refused.
 */

export interface PaintColour {
  colourId: number;
  name: string;
  hex: string | null;
}

export interface WarehouseColours {
  warehouseId: number;
  name: string;
  active: boolean;
  quantity: number;
  placed: number;
  colours: { colourId: number; quantity: number }[];
}

export interface ProductFinish {
  finishMode: "FIXED" | "PAINTABLE";
  repaintRate: number | null;
  displayColourId: number | null;
  notPaintableReason: string | null;
  availableColours: PaintColour[];
  colours: (PaintColour & { repaintRate: number | null; imageUrl?: string | null; thumbnailUrl?: string | null })[];
  warehouses: WarehouseColours[];
}

export interface ProductFinishRequest {
  finishMode: "FIXED" | "PAINTABLE";
  repaintRate?: number;
  displayColourId?: number;
  colours?: { colourId: number; hex?: string; repaintRate?: number | null; imageUrl?: string; thumbnailUrl?: string }[];
  stock?: { warehouseId: number; colours: { colourId: number; quantity: number }[] }[];
}

const path = (productId: string) => `/admin/master-data/products/${encodeURIComponent(productId)}/finish`;
const needsBackend = <T>() => Promise.reject<T>(new ApiError("Paint colours need the real backend.", 422));

/** The server leaves empty fields out of its answers; the screens expect them as null. */
const filled = (f: ProductFinish): ProductFinish => ({
  ...f,
  repaintRate: f.repaintRate ?? null,
  displayColourId: f.displayColourId ?? null,
  notPaintableReason: f.notPaintableReason ?? null,
});

export const getProductFinish = (productId: string, signal?: AbortSignal): Promise<ProductFinish> =>
  IS_MOCK ? needsBackend() : apiFetch<ProductFinish>(path(productId), { signal }).then(filled);

export const saveProductFinish = (productId: string, body: ProductFinishRequest): Promise<ProductFinish> =>
  IS_MOCK ? needsBackend() : apiFetch<ProductFinish>(path(productId), { method: "PUT", body }).then(filled);

export const finishKey = (productId: string) => ["master-data", "product-finish", productId] as const;
