import type { Money } from "@/lib/money";
import type { RateType } from "@/features/master-data/storefront";
import type { LinePaint } from "@/features/quotations/paint";

/**
 * Mirrors com.tentvaale.quotation.api.QuotationStatus.
 *
 * Unlike DepositStatus there is no allowedNext() on the backend: the enum's
 * own javadoc says the legacy transition rules "have not been read" and need
 * business confirmation. The only rule enforced in code is that markConverted
 * refuses a quotation that is already CONVERTED. So this UI shows status but
 * offers no transitions — there is no server contract to drive them from.
 */
export const QUOTATION_STATUSES = [
  // NEW, REVIEWED and DISCARDED are this UI's own, for the quotation
  // workspace's filters; the backend enum does not have them, and nothing here
  // moves a quotation into them — only seeded data carries them.
  "NEW",
  "REVIEWED",
  "DISCARDED",
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "CONVERTED",
  "EXPIRED",
] as const;

export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

/** Mirrors com.tentvaale.quotation.api.QuotationLineView. */
export interface QuotationLineView {
  id: string;
  /** Empty for a one-time line, which is not a catalogue product. */
  productId: string;
  /** A line typed in by name and rate: no product, no stock, no variant. */
  oneTime?: boolean;
  /** Absent for the base (Standard) product. */
  variantId?: string | null;
  /** Whether the rate came from the customer's trade price list. */
  tradePrice?: boolean;
  productName: string;
  /** How the product was charged when this line was priced: per piece, per running ft or per sq ft. */
  rateType?: RateType | null;
  quantity: number;
  rentalDays: number;
  unitRatePerDay: Money;
  lineTotal: Money;
  /** What the quotation document groups and pictures the line by; absent on a quotation written before they were kept. */
  categoryName?: string | null;
  imageUrl?: string | null;
  functionName?: string | null;
  /** yyyy-MM-dd */
  functionDate?: string | null;
  /** HH:mm */
  functionStartTime?: string | null;
  functionVenue?: string | null;
  /** What the line is for, in staff's words. */
  remark?: string | null;
  /** Set on a paintable line: its colour and repaint charge. */
  paint?: LinePaint | null;
  /** The sides an area (per sq ft) line was typed with, in feet; absent when only the area was typed. */
  lengthFt?: number | null;
  widthFt?: number | null;
  /** The part of the event the line is for ("Entry Gate", "Stage"); null when none. */
  bundleSection?: string | null;
  /** The bundle or Mini Bundle this line came from; its lines share the group, name and percentage off. */
  bundleGroupId?: string | null;
  bundleName?: string | null;
  bundleDiscountPercent?: number | null;
  /** Set when the line is part of a Mini Bundle's sets, which are quoted and changed only as a whole. */
  miniBundle?: { miniBundleId: string; sets: number; quantityPerSet: number; imageUrl?: string | null } | null;
}

/**
 * The function (Haldi, Sangeet ...) a requested line is for. On an edit, no `functionName` leaves the line's function as it
 * is and "" takes it off its function.
 */
export interface FunctionFields {
  functionName?: string;
  /** yyyy-MM-dd */
  functionDate?: string;
  /** HH:mm */
  functionStartTime?: string;
  functionVenue?: string;
}

/** Sets of a Mini Bundle to add; the server turns them into one line per item, at this customer's rates. */
export interface MiniBundleSetRequest extends FunctionFields {
  miniBundleId: string;
  sets: number;
  rentalDays: number;
  /** Items to quote as one of the offered alternatives. */
  swaps: { productId: string; variantId: string; toProductId: string; toVariantId: string }[];
}

/**
 * Mirrors com.tentvaale.quotation.api.QuotationView.
 *
 * customerName and customerEmail are denormalised copies taken at creation
 * time rather than looked up live, and totals are stored rather than
 * recomputed on read — so a rate change after quoting does not retroactively
 * alter a quote that was already sent.
 */
export interface QuotationView {
  id: string;
  companyId: string;
  quotationNumber: string;
  customerId: string | null;
  customerName: string;
  customerEmail: string | null;
  eventDate: string | null;
  status: QuotationStatus;
  totalAmount: Money;
  totalSecurityDeposit: Money;
  /** Free-text provenance, e.g. "storefront-plan:<uuid>" or "admin-ui". */
  sourceReference: string | null;
  /** Last day the quotation can be offered; it expires after this. */
  validUntil?: string | null;
  subtotalAmount?: Money;
  deliveryCharge?: Money;
  transportationCharge?: Money;
  installationCharge?: Money;
  discountAmount?: Money;
  /** How the discount was given: a flat amount, or a percentage of the items after bundle discounts. */
  discountType?: DiscountType;
  /** The percentage when `discountType` is PERCENT; null for a flat discount. */
  discountPercent?: number | null;
  /** One line per bundle on the quotation: its percentage off what its items add up to. */
  bundleDiscounts?: { name: string; percent: number; amount: Money }[];
  /** GST on the items after discounts: CGST + SGST in the company's state, IGST elsewhere. */
  tax?: QuotationTax;
  /** A deposit the administrator chose not to collect, with the reason. */
  depositWaiver?: { waived: boolean; amount: Money; reason: string | null; waivedBy: string | null };
  /** The policy versions the quotation was sent with. */
  policies?: { kind: string; version: number }[];
  /** Where the event is, copied from the customer's plan. */
  venue?: QuotationVenue | null;
  /** What the customer last asked to change; the quotation is a draft until it is re-sent. */
  changeRequestNote?: string | null;
  changeRequestedAt?: string | null;
  createdAt?: string | null;
  sentAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  lines: QuotationLineView[];
  /** Repaint charges together; GST is charged on them (not on a quotation made before that). */
  repaintAmount?: Money;
  /** What made the total a whole rupee, already inside it; may be negative. */
  roundOffAmount?: Money;
}

/** One requested line. Mirrors QuotationAdminController.LineRequest. */
export interface CreateQuotationLineRequest extends FunctionFields {
  /** Empty for a one-time line, which names itself with `oneTimeName` instead. */
  productId: string;
  /** Required by the backend for a product that has variants. */
  variantId?: string;
  quantity: number;
  rentalDays: number;
  /** Optional staff override in INR per day; omitted to use the catalogue/trade price. Required for a one-time line. */
  unitRatePerDay?: number;
  /** The name of a one-time line (one not in the catalogue), and how it is charged. */
  oneTimeName?: string;
  oneTimeRateType?: RateType;
  /** A one-time line's category and uploaded picture. */
  categoryName?: string;
  imageUrl?: string;
  /** What the line is for (a purpose or remark), up to 300 characters. */
  remark?: string;
  /** The colour of a paintable product. */
  colourId?: number;
  /** The colour plan of a paintable line; left out keeps a saved line's plan (a new line has none). */
  paintPlan?: { colourId: number; quantity: number }[];
  /** An area line's sides in feet, both or neither; they must make the quantity. */
  lengthFt?: number;
  widthFt?: number;
  /** The part of the event the line is for ("Entry Gate"); empty for none. */
  bundleSection?: string;
}

/**
 * Mirrors QuotationAdminController.CreateQuotationRequest.
 *
 * Line rates are normally read from master data at pricing time and stored;
 * staff may send an explicit per-line override. QuotationView's totals are
 * stored rather than recomputed on read. The security deposit is set for the
 * booking as a whole and sent as a single amount.
 * sourceReference is not sent either — the controller stamps "admin-ui" itself,
 * so a quotation raised here is distinguishable from a storefront one without
 * the client being trusted to say so.
 */
export interface CreateQuotationRequest {
  /**
   * The customer the quotation is for — the stable reference orders, deposits
   * and credit notes follow. Optional on the real controller, which predates a
   * customer list; this UI always sends one, and the mock requires it.
   */
  customerId: string;
  /**
   * Copies taken when the quotation is saved. The real controller stores what
   * it is sent; the mock takes both from the customer record instead, so the
   * copy can never disagree with the id it sits beside.
   */
  customerName: string;
  customerEmail?: string;
  /** ISO yyyy-MM-dd, or omitted. Java parses it as a LocalDate. */
  eventDate?: string;
  /** In INR, zero or more. Stored as the quotation's totalSecurityDeposit. */
  securityDeposit: number;
  /** Actual delivery cost in INR, entered by staff; part of the total. Omitted: none. */
  deliveryCharge?: number;
  /** Transportation cost in INR, entered by staff; part of the total. Omitted: none. */
  transportationCharge?: number;
  /** Installation cost in INR, entered by staff; part of the total. Omitted: none. */
  installationCharge?: number;
  /** A flat amount off in INR, used when `discountType` is FLAT or left out. Omitted: none. */
  discountAmount?: number;
  /** FLAT (default) or PERCENT. With PERCENT the backend works out the amount from `discountPercent`. */
  discountType?: DiscountType;
  /** 0 to 100, used when `discountType` is PERCENT. */
  discountPercent?: number;
  /** ISO yyyy-MM-dd. Omitted: the backend's default validity (15 days) applies. */
  validUntil?: string;
  lines: CreateQuotationLineRequest[];
  miniBundles?: MiniBundleSetRequest[];
}

/**
 * One line of an edit. `lineId` names an existing line, which keeps the
 * per-day rate it was priced at unless `unitRatePerDay` is supplied; a line
 * without one is new and is priced from the current catalogue/trade rate unless
 * an override is supplied. An existing line's product cannot change — that is
 * a different line, so it is sent without a lineId.
 */
export interface UpdateQuotationLineRequest extends FunctionFields {
  lineId?: string;
  /** Empty for a one-time line, which names itself with `oneTimeName` instead. */
  productId: string;
  variantId?: string;
  quantity: number;
  rentalDays: number;
  /** Optional staff override in INR per day. Required for a one-time line. */
  unitRatePerDay?: number;
  oneTimeName?: string;
  oneTimeRateType?: RateType;
  /** A one-time line's category and picture. Left out, a kept line keeps them; "" removes. */
  categoryName?: string;
  imageUrl?: string;
  remark?: string;
  /** Left out, a kept line keeps its colour. */
  colourId?: number;
  /** The colour plan of a paintable line; left out keeps a saved line's plan (a new line has none). */
  paintPlan?: { colourId: number; quantity: number }[];
  lengthFt?: number;
  widthFt?: number;
  /** The line's section ("Entry Gate"); left out keeps it, empty takes it out of one. */
  bundleSection?: string;
}

/**
 * Edits a quotation that has not been converted. There is no update endpoint
 * on the real controller; this is this UI's proposal, and the complete line
 * list — a line left out is removed.
 */
export interface UpdateQuotationRequest {
  customerId: string;
  /** ISO yyyy-MM-dd, or omitted to clear it. */
  eventDate?: string;
  securityDeposit: number;
  deliveryCharge?: number;
  transportationCharge?: number;
  installationCharge?: number;
  discountAmount?: number;
  discountType?: DiscountType;
  discountPercent?: number;
  lines: UpdateQuotationLineRequest[];
  /** Sets to add; sets already on the quotation are edited through their lines, all of them together. */
  miniBundles?: MiniBundleSetRequest[];
}

/**
 * An order changed on its quotation's form (ADR-022): what a quotation edit sends, without the customer, event date and
 * deposit, which stay the order's, and with why the order is changing.
 */
export type ReviseOrderRequest = Omit<UpdateQuotationRequest, "customerId" | "eventDate" | "securityDeposit"> & {
  reason: string;
  /** Where the order keeps less than is recorded as sent: the record is wrong, and is corrected. */
  sentWasWrong?: boolean;
};

/** What an order change did: its quotation's number, and what went onto a credit note for the customer (0 when nothing). */
export interface OrderRevisionResult {
  quotationNumber: string;
  credited: Money;
}

/** A quotation's own discount (not the per-bundle ones): a flat amount in INR, or a percentage, never both. */
export type DiscountType = "FLAT" | "PERCENT";

/**
 * One version of the quotation (QuotationVersionView on the backend): as sent to the customer, or as revised with its order
 * (kind ORDER_REVISION, where `sentAt` is when the order was changed).
 */
export interface QuotationVersionView {
  versionNo: number;
  sentAt: string;
  kind?: "SENT" | "ORDER_REVISION";
  /** For an order revision: why, who, and the order's status then. */
  reason?: string | null;
  revisedBy?: string | null;
  orderStage?: string | null;
  validUntil?: string | null;
  subtotalAmount: Money;
  deliveryCharge: Money;
  transportationCharge?: Money;
  installationCharge?: Money;
  discountAmount: Money;
  discountType?: DiscountType;
  discountPercent?: number | null;
  totalAmount: Money;
  securityDeposit: Money;
  /** `rateType` is as the backend sends it (QTY, RFT or SQFT); absent in the mock data, read as pieces. */
  lines: {
    productName: string;
    rateType?: "QTY" | "RFT" | "SQFT" | null;
    quantity: number;
    rentalDays: number;
    lineTotal: Money;
    paint?: LinePaint | null;
    bundleGroupId?: string | null;
    bundleName?: string | null;
    bundleDiscountPercent?: number | null;
    miniBundle?: { sets: number } | null;
  }[];
}

export interface QuotationTax {
  rate: number | null;
  taxableAmount: Money;
  cgst: Money;
  sgst: Money;
  igst: Money;
  placeOfSupply: string | null;
  intraState: boolean;
  /** GST was also charged on the repaint, delivery, transportation and installation charges; false on a quotation made before that. */
  chargesTaxed?: boolean;
  /** Those charges together, when taxed: the taxable amount above is the items after discounts only. */
  taxableCharges?: Money;
}

export interface QuotationVenue {
  text: string;
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
}

/** The customer's plan as staff read it (read-only). */
export interface QuotationPlanItem {
  id: string;
  productName: string;
  quantity: number;
  rentalDays: number;
  subEventIds: string[];
  paint?: LinePaint | null;
}

/** The customer's plan behind a storefront quotation (the backend's PlanView, as far as staff read it). */
export interface QuotationPlan {
  name?: string;
  eventDate?: string | null;
  eventEndDate?: string | null;
  venue?: string | null;
  guestCount?: number | null;
  coverImageUrl?: string | null;
  subEvents: {
    id: string;
    name: string;
    scheduledOn?: string | null;
    /** "HH:mm:ss" */
    startTime?: string | null;
    endTime?: string | null;
    venue?: string | null;
    guestCount?: number | null;
    setupOn?: string | null;
    teardownOn?: string | null;
    venueDetail?: { label: string; addressText: string } | null;
    items: QuotationPlanItem[];
  }[];
  generalItems: QuotationPlanItem[];
}

/** One line as the people loading it need it: what, how many and for which function. No price. */
export type DispatchLine = Pick<
  QuotationLineView,
  | "id" | "productId" | "variantId" | "productName" | "rateType" | "quantity" | "rentalDays" | "oneTime"
  | "imageUrl" | "functionName" | "functionDate" | "functionStartTime" | "functionVenue" | "remark"
> & {
  /** Set on an item of a Mini Bundle's sets: the group, the set's name and how many sets. */
  setGroupId?: string | null;
  setName?: string | null;
  sets?: number | null;
  /** A paintable line's colour, by name only: dispatch sees no charge. */
  colour?: string | null;
};

/**
 * Mirrors the backend's dispatch details (GET /admin/orders/{id}/dispatch-details): what the order page, the dispatch
 * list and the delivery challan take from an order's quotation. Anyone who may see the order may see it.
 */
export interface DispatchDetails {
  quotationNumber: string;
  eventDate: string | null;
  venue: QuotationView["venue"];
  lines: DispatchLine[];
}
