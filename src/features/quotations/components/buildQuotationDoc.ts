import { listPublishedPolicies, type CompanyProfile } from "@/features/settings/api";
import type { QuotationView } from "@/features/quotations/types";
import { discountLabel } from "@/features/quotations/discount";
import { paintMoney, repaintMessage } from "@/features/quotations/paint";
import { describeContents, rowsOf, setFigures } from "@/features/quotations/setRows";
import type { DocFunction, DocLine, QuotationDoc } from "./QuotationDocument";
import { loadImageData, loadMarkData, loadLivePictures, loadQrCodes } from "./pdfAssets";


const amount = (money: { amount: number | string } | null | undefined) => Number(money?.amount ?? 0);

/** "Round Table (Red)" is the product "Round Table" in the variant "Red". */
function splitName(name: string): [string, string | null] {
  const match = /^(.*) \((.+)\)$/.exec(name);
  return match ? [match[1], match[2]] : [name, null];
}

function statusOf(status: string): { status: string; note: string } {
  switch (status) {
    case "ACCEPTED":
    case "CONVERTED":
      return { status: "CONFIRMED", note: "Accepted" };
    case "REJECTED":
      return { status: "REJECTED", note: "Not accepted" };
    case "EXPIRED":
      return { status: "EXPIRED", note: "Validity has passed" };
    default:
      return { status: "ESTIMATE", note: "Pending Confirmation" };
  }
}

/**
 * Everything the quotation document prints, from the quotation and the company settings: the lines grouped by
 * function and category, the totals as the backend worked them out (nothing is calculated here), and the logo,
 * pictures and QR codes loaded as data. Anything that cannot be loaded is simply left out.
 */
export async function buildQuotationDoc(
  q: QuotationView,
  company: CompanyProfile | undefined,
  /** The customer's phone, for a customer with no email on the quotation. */
  customerPhone: string | null = null,
): Promise<QuotationDoc> {
  const pictureFor = await loadLivePictures();
  const groups = new Map<string, DocFunction>();
  // A Mini Bundle's lines are one row on the customer's paper: contents by name and quantity, no part's price.
  for (const rowLines of rowsOf(q.lines, (l) => (l.miniBundle ? l.bundleGroupId : null))) {
    const line = rowLines[0];
    const key = line.functionName ? `${line.functionName}|${line.functionDate ?? ""}` : "";
    let group = groups.get(key);
    if (!group) {
      // A quotation with no functions is one event: it takes the quotation's own date and venue.
      group = line.functionName
        ? { name: line.functionName, date: line.functionDate ?? null, startTime: line.functionStartTime ?? null, venue: line.functionVenue ?? null, lines: [] }
        : { name: "Your Event", date: q.eventDate, startTime: null, venue: q.venue?.text ?? null, lines: [] };
      groups.set(key, group);
    }
    const [name, variant] = splitName(line.productName);
    const row: DocLine = {
      name,
      variant,
      remark: line.remark ?? null,
      section: line.bundleSection ?? null,
      paint: line.paint
        ? `Colour: ${line.paint.colour} (${paintMoney(line.paint.amount).replace(/\.00$/, "")} on this line). ${repaintMessage(line.paint.rate)}`
        : null,
      quantity: line.quantity,
      rateType: line.rateType ?? null,
      days: line.rentalDays,
      rate: amount(line.unitRatePerDay),
      amount: amount(line.lineTotal),
      category: line.categoryName ?? "Items",
      // The catalogue's picture today (variant first), not the copy the line saved when it was written.
      image: pictureFor(line.productId, line.variantId, line.imageUrl),
    };
    const set = line.miniBundle;
    if (!set) {
      group.lines.push(row);
      continue;
    }
    const figures = setFigures(rowLines.map((l) => amount(l.lineTotal)), set.sets, line.rentalDays);
    const remarks = [...new Set(rowLines.map((l) => l.remark).filter((r): r is string => Boolean(r)))];
    group.lines.push({
      name: line.bundleName ?? "Mini Bundle",
      variant: null,
      remark: remarks.join("; ") || null,
      contents: describeContents(rowLines.map((l) => ({ name: l.productName, quantity: l.quantity, rateType: l.rateType }))),
      section: line.bundleSection ?? null,
      quantity: set.sets,
      rateType: null,
      days: line.rentalDays,
      rate: figures.ratePerSetDay,
      amount: figures.total,
      category: "Mini Bundles",
      image: set.imageUrl ?? null,
    });
  }

  const urls = [...new Set([...groups.values()].flatMap((g) => g.lines).map((l) => l.image).filter((u): u is string => Boolean(u)))];
  const [wordmark, pictures] = await Promise.all([
    loadMarkData("/logo-wordmark-pdf.png"),
    Promise.all(urls.map(async (url) => [url, await loadImageData(url)] as const)),
  ]);
  // Always the TENTVAALE wordmark (public/logo-wordmark-pdf.png), not the logo uploaded in Company settings.
  const logo = wordmark ?? (await loadMarkData("/logo-mark-pdf.png"));
  const images: Record<string, string> = {};
  for (const [url, data] of pictures) if (data) images[url] = data;

  // The policies in force now, so a policy edited in Settings shows on the very next download. A policy that cannot be read is left out.
  const policyTexts = (await listPublishedPolicies().catch(() => []))
    .filter((p) => p.body.trim() !== "")
    .map((p) => ({ title: p.title, version: p.version, body: p.body }));

  const name = company?.name ?? "Tentvaale";
  const qr = await loadQrCodes({ name, upiId: company?.upiId ?? null, phone: company?.primaryPhone ?? null });
  const tax = q.tax && q.tax.rate != null ? q.tax : null;
  const waived = q.depositWaiver?.waived ?? false;
  const { status, note } = statusOf(q.status);

  return {
    number: q.quotationNumber,
    issuedOn: (q.sentAt ?? q.createdAt)?.slice(0, 10) ?? null,
    validUntil: q.validUntil ?? null,
    status,
    statusNote: note,
    customerName: q.customerName,
    customerEmail: q.customerEmail,
    customerPhone,
    eventDate: q.eventDate,
    venue: q.venue?.text ?? null,
    functions: [...groups.values()],
    subtotal: q.subtotalAmount ? amount(q.subtotalAmount) : null,
    bundleDiscounts: (q.bundleDiscounts ?? []).map((d) => ({ label: `${d.name} (${d.percent}% off)`, amount: amount(d.amount) })),
    discount: amount(q.discountAmount),
    discountLabel: discountLabel(q.discountType, q.discountPercent),
    repaint: amount(q.repaintAmount),
    roundOff: amount(q.roundOffAmount),
    // Everything GST was charged on: the items after discounts and, on a quotation made under the current rule, the charges.
    taxable: tax ? amount(tax.taxableAmount) + amount(tax.taxableCharges) : null,
    chargesTaxed: Boolean(tax?.chargesTaxed),
    taxes: !tax
      ? []
      : tax.intraState
        ? [
            { label: `CGST (${(tax.rate ?? 0) / 2}%)`, amount: amount(tax.cgst) },
            { label: `SGST (${(tax.rate ?? 0) / 2}%)`, amount: amount(tax.sgst) },
          ]
        : [{ label: `IGST (${tax.rate ?? 0}%)`, amount: amount(tax.igst) }],
    delivery: amount(q.deliveryCharge),
    transportation: amount(q.transportationCharge),
    installation: amount(q.installationCharge),
    total: amount(q.totalAmount),
    deposit: {
      label: waived ? "Security deposit (waived)" : "Refundable security deposit (not taxed)",
      amount: waived ? amount(q.depositWaiver?.amount) : amount(q.totalSecurityDeposit),
    },
    policies: policyTexts.map((p) => p.title),
    policyTexts,
    company: {
      name,
      address: [company?.addressLine, company?.city, company?.state, company?.postalCode].filter(Boolean).join(", ") || null,
      gstin: company?.gstin ?? null,
      pan: company?.pan ?? null,
      phone: company?.primaryPhone ?? null,
      email: company?.publicEmail ?? null,
      website: company?.websiteUrl ?? null,
      bankName: company?.bankName ?? null,
      bankAccount: company?.bankAccount ?? null,
      bankIfsc: company?.bankIfsc ?? null,
      upiId: company?.upiId ?? null,
      logo,
    },
    images,
    picturesMissing: urls.length - Object.keys(images).length,
    qr,
  };
}
