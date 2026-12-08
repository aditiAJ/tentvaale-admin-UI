import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import type { RateType } from "@/features/master-data/storefront";

/**
 * Mini Bundles (ADR-017): sets of existing products, kept apart from bundles. They exist on the real backend only: the
 * demo data has none, and nothing can be saved there.
 */

const BASE = "/admin/master-data/mini-bundles";

export const miniBundleKeys = {
  all: ["master-data", "mini-bundles"] as const,
};

export interface MiniBundleImage {
  url: string;
  thumbnailUrl?: string | null;
  altText?: string | null;
}

export interface MiniBundleSwap {
  productId: string;
  productName: string;
  variantId: string;
  /** Null for the product itself (its plain default). */
  variantName: string | null;
  dailyRate: number;
  /** False when it cannot be offered now; the Mini Bundle stays on sale without it. */
  available: boolean;
}

export interface MiniBundleItem {
  productId: string;
  productName: string;
  productSku: string;
  variantId: string;
  variantName: string | null;
  /** Per set, in what the rate type counts. */
  quantity: number;
  rateType: RateType;
  dailyRate: number;
  productActive: boolean;
  variantActive: boolean;
  swapOptions: MiniBundleSwap[];
}

export interface MiniBundleCombinationItem {
  productId: string;
  productName: string;
  productSku: string;
  variantId: string;
  variantName: string | null;
  quantity: number;
  rateType: RateType;
  dailyRate: number;
  productActive: boolean;
  variantActive: boolean;
}

/** One named choice under a Mini Bundle, with its own products and discount. */
export interface MiniBundleCombination {
  id: string;
  name: string;
  description: string | null;
  discountPercent: number;
  active: boolean;
  /** Picked when the shop page opens. */
  preselected: boolean;
  items: MiniBundleCombinationItem[];
  pricePerSet: number;
  discountedPrice: number;
  /** Why this one cannot be sold now; the others are not affected. */
  unavailableReasons: string[];
}

export interface MiniBundleCombinationRequest {
  id?: string;
  name: string;
  description: string | null;
  discountPercent: number;
  active: boolean;
  preselected: boolean;
  items: { productId: string; variantId?: string; quantity: number }[];
}

export interface MiniBundle {
  id: string;
  name: string;
  sku: string;
  subCategoryId: string;
  subCategoryName: string;
  categoryName: string;
  tagline: string | null;
  description: string | null;
  active: boolean;
  /** Printed on the invoice's line for a set; null when none. */
  hsnCode: string | null;
  highlights: string[];
  occasionIds: string[];
  images: MiniBundleImage[];
  items: MiniBundleItem[];
  /** One set for one day, before and after the discount, as the server works it out. */
  pricePerSet: number;
  discountPercent: number;
  discountedPrice: number;
  /** Why it cannot be sold now, whatever its Active switch says. */
  unavailableReasons: string[];
  combinations: MiniBundleCombination[];
}

export interface MiniBundleRequest {
  name: string;
  subCategoryId: string;
  tagline: string | null;
  description: string | null;
  images: MiniBundleImage[];
  highlights: string[];
  occasionIds: string[];
  items: {
    productId: string;
    variantId?: string;
    quantity: number;
    swapOptions: { productId: string; variantId?: string }[];
  }[];
  discountPercent: number;
  hsnCode: string | null;
  combinations: MiniBundleCombinationRequest[];
}

const RATE_FROM_WIRE: Record<"QTY" | "SQFT" | "RFT", RateType> = { QTY: "Qty", SQFT: "SqFt", RFT: "RFt" };

type Id = number;

interface WireSwap extends Omit<MiniBundleSwap, "productId" | "variantId"> {
  productId: Id;
  variantId: Id;
}

interface WireItem extends Omit<MiniBundleItem, "productId" | "variantId" | "rateType" | "swapOptions"> {
  productId: Id;
  variantId: Id;
  rateType: "QTY" | "SQFT" | "RFT";
  swapOptions: WireSwap[];
}

interface WireCombination extends Omit<MiniBundleCombination, "id" | "items"> {
  id: Id;
  items: (Omit<MiniBundleCombinationItem, "productId" | "variantId" | "rateType"> & {
    productId: Id;
    variantId: Id;
    rateType: "QTY" | "SQFT" | "RFT";
  })[];
}

interface WireMiniBundle extends Omit<MiniBundle, "id" | "subCategoryId" | "occasionIds" | "items" | "combinations"> {
  id: Id;
  subCategoryId: Id;
  occasionIds: Id[];
  items: WireItem[];
  combinations?: WireCombination[];
}

function fromWire(wire: WireMiniBundle): MiniBundle {
  return {
    ...wire,
    id: String(wire.id),
    subCategoryId: String(wire.subCategoryId),
    // The server leaves out what is null.
    tagline: wire.tagline ?? null,
    description: wire.description ?? null,
    hsnCode: wire.hsnCode ?? null,
    occasionIds: wire.occasionIds.map(String),
    combinations: (wire.combinations ?? []).map((combination) => ({
      ...combination,
      id: String(combination.id),
      description: combination.description ?? null,
      items: combination.items.map((item) => ({
        ...item,
        productId: String(item.productId),
        variantId: String(item.variantId),
        variantName: item.variantName ?? null,
        rateType: RATE_FROM_WIRE[item.rateType],
      })),
    })),
    items: wire.items.map((item) => ({
      ...item,
      productId: String(item.productId),
      variantId: String(item.variantId),
      variantName: item.variantName ?? null,
      rateType: RATE_FROM_WIRE[item.rateType],
      swapOptions: item.swapOptions.map((swap) => ({
        ...swap,
        productId: String(swap.productId),
        variantId: String(swap.variantId),
        variantName: swap.variantName ?? null,
      })),
    })),
  };
}

function toBody(request: MiniBundleRequest) {
  const variant = (id: string | undefined) => (id ? Number(id) : undefined);
  return {
    ...request,
    subCategoryId: Number(request.subCategoryId),
    tagline: request.tagline || undefined,
    description: request.description || undefined,
    hsnCode: request.hsnCode || undefined,
    occasionIds: request.occasionIds.map(Number),
    combinations: request.combinations.map((combination) => ({
      ...combination,
      id: combination.id ? Number(combination.id) : undefined,
      description: combination.description || undefined,
      items: combination.items.map((item) => ({
        productId: Number(item.productId),
        variantId: variant(item.variantId),
        quantity: item.quantity,
      })),
    })),
    items: request.items.map((item) => ({
      productId: Number(item.productId),
      variantId: variant(item.variantId),
      quantity: item.quantity,
      swapOptions: item.swapOptions.map((swap) => ({
        productId: Number(swap.productId),
        variantId: variant(swap.variantId),
      })),
    })),
  };
}

function needsBackend(): Promise<never> {
  return Promise.reject(new ApiError("Mini Bundles need the live backend; the demo data cannot save them.", 501));
}

export async function listMiniBundles(signal?: AbortSignal): Promise<MiniBundle[]> {
  if (IS_MOCK) return [];
  return (await apiFetch<WireMiniBundle[]>(BASE, { signal })).map(fromWire);
}

export async function saveMiniBundle(request: MiniBundleRequest, existingId?: string): Promise<MiniBundle> {
  if (IS_MOCK) return needsBackend();
  const saved = await apiFetch<WireMiniBundle>(existingId ? `${BASE}/${existingId}` : BASE, {
    method: existingId ? "PUT" : "POST",
    body: toBody(request),
  });
  return fromWire(saved);
}

export async function setMiniBundleActive(id: string, active: boolean): Promise<MiniBundle> {
  if (IS_MOCK) return needsBackend();
  const changed = await apiFetch<WireMiniBundle>(`${BASE}/${id}/${active ? "activate" : "deactivate"}`, {
    method: "POST",
  });
  return fromWire(changed);
}

export async function deleteMiniBundle(id: string): Promise<void> {
  if (IS_MOCK) return needsBackend();
  await apiFetch<void>(`${BASE}/${id}`, { method: "DELETE" });
}
