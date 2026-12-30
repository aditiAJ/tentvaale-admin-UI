import { ApiError } from "@/services/api-client";
import { dispatchLine } from "@/features/quotations/dispatchLine";
import type { DispatchDetails } from "@/features/quotations/types";
import { IS_MOCK } from "@/services/data-source";
import {
  mockCreateQuotation,
  mockGetQuotation,
  mockListQuotations,
  mockUpdateQuotation,
} from "@/mock-data/store";
import * as backend from "@/features/quotations/api/backend";
import type {
  CreateQuotationRequest,
  OrderRevisionResult,
  ReviseOrderRequest,
  QuotationPlan,
  QuotationVersionView,
  QuotationView,
  UpdateQuotationRequest,
} from "@/features/quotations/types";

/**
 * Quotations. In api mode every call goes to QuotationAdminController through
 * `./backend`, which maps the wire shape to the screens' shape. Mock mode keeps the seeded
 * browser-local data for the calls it always had; the workflow actions (send, accept, reject,
 * duplicate) exist only on the real backend.
 *
 * Who may do what is the backend's call and the screens mirror it: adding, editing, sending,
 * accepting and closing are each their own access, and only an ACCEPTED
 * quotation converts to an order. Failures arrive as ApiError with the server's own sentence
 * (422 a rule, 403 not allowed, 409 someone changed it at the same time).
 */
const NEEDS_BACKEND = "This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";

/** 404 when the id is unknown or belongs to another company. */
export async function getDispatchDetails(orderId: string, quotationId: string, signal?: AbortSignal): Promise<DispatchDetails> {
  if (IS_MOCK) {
    const { quotationNumber, eventDate, venue, lines } = await mockGetQuotation(quotationId);
    return { quotationNumber, eventDate, venue, lines: lines.map(dispatchLine) };
  }
  return backend.getDispatchDetails(orderId, signal);
}

export function getQuotation(quotationId: string, signal?: AbortSignal): Promise<QuotationView> {
  if (IS_MOCK) return mockGetQuotation(quotationId);
  return backend.getQuotation(quotationId, signal);
}

/** 422 for no lines, an inactive customer or product, or a validity date in the past. */
export function createQuotation(request: CreateQuotationRequest): Promise<QuotationView> {
  if (IS_MOCK) return mockCreateQuotation(request);
  return backend.createQuotation(request);
}

/**
 * Existing lines keep their saved rate unless staff overrides it; new lines use current pricing unless overridden.
 * Editing a SENT quotation sends it back to DRAFT; 422 once it is accepted, rejected, expired or converted.
 */
export function updateQuotation(
  quotationId: string,
  request: UpdateQuotationRequest,
): Promise<QuotationView> {
  if (IS_MOCK) return mockUpdateQuotation(quotationId, request);
  return backend.updateQuotation(quotationId, request);
}

/** Every quotation for the company, newest first. */
export function listQuotations(signal?: AbortSignal): Promise<QuotationView[]> {
  if (IS_MOCK) return mockListQuotations();
  return backend.listQuotations(signal);
}

/** One customer's quotations, newest first. */
export async function listQuotationsByCustomer(customerId: string, signal?: AbortSignal): Promise<QuotationView[]> {
  if (IS_MOCK) return (await mockListQuotations()).filter((quotation) => quotation.customerId === customerId);
  return backend.listQuotationsByCustomer(customerId, signal);
}

/** DRAFT to SENT. */
/**
 * Changes a confirmed order on its quotation's form (ADR-022). Lines kept keep their confirmed rate, new lines are priced
 * today; the customer, date, deposit and GST rate stay. Money paid beyond the new total goes onto a credit note. 422 with a
 * sentence when the order is past confirmed, stock is already on a truck for a line being cut, or a payment is not yet
 * invoiced or verified; 403 without ORDER_REVISE.
 */
export function reviseOrder(orderId: string, request: ReviseOrderRequest): Promise<OrderRevisionResult> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.reviseOrder(orderId, request);
}

export function sendQuotation(quotationId: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.sendQuotation(quotationId);
}

/** SENT to ACCEPTED. 403 unless the caller holds QUOTATION_ACCEPT. */
export function acceptQuotation(quotationId: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.acceptQuotation(quotationId);
}

/**
 * "Close Quotation": DRAFT or SENT to REJECTED (shown as "Closed"; final). The reason is required. 403 unless the
 * caller holds QUOTATION_CLOSE.
 */
export function rejectQuotation(quotationId: string, reason: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.rejectQuotation(quotationId, reason);
}

/** A new DRAFT copying this one's customer, deposit and lines, priced at today's rates. */
export function duplicateQuotation(quotationId: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.duplicateQuotation(quotationId);
}

/** Every version sent to the customer. Real backend only. */
export function listQuotationVersions(quotationId: string, signal?: AbortSignal): Promise<QuotationVersionView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listQuotationVersions(quotationId, signal);
}

/** Under "orders", so whatever refreshes the orders refreshes these too. */
export const dispatchDetailsKey = (orderId: string) => ["orders", "dispatch-details", orderId] as const;

export const quotationKeys = {
  byId: (quotationId: string) => ["quotations", quotationId] as const,
  list: ["quotations", "list"] as const,
  byCustomer: (customerId: string) => ["quotations", "by-customer", customerId] as const,
  plan: (quotationId: string) => ["quotations", quotationId, "plan"] as const,
};

/** Needs QUOTATION_WAIVE_DEPOSIT: the deposit is not collected and the reason is on record. */
export function waiveDeposit(quotationId: string, reason: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.waiveDeposit(quotationId, reason);
}

/** SENT to an order in one step, for the customer. Needs QUOTATION_ACCEPT. */
export function acceptOnBehalf(quotationId: string): Promise<{ id: string; orderNumber: string }> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.acceptOnBehalf(quotationId);
}

export function getQuotationPlan(quotationId: string, signal?: AbortSignal): Promise<QuotationPlan> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.getQuotationPlan(quotationId, signal);
}

/** Staff set or correct the venue after confirmation, until the order is dispatched. 422 when it is too late. */
export function changeQuotationVenue(
  quotationId: string,
  venue: { text: string; latitude?: number | null; longitude?: number | null; placeId?: string | null },
): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.changeQuotationVenue(quotationId, venue);
}

/** Moves the event date (and the order's, until it is dispatched). 422 when it is too late. */
export function changeQuotationEventDate(quotationId: string, eventDate: string): Promise<QuotationView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.changeQuotationEventDate(quotationId, eventDate);
}
