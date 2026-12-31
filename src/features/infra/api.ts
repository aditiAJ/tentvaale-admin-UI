import { apiFetch } from "@/services/api-client";
import type { SpecBody } from "./items";
import type {
  AllocationOutcome,
  BarricadeInputs,
  BarricadePreview,
  CalculationLine,
  ListedCalculator,
  ResolvedCalculator,
  CalculationDetail,
  CalculationSummary,
  EventSetupInput,
  InfraItem,
  InfraRule,
  MandapInputs,
  MandapPreview,
  OutsourcingQuotation,
  PanellingInputs,
  PanellingPreview,
  ProductCalculator,
  ProductCalculators,
  StageInputs,
  StagePreview,
  OutsourcingSummary,
  TrussInputs,
  TrussPreview,
} from "./types";

const BASE = "/admin/infra";

export interface InfraItemInput extends SpecBody {
  productId: number;
  variantId?: number;
}

export const listInfraItems = (signal?: AbortSignal) => apiFetch<InfraItem[]>(`${BASE}/items`, { signal });

export const createInfraItem = (input: InfraItemInput) =>
  apiFetch<InfraItem>(`${BASE}/items`, { method: "POST", body: input });

export const updateInfraItem = (id: number, input: InfraItemInput) =>
  apiFetch<InfraItem>(`${BASE}/items/${id}`, { method: "PUT", body: input });

export const deleteInfraItem = (id: number) => apiFetch<void>(`${BASE}/items/${id}`, { method: "DELETE" });

export const listInfraRules = (signal?: AbortSignal) =>
  apiFetch<{ rules: InfraRule[] }>(`${BASE}/settings`, { signal });

export const updateInfraRules = (rules: { key: string; value: string; confirmed: boolean }[]) =>
  apiFetch<{ rules: InfraRule[] }>(`${BASE}/settings`, { method: "PUT", body: { rules } });

export const infraKeys = {
  items: ["infra", "items"] as const,
  rules: ["infra", "rules"] as const,
};

/** The line goes with it because its own product cannot be the fabric too. */
export const previewPlainMandap = (input: { plainMandap: MandapInputs; line: CalculationLine } & EventSetupInput) =>
  apiFetch<MandapPreview>(`${BASE}/plain-mandap/preview`, { method: "POST", body: input });

export const previewStage = (input: { stage: StageInputs } & EventSetupInput) =>
  apiFetch<StagePreview>(`${BASE}/stage/preview`, { method: "POST", body: input });

/** The line goes with it, as above. */
export const previewPanelling = (input: { panelling: PanellingInputs; line: CalculationLine } & EventSetupInput) =>
  apiFetch<PanellingPreview>(`${BASE}/panelling/preview`, { method: "POST", body: input });

export const previewTruss = (input: { truss: TrussInputs } & EventSetupInput) =>
  apiFetch<TrussPreview>(`${BASE}/truss/preview`, { method: "POST", body: input });

/** The barricade is the line's own product, so the line goes with it. */
export const previewBarricade = (input: { barricade: BarricadeInputs; line: CalculationLine } & EventSetupInput) =>
  apiFetch<BarricadePreview>(`${BASE}/barricade/preview`, { method: "POST", body: input });

export const saveCalculation = (
  input: (
    | { calcType: "PLAIN_MANDAP"; plainMandap: MandapInputs }
    | { calcType: "STAGE"; stage: StageInputs }
    | { calcType: "PANELLING"; panelling: PanellingInputs }
    | { calcType: "TRUSS"; truss: TrussInputs }
    | { calcType: "BARRICADE"; barricade: BarricadeInputs }
  ) & { layoutKey: string } & EventSetupInput,
  line?: CalculationLine,
) =>
  apiFetch<CalculationDetail>(`${BASE}/calculations`, { method: "POST", body: line ? { ...input, line } : input });

/** Every calculation, or those of one quotation or one order. */
export const listCalculations = (signal?: AbortSignal, of?: { quotationId?: string; orderId?: string }) =>
  apiFetch<CalculationSummary[]>(
    `${BASE}/calculations${of?.quotationId ? `?quotationId=${of.quotationId}` : of?.orderId ? `?orderId=${of.orderId}` : ""}`,
    { signal },
  );

export const listCalculators = (signal?: AbortSignal) => apiFetch<ListedCalculator[]>(`${BASE}/calculators`, { signal });

/** The calculator input for a product or variant; null when it has no calculator. */
export const resolveCalculator = async (productId: number | string, variantId?: number | string | null, signal?: AbortSignal) =>
  (await apiFetch<ResolvedCalculator | undefined>(
    `${BASE}/calculators/resolve?productId=${productId}${variantId ? `&variantId=${variantId}` : ""}`,
    { signal },
  )) ?? null;

export const getCalculation = (id: number, signal?: AbortSignal) =>
  apiFetch<CalculationDetail>(`${BASE}/calculations/${id}`, { signal });

export const allocateCalculation = (id: number) =>
  apiFetch<AllocationOutcome>(`${BASE}/calculations/${id}/allocate`, { method: "POST" });

export const releaseCalculation = (id: number, reason?: string) =>
  apiFetch<CalculationDetail>(`${BASE}/calculations/${id}/release`, { method: "POST", body: { reason } });

export const calculationKeys = {
  list: ["infra", "calculations"] as const,
  of: (link: { quotationId?: string; orderId?: string }) => ["infra", "calculations", "of", link.quotationId ?? "", link.orderId ?? ""] as const,
  byId: (id: number) => ["infra", "calculations", id] as const,
};

export const createOutsourcing = (calculationId: number, supplierId?: number) =>
  apiFetch<OutsourcingQuotation>(`${BASE}/calculations/${calculationId}/outsourcing-quotations`, {
    method: "POST",
    body: supplierId ? { supplierId } : {},
  });

export const listOutsourcing = (calculationId?: number, signal?: AbortSignal) =>
  apiFetch<OutsourcingSummary[]>(`/admin/outsourcing-quotations${calculationId ? `?calculationId=${calculationId}` : ""}`, { signal });

export const getOutsourcing = (id: number, signal?: AbortSignal) =>
  apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}`, { signal });

/** A draft takes supplier, days, address, notes and requested quantities; a sent one takes notes, offered quantities and rates. */
export const updateOutsourcing = (
  id: number,
  input: {
    supplierId?: number | null;
    neededFrom?: string;
    neededTo?: string;
    deliveryAddress?: string;
    notes?: string;
    items: { id: number; requestedQty?: number; offeredQty?: number | null; supplierRate?: number | null }[];
  },
) => apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}`, { method: "PUT", body: input });

export const sendOutsourcing = (id: number, byEmail: boolean) =>
  apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}/send`, { method: "POST", body: { byEmail } });

export const acceptOutsourcing = (id: number, items: { id: number; acceptedQty: number }[]) =>
  apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}/accept`, { method: "POST", body: { items } });

export const rejectOutsourcing = (id: number, reason?: string) =>
  apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}/reject`, { method: "POST", body: { reason } });

export const cancelOutsourcing = (id: number, reason?: string) =>
  apiFetch<OutsourcingQuotation>(`/admin/outsourcing-quotations/${id}/cancel`, { method: "POST", body: { reason } });

export const outsourcingKeys = {
  list: ["infra", "outsourcing"] as const,
  byCalculation: (calculationId: number) => ["infra", "outsourcing", "calculation", calculationId] as const,
  byId: (id: number) => ["infra", "outsourcing", id] as const,
};

export const deleteCalculation = (id: number) => apiFetch<void>(`${BASE}/calculations/${id}`, { method: "DELETE" });

export const deleteOutsourcing = (id: number) => apiFetch<void>(`/admin/outsourcing-quotations/${id}`, { method: "DELETE" });

export const productCalculatorKeys = {
  of: (productId: string | number) => ["infra", "product-calculators", String(productId)] as const,
};

export const getProductCalculators = (productId: string | number, signal?: AbortSignal) =>
  apiFetch<ProductCalculators>(`${BASE}/products/${productId}/calculators`, { signal });

export const saveProductCalculator = (
  productId: string | number,
  input: { variantId?: number | null; calcType: string; settings: Record<string, unknown> },
) => apiFetch<ProductCalculator>(`${BASE}/products/${productId}/calculators`, { method: "PUT", body: input });

export const deleteProductCalculator = (productId: string | number, variantId?: number | null) =>
  apiFetch<void>(`${BASE}/products/${productId}/calculators${variantId ? `?variantId=${variantId}` : ""}`, { method: "DELETE" });

/**
 * A new calculation for the same quotation line, replacing this one (ADR-024). The body is a save's; the quotation or
 * order and the line are the old calculation's. One that held stock needs INFRA_MANAGE, and the new one is held.
 */
export const recalculateCalculation = (id: number, input: Parameters<typeof saveCalculation>[0]) =>
  apiFetch<CalculationDetail>(`${BASE}/calculations/${id}/recalculate`, { method: "POST", body: input });
