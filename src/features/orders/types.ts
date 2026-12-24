import type { Money } from "@/lib/money";

/**
 * Mirrors com.tentvaale.ordermgmt.api.OrderStatus.
 *
 * Nothing sets a status directly. Conversion creates CONFIRMED; recording an
 * outward movement makes it DISPATCHED, staff may then mark it INSTALLATION (the
 * one stage with no stock movement, and optional), and the inward movement that
 * brings the last of its goods back makes it RETURNED; completing needs RETURNED and a
 * refunded or forfeited deposit. Only a CONFIRMED order can be cancelled.
 */
export const ORDER_STATUSES = [
  "CONFIRMED",
  "DISPATCHED",
  "INSTALLATION",
  "RETURNED",
  "COMPLETED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_MEANING: Record<OrderStatus, string> = {
  CONFIRMED: "Converted from a quotation. Nothing has been dispatched yet.",
  DISPATCHED: "Goods are out with the customer.",
  INSTALLATION: "Goods are being installed at the venue. Record the return once they are back.",
  RETURNED: "Everything dispatched has come back. Settle the deposit to complete it.",
  COMPLETED: "Returned and the deposit settled. Terminal.",
  CANCELLED: "Cancelled before dispatch. Terminal.",
};

/** Mirrors com.tentvaale.ordermgmt.api.OrderLineView — copied verbatim from
 *  the quotation line it came from, with no independent pricing. */
export interface OrderLineView {
  id: string;
  productId: string;
  variantId?: string | null;
  productName: string;
  quantity: number;
  rentalDays: number;
  lineTotal: Money;
  /** What the line is for, as written on the quotation. */
  remark?: string | null;
  /** Set on a paintable line: its colour and repaint charge as quoted. */
  paint?: import("@/features/quotations/paint").LinePaint | null;
  /** What became of the repaint charge, in units; absent unless the line is paintable. */
  repaint?: {
    waived: number;
    notSent: number;
    charged: number;
    pending: number;
    /** Units the order charges painting for: the colour plan's, or every unit without one. */
    planned?: number;
    /** Units painted beyond the plan, added to the repaint charge. */
    extra?: number;
  } | null;
  /** What the quantity counts; null on an order made before it was recorded (the product says, then). */
  rateType?: "QTY" | "SQFT" | "RFT" | null;
  /** Set on an item of a Mini Bundle's sets: the group it is shown under. */
  set?: { groupId: string; name: string; discountPercent: number; sets: number } | null;
}

/** Mirrors com.tentvaale.ordermgmt.api.OrderView. The entity is SalesOrder
 *  because ORDER is a SQL reserved word. */
export interface OrderView {
  id: string;
  companyId: string;
  orderNumber: string;
  /** The quotation this was converted from. One order per quotation. */
  quotationId: string | null;
  customerId: string | null;
  customerName: string;
  customerEmail: string | null;
  eventDate: string | null;
  status: OrderStatus;
  totalAmount: Money;
  /** Repaint charges as quoted; GST is charged on them (not on an order made before that). */
  repaintAmount?: Money;
  securityDeposit: Money;
  sourceReference: string | null;
  createdAt?: string | null;
  dispatchedAt?: string | null;
  installationStartedAt?: string | null;
  returnedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  lines: OrderLineView[];
}

/**
 * Mirrors OrderAdminController.CreateFromQuotationRequest, which is the whole
 * body: an order is assembled entirely from the quotation, so there is nothing
 * else for the caller to supply and nothing it could override.
 */
export interface CreateOrderFromQuotationRequest {
  quotationId: string;
}
