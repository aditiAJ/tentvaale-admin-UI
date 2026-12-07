import type { CompanyProfile } from "@/features/settings/api";
import type { DispatchDetails } from "@/features/quotations/types";
import { loadImageData, loadLivePictures, loadMarkData } from "@/features/quotations/components/pdfAssets";
import { getCustomer, listProducts, listWarehouses } from "@/features/master-data/api";
import { vehicleTypeLabel } from "@/features/master-data/trucks";
import { formatEventDate } from "@/features/orders/display";
import { vehicleLine, type Challan } from "@/features/orders/challans/api";
import type { OrderView } from "@/features/orders/types";
import { docCompany, sourcesOf, splitName, unitFor } from "@/features/orders/dispatch/buildDispatchDoc";
import type { ChallanDoc } from "./ChallanDocument";

/**
 * What the delivery challan prints: every line of the order, in the order the quotation has them, with the customer's
 * details. Given a truck's challan, only what that vehicle carries, with its vehicle, pickup and drop.
 */
export async function buildChallanDoc(
  order: OrderView,
  quotation: DispatchDetails | undefined,
  company: CompanyProfile | undefined,
  challan?: Challan,
): Promise<ChallanDoc> {
  // What each product's quantity counts (pieces, sq ft, running ft); a product that cannot be read counts as pieces.
  const rateOf = new Map((await listProducts(undefined, { includeInactive: true }).catch(() => [])).map((p) => [p.id, p.rateType as string]));
  const pictureFor = await loadLivePictures();
  const sources = sourcesOf(order, quotation, pictureFor, rateOf);
  // The customer's address is not on the order; staff without access to customers still get the challan, without it.
  const customer = order.customerId ? await getCustomer(order.customerId).catch(() => null) : null;

  const entries = challan
    ? challan.lines.map((line) => {
        const [name, variant] = splitName(line.itemName);
        const product = line.productId != null ? String(line.productId) : null;
        return {
          name,
          // A paintable item has no variants, so its colour takes that place.
          variant: line.colour ? `Colour: ${line.colour}` : variant,
          remark: null,
          occasion: null,
          // What went: the loaded number once the truck was accepted.
          quantity: line.loadedQuantity ?? line.quantity,
          unit: product ? unitFor(rateOf.get(product)) : null,
          image: product ? pictureFor(product, line.variantId != null ? String(line.variantId) : null, null) : null,
          // A truck's challan lists what that vehicle carries, item by item, not grouped into sets.
          set: null,
          pickup: line.warehouseName,
        };
      })
    : sources.map((s) => {
        const [name, variant] = splitName(s.name);
        return { name, variant: s.colour ? `Colour: ${s.colour}` : variant, remark: s.remark, occasion: s.occasion, quantity: s.quantity, unit: s.unit, image: s.image, set: s.set };
      });
  const warehouses = challan ? await listWarehouses().catch(() => []) : [];

  // Only the pictures that will be printed are loaded.
  const urls = [...new Set(entries.map((e) => e.image).filter((u): u is string => Boolean(u)))];
  const [wordmark, pictures] = await Promise.all([
    loadMarkData("/logo-wordmark-pdf.png"),
    Promise.all(urls.map(async (url) => [url, await loadImageData(url, 360)] as const)),
  ]);
  const images: Record<string, string> = {};
  for (const [url, data] of pictures) if (data) images[url] = data;

  return {
    orderNumber: order.orderNumber,
    quotationNumber: quotation?.quotationNumber ?? null,
    preparedOn: new Date().toISOString().slice(0, 10),
    eventDate: order.eventDate ?? quotation?.eventDate ?? null,
    venue: quotation?.venue?.text ?? null,
    customer: {
      name: order.customerName,
      phone: customer?.phone ?? null,
      email: order.customerEmail ?? customer?.email ?? null,
      address: [customer?.addressLine, customer?.state, customer?.postalCode].filter(Boolean).join(", ") || null,
      gstin: customer?.gstin ?? null,
    },
    entries,
    company: await docCompany(company, wordmark),
    images,
    picturesMissing: urls.length - Object.keys(images).length,
    load: challan
      ? {
          number: challan.challanNumber,
          vehicle: vehicleLine(challan, vehicleTypeLabel),
          driver: [challan.driverName, challan.driverPhone].filter(Boolean).join(" · ") || null,
          pickups: [...new Map(challan.lines.filter((l) => l.warehouseId != null).map((l) => [l.warehouseId, l.warehouseName])).entries()].map(
            ([id, name]) => {
              const w = warehouses.find((candidate) => candidate.id === String(id));
              return { name: name ?? w?.name ?? "Warehouse", address: [w?.address, w?.city].filter(Boolean).join(", ") || null };
            },
          ),
          drop: challan.dropAddress,
          leaves: challan.dispatchOn ? [formatEventDate(challan.dispatchOn), challan.dispatchTime].filter(Boolean).join(" · ") : null,
        }
      : undefined,
  };
}
