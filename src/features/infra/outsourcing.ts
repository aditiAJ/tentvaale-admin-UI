// Pure helpers for outsourcing quotations: no imports, so Node's test runner can read this file directly.

export const OUTSOURCING_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  RESPONDED: "Answered",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

/** What the supplier PDF prints. Built only from the quotation and our own company: never the customer or a price. */
export interface SupplierPdfData {
  company: { name: string; address: string; phone: string; email: string };
  docNumber: string;
  date: string;
  supplier: { name: string; contact: string; phone: string; email: string };
  needed: string;
  deliverTo: string;
  items: { quantity: number; item: string; use: string }[];
  notes: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function day(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
}
const text = (v: string | null | undefined) => (v ?? "").trim();

export function supplierPdfData(
  q: {
    docNumber: string;
    supplierName?: string | null;
    supplierContact?: string | null;
    supplierPhone?: string | null;
    supplierEmail?: string | null;
    neededFrom: string;
    neededTo: string;
    deliveryAddress?: string | null;
    notes?: string | null;
    items: { requestedQty: number; sizeLabel: string; structuralUse?: string | null }[];
    sentAt?: string | null;
    createdAt: string;
  },
  company: {
    name: string;
    addressLine?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    primaryPhone?: string | null;
    publicEmail?: string | null;
  } | null,
): SupplierPdfData {
  const address = [text(company?.addressLine), text(company?.city), [text(company?.state), text(company?.postalCode)].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return {
    company: { name: text(company?.name) || "Our company", address, phone: text(company?.primaryPhone), email: text(company?.publicEmail) },
    docNumber: q.docNumber,
    date: day(q.sentAt ?? q.createdAt),
    supplier: { name: text(q.supplierName), contact: text(q.supplierContact), phone: text(q.supplierPhone), email: text(q.supplierEmail) },
    needed: q.neededFrom === q.neededTo ? day(q.neededFrom) : `${day(q.neededFrom)} to ${day(q.neededTo)}`,
    deliverTo: text(q.deliveryAddress),
    items: q.items.map((i) => ({ quantity: i.requestedQty, item: i.sizeLabel, use: text(i.structuralUse) })),
    notes: text(q.notes),
  };
}

/** What to accept by default: what the supplier offered, but never more than is still open. */
export const defaultAccept = (item: { offeredQty?: number | null; openShortage: number }) =>
  Math.max(0, Math.min(item.offeredQty ?? 0, item.openShortage));
