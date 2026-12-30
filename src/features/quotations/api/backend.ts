import { apiFetch } from "@/services/api-client";
import { dispatchLine } from "@/features/quotations/dispatchLine";
import type { DispatchDetails } from "@/features/quotations/types";
import type { Money } from "@/lib/money";
import type { RateType } from "@/features/master-data/storefront";
import type { LinePaint } from "@/features/quotations/paint";
import type {
  QuotationVersionView,
  CreateQuotationRequest,
  FunctionFields,
  MiniBundleSetRequest,
  QuotationLineView,
  QuotationStatus,
  QuotationPlan,
  QuotationView,
  OrderRevisionResult,
  ReviseOrderRequest,
  UpdateQuotationRequest,
} from "@/features/quotations/types";

/**
 * Real-backend side of quotations: the wire shape of QuotationAdminController, and the mapping to
 * the shape the screens use.
 *
 * Differences handled here: the backend names the deposit `securityDeposit` (the screens say
 * `totalSecurityDeposit`), master-data ids (customer, product, variant) are numbers where the
 * screens carry strings, and Jackson leaves null fields out, so optional keys may be absent.
 * Quotation line and quotation ids are UUID strings and pass straight through.
 */

const BASE = "/admin/quotations";

interface WireLine {
  id: string;
  /** Left out for a one-time line. */
  productId?: number | null;
  oneTime?: boolean;
  variantId?: number | null;
  productName: string;
  rateType?: "QTY" | "RFT" | "SQFT" | null;
  quantity: number;
  rentalDays: number;
  unitRatePerDay: Money;
  lineTotal: Money;
  tradePrice?: boolean;
  categoryName?: string | null;
  imageUrl?: string | null;
  functionName?: string | null;
  functionDate?: string | null;
  functionStartTime?: string | null;
  functionVenue?: string | null;
  remark?: string | null;
  paint?: LinePaint | null;
  /** The dispatch details' colour name. */
  colour?: string | null;
  lengthFt?: number | null;
  widthFt?: number | null;
  bundleSection?: string | null;
  bundleGroupId?: string | null;
  bundleName?: string | null;
  bundleDiscountPercent?: number | null;
  miniBundle?: { miniBundleId: number; sets: number; quantityPerSet: number; imageUrl?: string | null } | null;
  /** Sent by the dispatch details only. */
  setGroupId?: string | null;
  setName?: string | null;
  sets?: number | null;
}

interface WireQuotation {
  id: string;
  companyId: number;
  quotationNumber: string;
  customerId?: number | null;
  customerName: string;
  customerEmail?: string | null;
  eventDate?: string | null;
  status: QuotationStatus;
  totalAmount: Money;
  securityDeposit: Money;
  sourceReference?: string | null;
  validUntil?: string | null;
  subtotalAmount?: Money;
  repaintAmount?: Money;
  roundOffAmount?: Money;
  deliveryCharge?: Money;
  transportationCharge?: Money;
  installationCharge?: Money;
  discountAmount?: Money;
  discountType?: QuotationView["discountType"];
  discountPercent?: number | null;
  bundleDiscounts?: { name: string; percent: number; amount: Money }[];
  tax?: QuotationView["tax"];
  depositWaiver?: QuotationView["depositWaiver"];
  policies?: QuotationView["policies"];
  venue?: QuotationView["venue"];
  changeRequestNote?: string | null;
  changeRequestedAt?: string | null;
  createdAt?: string | null;
  sentAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  lines: WireLine[];
}

const RATE_FROM_WIRE: Record<"QTY" | "RFT" | "SQFT", RateType> = { QTY: "Qty", RFT: "RFt", SQFT: "SqFt" };
const RATE_TO_WIRE: Record<RateType, "QTY" | "RFT" | "SQFT"> = { Qty: "QTY", RFt: "RFT", SqFt: "SQFT" };

/** What a line says about its product: the id of a catalogue product, or the name and rate type of a one-time line. */
function productBody(line: {
  productId: string;
  oneTimeName?: string;
  oneTimeRateType?: RateType;
  categoryName?: string;
  imageUrl?: string;
}) {
  return line.productId
    ? { productId: Number(line.productId) }
    : {
        oneTimeName: line.oneTimeName,
        oneTimeRateType: line.oneTimeRateType ? RATE_TO_WIRE[line.oneTimeRateType] : undefined,
        categoryName: line.categoryName,
        imageUrl: line.imageUrl,
      };
}

function lineFromWire(line: WireLine): QuotationLineView {
  return {
    id: line.id,
    productId: line.productId == null ? "" : String(line.productId),
    oneTime: line.oneTime ?? false,
    variantId: line.variantId == null ? null : String(line.variantId),
    productName: line.productName,
    rateType: line.rateType ? RATE_FROM_WIRE[line.rateType] : null,
    quantity: line.quantity,
    rentalDays: line.rentalDays,
    unitRatePerDay: line.unitRatePerDay,
    lineTotal: line.lineTotal,
    tradePrice: line.tradePrice ?? false,
    categoryName: line.categoryName,
    imageUrl: line.imageUrl,
    functionName: line.functionName,
    functionDate: line.functionDate,
    functionStartTime: line.functionStartTime,
    functionVenue: line.functionVenue,
    remark: line.remark,
    paint: line.paint ?? null,
    lengthFt: line.lengthFt ?? null,
    widthFt: line.widthFt ?? null,
    bundleSection: line.bundleSection ?? null,
    bundleGroupId: line.bundleGroupId ?? null,
    bundleName: line.bundleName ?? null,
    bundleDiscountPercent: line.bundleDiscountPercent ?? null,
    miniBundle: line.miniBundle
      ? {
          miniBundleId: String(line.miniBundle.miniBundleId),
          sets: line.miniBundle.sets,
          quantityPerSet: line.miniBundle.quantityPerSet,
          imageUrl: line.miniBundle.imageUrl ?? null,
        }
      : null,
  };
}

/** The sets to add, with the ids as the backend takes them. */
function functionBody(line: FunctionFields) {
  return {
    functionName: line.functionName,
    functionDate: line.functionDate || undefined,
    functionStartTime: line.functionStartTime || undefined,
    functionVenue: line.functionVenue || undefined,
  };
}

function setsBody(sets: MiniBundleSetRequest[] | undefined) {
  return sets?.map((set) => ({
    ...functionBody(set),
    miniBundleId: Number(set.miniBundleId),
    sets: set.sets,
    rentalDays: set.rentalDays,
    swaps: set.swaps.map((swap) => ({
      productId: Number(swap.productId),
      variantId: Number(swap.variantId),
      toProductId: Number(swap.toProductId),
      toVariantId: Number(swap.toVariantId),
    })),
  }));
}

export async function getDispatchDetails(orderId: string, signal?: AbortSignal): Promise<DispatchDetails> {
  const wire = await apiFetch<{
    quotationNumber: string;
    eventDate?: string | null;
    venue?: DispatchDetails["venue"];
    lines: WireLine[];
  }>(`/admin/orders/${encodeURIComponent(orderId)}/dispatch-details`, { signal });
  return {
    quotationNumber: wire.quotationNumber,
    eventDate: wire.eventDate ?? null,
    venue: wire.venue ?? null,
    // The price fields are not sent; the line is read like any other and only the dispatch fields are kept.
    lines: wire.lines.map((line) =>
      dispatchLine({ ...lineFromWire(line), setGroupId: line.setGroupId ?? null, setName: line.setName ?? null, sets: line.sets ?? null, colour: line.colour ?? null }),
    ),
  };
}

function fromWire(q: WireQuotation): QuotationView {
  return {
    id: q.id,
    companyId: String(q.companyId),
    quotationNumber: q.quotationNumber,
    customerId: q.customerId == null ? null : String(q.customerId),
    customerName: q.customerName,
    customerEmail: q.customerEmail ?? null,
    eventDate: q.eventDate ?? null,
    status: q.status,
    totalAmount: q.totalAmount,
    totalSecurityDeposit: q.securityDeposit,
    sourceReference: q.sourceReference ?? null,
    validUntil: q.validUntil ?? null,
    subtotalAmount: q.subtotalAmount,
    repaintAmount: q.repaintAmount,
    roundOffAmount: q.roundOffAmount,
    deliveryCharge: q.deliveryCharge,
    transportationCharge: q.transportationCharge,
    installationCharge: q.installationCharge,
    discountAmount: q.discountAmount,
    discountType: q.discountType ?? "FLAT",
    discountPercent: q.discountPercent ?? null,
    bundleDiscounts: q.bundleDiscounts ?? [],
    tax: q.tax,
    depositWaiver: q.depositWaiver,
    policies: q.policies ?? [],
    venue: q.venue ?? null,
    changeRequestNote: q.changeRequestNote ?? null,
    changeRequestedAt: q.changeRequestedAt ?? null,
    createdAt: q.createdAt ?? null,
    sentAt: q.sentAt ?? null,
    acceptedAt: q.acceptedAt ?? null,
    rejectedAt: q.rejectedAt ?? null,
    rejectionReason: q.rejectionReason ?? null,
    lines: q.lines.map(lineFromWire),
  };
}

const id = (value: string) => encodeURIComponent(value);

/**
 * The discount as the backend takes it: a PERCENT sends only the percentage (the backend works the amount out from
 * the lines), a FLAT one only the amount. Both always say which, so editing a percentage into a flat amount (or the
 * other way) is never left to guesswork.
 */
function discountBody(request: { discountType?: "FLAT" | "PERCENT"; discountAmount?: number; discountPercent?: number }) {
  return request.discountType === "PERCENT"
    ? { discountType: "PERCENT" as const, discountPercent: request.discountPercent ?? 0 }
    : { discountType: "FLAT" as const, discountAmount: request.discountAmount || undefined };
}

export async function listQuotations(signal?: AbortSignal): Promise<QuotationView[]> {
  const rows = await apiFetch<WireQuotation[]>(BASE, { signal });
  return rows.map(fromWire);
}

/** One customer's quotations, newest first: the same endpoint, narrowed by customer. */
export async function listQuotationsByCustomer(customerId: string, signal?: AbortSignal): Promise<QuotationView[]> {
  const rows = await apiFetch<WireQuotation[]>(`${BASE}?customerId=${id(customerId)}`, { signal });
  return rows.map(fromWire);
}

export async function getQuotation(quotationId: string, signal?: AbortSignal): Promise<QuotationView> {
  return fromWire(await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}`, { signal }));
}

export async function createQuotation(request: CreateQuotationRequest): Promise<QuotationView> {
  const created = await apiFetch<WireQuotation>(BASE, {
    method: "POST",
    body: {
      customerId: Number(request.customerId),
      eventDate: request.eventDate || undefined,
      securityDeposit: request.securityDeposit,
      deliveryCharge: request.deliveryCharge || undefined,
      transportationCharge: request.transportationCharge || undefined,
      installationCharge: request.installationCharge || undefined,
      ...discountBody(request),
      validUntil: request.validUntil || undefined,
      lines: request.lines.map((line) => ({
        ...productBody(line),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        rentalDays: line.rentalDays,
        unitRatePerDay: line.unitRatePerDay,
        remark: line.remark,
        colourId: line.colourId,
        paintPlan: line.paintPlan,
        lengthFt: line.lengthFt,
        widthFt: line.widthFt,
        bundleSection: line.bundleSection,
        ...functionBody(line),
      })),
      miniBundles: setsBody(request.miniBundles),
    },
  });
  return fromWire(created);
}

/**
 * Lines that carry `lineId` keep the rate they were priced at; the backend sends a SENT quotation
 * back to DRAFT when it is edited, and refuses once it is accepted, rejected, expired or converted.
 */
export async function updateQuotation(
  quotationId: string,
  request: UpdateQuotationRequest,
): Promise<QuotationView> {
  const updated = await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}`, {
    method: "PUT",
    body: {
      customerId: Number(request.customerId),
      eventDate: request.eventDate || undefined,
      securityDeposit: request.securityDeposit,
      deliveryCharge: request.deliveryCharge || undefined,
      transportationCharge: request.transportationCharge || undefined,
      installationCharge: request.installationCharge || undefined,
      ...discountBody(request),
      lines: request.lines.map((line) => ({
        id: line.lineId,
        ...productBody(line),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        rentalDays: line.rentalDays,
        unitRatePerDay: line.unitRatePerDay,
        remark: line.remark,
        colourId: line.colourId,
        paintPlan: line.paintPlan,
        lengthFt: line.lengthFt,
        widthFt: line.widthFt,
        bundleSection: line.bundleSection,
        ...functionBody(line),
      })),
      miniBundles: setsBody(request.miniBundles),
    },
  });
  return fromWire(updated);
}

/**
 * Changes a confirmed order on its quotation's form (ADR-022): the order and its quotation change together, money paid
 * beyond the new total goes onto a credit note. Needs ORDER_REVISE.
 */
export async function reviseOrder(orderId: string, request: ReviseOrderRequest): Promise<OrderRevisionResult> {
  const result = await apiFetch<OrderRevisionResult>(`/admin/ordering/orders/${id(orderId)}/revision`, {
    method: "PUT",
    body: {
      reason: request.reason,
      sentWasWrong: request.sentWasWrong,
      deliveryCharge: request.deliveryCharge || undefined,
      transportationCharge: request.transportationCharge || undefined,
      installationCharge: request.installationCharge || undefined,
      ...discountBody(request),
      lines: request.lines.map((line) => ({
        id: line.lineId,
        ...productBody(line),
        variantId: line.variantId ? Number(line.variantId) : undefined,
        quantity: line.quantity,
        rentalDays: line.rentalDays,
        unitRatePerDay: line.unitRatePerDay,
        remark: line.remark,
        colourId: line.colourId,
        // Absent keeps the plan the line has; a list (even an empty one) is the plan.
        paintPlan: line.paintPlan,
        lengthFt: line.lengthFt,
        widthFt: line.widthFt,
        bundleSection: line.bundleSection,
        ...functionBody(line),
      })),
      miniBundles: setsBody(request.miniBundles),
    },
  });
  return { quotationNumber: result.quotationNumber, credited: result.credited };
}

/** DRAFT to SENT. The customer is emailed (once notification delivery exists). */
export async function sendQuotation(quotationId: string): Promise<QuotationView> {
  return fromWire(await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}/send`, { method: "POST" }));
}

/** SENT to ACCEPTED. Needs QUOTATION_ACCEPT. */
export async function acceptQuotation(quotationId: string): Promise<QuotationView> {
  return fromWire(await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}/accept`, { method: "POST" }));
}

/** "Close Quotation": DRAFT or SENT to REJECTED (shown as "Closed"), with a reason. Needs QUOTATION_CLOSE. */
export async function rejectQuotation(quotationId: string, reason: string): Promise<QuotationView> {
  return fromWire(
    await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}/reject`, {
      method: "POST",
      body: { reason },
    }),
  );
}

/** A new DRAFT with the same customer, deposit and lines, priced at current rates. */
export async function duplicateQuotation(quotationId: string): Promise<QuotationView> {
  return fromWire(
    await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}/duplicate`, { method: "POST" }),
  );
}

/** Every version sent to the customer, oldest first. */
export function listQuotationVersions(quotationId: string, signal?: AbortSignal): Promise<QuotationVersionView[]> {
  return apiFetch<QuotationVersionView[]>(`${BASE}/${id(quotationId)}/versions`, { signal });
}

/** The deposit is not collected; the reason is kept. Needs QUOTATION_WAIVE_DEPOSIT. */
export async function waiveDeposit(quotationId: string, reason: string): Promise<QuotationView> {
  return fromWire(
    await apiFetch<WireQuotation>(`${BASE}/${id(quotationId)}/waive-deposit`, { method: "POST", body: { reason } }),
  );
}

/** Accepts a sent quotation for the customer and creates the order at once. Needs QUOTATION_ACCEPT. */
export async function acceptOnBehalf(quotationId: string): Promise<{ id: string; orderNumber: string }> {
  return apiFetch<{ id: string; orderNumber: string }>("/admin/orders/accept-on-behalf", {
    method: "POST",
    body: { quotationId },
  });
}

/** The customer's plan behind a storefront quotation. 404 for a quotation staff raised themselves. */
export function getQuotationPlan(quotationId: string, signal?: AbortSignal): Promise<QuotationPlan> {
  return apiFetch<QuotationPlan>(`/admin/ordering/quotations/${id(quotationId)}/plan`, { signal });
}

/**
 * Sets or corrects where the event is, in any status except closed or expired and until the order is dispatched.
 * Changes no price and does not reopen the quotation; the customer is told. 422 when it is too late.
 */
export async function changeQuotationVenue(
  quotationId: string,
  venue: { text: string; latitude?: number | null; longitude?: number | null; placeId?: string | null },
): Promise<QuotationView> {
  return fromWire(
    await apiFetch<WireQuotation>(`/admin/ordering/quotations/${id(quotationId)}/venue`, {
      method: "PUT",
      body: { text: venue.text, latitude: venue.latitude ?? null, longitude: venue.longitude ?? null, placeId: venue.placeId ?? null },
    }),
  );
}

/**
 * Moves the event date, in any status except closed or expired and, with an order, until the order is dispatched. The
 * order, the functions' days and the customer's plan move with it; nothing is repriced. 422 when it is too late.
 */
export async function changeQuotationEventDate(quotationId: string, eventDate: string): Promise<QuotationView> {
  return fromWire(
    await apiFetch<WireQuotation>(`/admin/ordering/quotations/${id(quotationId)}/event-date`, {
      method: "PUT",
      body: { eventDate },
    }),
  );
}
