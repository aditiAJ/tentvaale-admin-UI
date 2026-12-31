"use client";

import { useCan } from "@/features/auth";
import { FadeImg } from "@/components/ui/fade-img";
import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { EyeOff, MapPin, Pencil, Play, Warehouse } from "lucide-react";
import Link from "next/link";
import {
  getProduct,
  getStockGrid,
  listAllocations,
  listSupplierLinks,
  listSuppliers,
  masterDataKeys,
} from "@/features/master-data/api";
import { SkuThumb } from "@/features/master-data/components/SkuThumb";
import { supplierHref } from "@/features/master-data/components/SuppliersPage";
import { ratePerDayLabel, RATE_TYPE_LABEL, unitLabel } from "@/features/master-data/storefront";
import { skuImage } from "@/features/master-data/variants";
import type { MediaAsset, ProductVariantView, ProductView } from "@/features/master-data/types";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { videoOf } from "@/features/master-data/components/ProductVideoButton";
import { ProductCalculatorsSection } from "@/features/infra/components/ProductCalculators";

/** The variants a customer can choose between: a lone untouched default is just the product itself. */
function realVariants(product: ProductView) {
  return product.variants.filter((variant) => !(variant.isDefault && !variant.hasAttributes));
}

/** What a variant differs by (Colour, Size ...), from the product's axes. */
function variantType(product: ProductView, attributeFacetIds: string[] | undefined) {
  return (attributeFacetIds ?? [])
    .map((id) => product.axes?.find((axis) => axis.facetId === id)?.label)
    .filter(Boolean)
    .join(" / ");
}

const CARD = "rounded-xl border border-border bg-background";
const TH = "px-3 py-2 text-xs font-semibold text-muted-foreground whitespace-nowrap";
const TD = "px-3 py-1.5 align-middle";

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Figure({ label, value, hint, accent }: { label: string; value: React.ReactNode; hint?: string; accent?: boolean }) {
  return (
    <div className={`${CARD} min-w-32 flex-1 px-3 py-2`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-lg leading-tight font-semibold tabular ${accent ? "text-primary" : ""}`}>{value}</dd>
      {hint ? <dd className="text-[0.7rem] text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

/** The big picture with the others (and the video) as small ones under it. Pictures are shown whole, never cropped. */
function Gallery({ media, name }: { media: MediaAsset[]; name: string }) {
  const [chosen, setChosen] = useState(0);
  const current = media[chosen] ?? media[0];
  if (!current) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/40 py-12 text-center text-sm text-muted-foreground">
        No pictures yet.
      </p>
    );
  }
  return (
    <div className="flex h-full flex-col gap-2">
      {/* Takes the height of the details beside it, so no blank space is left under the picture. */}
      <div className="relative min-h-56 flex-1 overflow-hidden rounded-xl border border-border bg-muted">
        {current.kind === "VIDEO" ? (
          <video src={current.url ?? undefined} controls playsInline preload="metadata" aria-label={`${name} video`} className="absolute inset-0 size-full bg-black" />
        ) : (
          <FadeImg key={current.id} src={current.url ?? undefined} alt={name} className="absolute inset-0 size-full object-contain" />
        )}
      </div>
      {media.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto p-0.5">
          {media.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setChosen(index)}
              aria-label={item.kind === "VIDEO" ? "Show video" : `Show picture ${index + 1}`}
              aria-pressed={item === current}
              className={`relative size-12 shrink-0 overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                item === current ? "border-primary ring-1 ring-primary" : "border-border opacity-70 hover:opacity-100"
              }`}
            >
              {item.kind === "VIDEO" ? (
                <Play className="m-auto size-6" aria-hidden="true" />
              ) : (
                <FadeImg src={item.thumbnailUrl ?? item.url ?? undefined} alt="" className="size-full object-cover" />
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** "10 L × 12 W × 8 H ft", leaving out the sides that were never entered. */
function sizeOf({ dimensions, size }: ProductView): string | null {
  if (!dimensions) return size ?? null;
  const sides = [
    [dimensions.length, "L"],
    [dimensions.width, "W"],
    [dimensions.height, "H"],
  ].flatMap(([value, side]) => (value == null ? [] : [`${value} ${side}`]));
  return sides.length ? `${sides.join(" × ")} ${dimensions.unit}` : (size ?? null);
}

/**
 * Everything about one product in a panel at the side: pictures, rates, description and specifications, then every
 * variant against every warehouse, where in each warehouse it sits, and who else can supply it.
 */
export function ProductDetailPanel({
  product: row,
  hiddenBy,
  onClose,
  onEdit,
}: {
  product: ProductView;
  /** Why an active product is still not on the storefront. */
  hiddenBy?: string;
  onClose: () => void;
  /** Present only for someone who may edit; opens the product's edit dialog. */
  onEdit?: () => void;
}) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const seesInfra = useCan("INFRA_VIEW");
  // A list row carries no variants, so the product itself is loaded when the panel opens.
  const full = useQuery({
    queryKey: ["master-data", "product", row.id],
    queryFn: ({ signal }) => getProduct(row.id, signal),
    gcTime: 0,
  });
  const product = full.data ?? row;
  const grid = useQuery({
    queryKey: ["master-data", "product", row.id, "stock-grid"],
    queryFn: ({ signal }) => getStockGrid(row.id, signal),
    gcTime: 0,
  });
  const suppliers = useQuery({ queryKey: masterDataKeys.suppliers, queryFn: ({ signal }) => listSuppliers(signal) });
  const links = useQuery({ queryKey: masterDataKeys.supplierLinks, queryFn: ({ signal }) => listSupplierLinks(signal) });

  const cells = grid.data?.cells ?? [];
  const quantity = (variantId: string, warehouseId?: string) =>
    cells
      .filter((c) => c.variantId === variantId && (!warehouseId || c.warehouseId === warehouseId))
      .reduce((sum, c) => sum + c.quantity, 0);
  const warehouses = (grid.data?.warehouses ?? []).map((warehouse) => ({
    ...warehouse,
    total: cells.filter((c) => c.warehouseId === warehouse.id).reduce((sum, c) => sum + c.quantity, 0),
  }));
  const holding = warehouses.filter((warehouse) => warehouse.total > 0);
  // Where inside each warehouse holding it: one call per such warehouse.
  const places = useQueries({
    queries: holding.map((warehouse) => ({
      queryKey: ["master-data", "product", row.id, "places", warehouse.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => listAllocations(warehouse.id, { productId: row.id }, signal),
      gcTime: 0,
    })),
  });

  const supplied = (suppliers.data ?? []).flatMap((supplier) => {
    const skus = (links.data ?? []).filter((link) => link.productId === row.id && link.supplierId === supplier.id);
    return skus.length ? [{ supplier, skus }] : [];
  });

  const list = realVariants(product);
  // One table row per variant; the product's own pieces get a row too when it has no variants or still holds some.
  const own = product.variants.find((variant) => variant.isDefault && !variant.hasAttributes);
  const rows = own && (list.length === 0 || own.stock > 0) ? [own, ...list] : list;
  const nameOf = (variant: ProductVariantView) => (variant === own ? "Product itself" : variant.name);
  const stock = product.variants.reduce((sum, variant) => sum + variant.stock, 0);

  const video = videoOf(product.media);
  const media = [...(product.media ?? []).filter((item) => item.kind === "IMAGE" && item.url), ...(video ? [video] : [])];
  const specs = [
    ["Generic name", product.genericName],
    ["Size", sizeOf(product)],
    ["Covers", product.maxCoverageSqft ? `${product.maxCoverageSqft} sq ft` : null],
    ["Indoor / outdoor", product.setting],
    ["Priced", product.rateType ? RATE_TYPE_LABEL[product.rateType] : null],
    ["HSN code", product.hsnCode],
    ["Stock owner", product.skuOwner],
    ...Object.entries(product.attributes ?? {}),
  ].filter((spec): spec is [string, string] => Boolean(spec[1]));
  const tags = [
    ["Colours", product.colours],
    ["Materials", product.materials],
    ["Fabrics", product.fabrics],
    ["Moods", product.moods],
    ["Themes", product.themes],
  ].filter((tag): tag is [string, string[]] => Boolean(tag[1]?.length));
  const facts: [string, string][] = [...specs, ...tags.map(([label, values]): [string, string] => [label, values.join(", ")])];

  return (
    <Dialog
      open
      side
      className="max-w-7xl"
      bodyClassName="bg-muted/30 p-4"
      onClose={onClose}
      title={product.name}
      description={[product.sku, product.categoryName, product.subCategoryName].filter(Boolean).join(" · ")}
      footer={
        <>
          {onEdit ? (
            <Button variant="outline" onClick={onEdit}>
              <Pencil />
              Edit product
            </Button>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {full.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : full.isError ? (
        <Alert tone="error" title="The details of this product could not be loaded. Please try again." />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
            <Gallery media={media} name={product.name} />

            <div className="space-y-3">
              <dl className="flex flex-wrap gap-2">
                {seesMoney ? (
                  <>
                    <Figure accent label="Retail" value={formatMoney(product.retailRate)} hint={ratePerDayLabel(product.rateType)} />
                    <Figure label="Wholesale" value={formatMoney(product.wholesaleRate)} hint={ratePerDayLabel(product.rateType)} />
                  </>
                ) : null}
                <Figure
                  label="In stock"
                  value={`${stock} ${unitLabel(product.rateType)}`}
                  hint={`in ${holding.length} ${holding.length === 1 ? "warehouse" : "warehouses"}`}
                />
                <Figure label="Variants" value={list.length} hint={product.maxOrderable != null ? `Max order ${product.maxOrderable}` : undefined} />
                <Figure
                  label="Status"
                  value={product.active === false ? "Inactive" : "Active"}
                  hint={hiddenBy ? "Not on storefront" : undefined}
                />
              </dl>

              {hiddenBy ? (
                <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <EyeOff className="size-3.5" aria-hidden="true" />
                  {hiddenBy}, so customers cannot see this product.
                </p>
              ) : null}

              {product.description ? <p className="text-sm whitespace-pre-line">{product.description}</p> : null}

              {facts.length ? (
                // Cells share each row, so the last row is filled too.
                <dl className="flex flex-wrap gap-px overflow-hidden rounded-xl border border-border bg-border">
                  {facts.map(([label, value]) => (
                    <div key={label} className="min-w-36 flex-1 bg-background px-3 py-2">
                      <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
                      <dd className="text-sm font-medium break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          </div>

          <Section title="Variants and warehouse stock" note={`${grid.data?.shownToCustomers ?? stock} shown to customers`}>
            {grid.isError ? <Alert tone="error" title="Warehouse stock could not be loaded." /> : null}
            <div className={`${CARD} overflow-x-auto`}>
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/60">
                  <tr>
                    <th className={`${TH} text-left`}>Variant</th>
                    {seesMoney ? (
                      <>
                        <th className={`${TH} text-right`}>Retail</th>
                        <th className={`${TH} text-right`}>Wholesale</th>
                      </>
                    ) : null}
                    {warehouses.map((warehouse) => (
                      <th key={warehouse.id} className={`${TH} text-right`}>
                        {warehouse.name}
                      </th>
                    ))}
                    <th className={`${TH} text-right`}>Total</th>
                    <th className={`${TH} text-right`}>Max order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((variant) => (
                    <tr key={variant.id} className={variant.active === false ? "opacity-60" : ""}>
                      <td className={TD}>
                        <div className="flex items-center gap-2.5">
                          <SkuThumb src={skuImage(product, variant.id)} className="size-9" />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-medium">
                              {nameOf(variant)}
                              {variant.active === false ? <Badge>Off</Badge> : null}
                            </p>
                            <p className="text-[0.7rem] text-muted-foreground">
                              <span className="font-mono">{variant.sku}</span>
                              {variant !== own && variantType(product, variant.attributeFacetIds)
                                ? ` · ${variantType(product, variant.attributeFacetIds)}`
                                : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      {seesMoney ? (
                        <>
                          <td className={`${TD} text-right font-medium text-primary tabular`}>{formatMoney(variant.retailRate)}</td>
                          <td className={`${TD} text-right tabular`}>{formatMoney(variant.wholesaleRate)}</td>
                        </>
                      ) : null}
                      {warehouses.map((warehouse) => {
                        const held = quantity(variant.id, warehouse.id);
                        return (
                          <td key={warehouse.id} className={`${TD} text-right tabular ${held ? "" : "text-muted-foreground/50"}`}>
                            {held}
                          </td>
                        );
                      })}
                      <td className={`${TD} text-right font-semibold tabular`}>{variant.stock}</td>
                      <td className={`${TD} text-right text-muted-foreground tabular`}>{variant.maxOrderable ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {seesInfra ? (
            <Section title="Infra calculator" note="Works out the materials from a quotation line">
              <ProductCalculatorsSection
                productId={product.id}
                variants={list.map((v) => ({ id: v.id, name: v.name }))}
                perRunningFoot={product.rateType === "RFt"}
              />
            </Section>
          ) : null}

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Section title="Where it is stored">
              {holding.length === 0 ? (
                <p className={`${CARD} px-3 py-4 text-center text-sm text-muted-foreground`}>No warehouse holds it right now.</p>
              ) : (
                <ul className="space-y-2">
                  {holding.map((warehouse, index) => (
                    <li key={warehouse.id} className={`${CARD} px-3 py-2.5`}>
                      <p className="flex items-center gap-2 text-sm font-medium">
                        <Warehouse className="size-4 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{warehouse.name}</span>
                        <span className="tabular">{warehouse.total}</span>
                      </p>
                      <ul className="mt-1 space-y-0.5 pl-6 text-xs text-muted-foreground">
                        {places[index]?.data?.length ? (
                          places[index].data.map((place) => (
                            <li key={place.id} className="flex items-center gap-1.5">
                              <MapPin className="size-3 shrink-0" aria-hidden="true" />
                              <span className="min-w-0 flex-1 truncate">
                                {place.trail.map((crumb) => crumb.name).join(" › ") || place.locationName}
                                {place.variantId && list.length ? ` · ${list.find((v) => v.id === place.variantId)?.name ?? "Product itself"}` : ""}
                              </span>
                              <span className="tabular">{place.quantity}</span>
                            </li>
                          ))
                        ) : (
                          <li>{places[index]?.isPending ? "Loading…" : "Not placed on a rack or bay yet."}</li>
                        )}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Suppliers">
              {supplied.length === 0 ? (
                <p className={`${CARD} px-3 py-4 text-center text-sm text-muted-foreground`}>No supplier is tagged.</p>
              ) : (
                <ul className="space-y-2">
                  {supplied.map(({ supplier, skus }) => (
                    <li key={supplier.id} className={`${CARD} px-3 py-2.5`}>
                      <p className="flex items-center gap-2 text-sm">
                        <Link href={supplierHref(supplier.id)} className="font-medium hover:underline">
                          {supplier.name}
                        </Link>
                        {!supplier.active ? <Badge>Inactive</Badge> : null}
                      </p>
                      <ul className="mt-1.5 flex flex-wrap gap-2">
                        {skus.map((link) => (
                          <li key={link.variantId} className="flex items-center gap-2 rounded-md bg-muted/60 py-1 pr-2.5 pl-1">
                            <SkuThumb src={skuImage(product, link.variantId)} className="size-8" />
                            <span className="text-[0.7rem] leading-tight">
                              <span className="block font-mono">
                                {product.variants.find((v) => v.id === link.variantId)?.sku || product.sku}
                              </span>
                              <span className="block text-muted-foreground tabular">
                                {link.quantity ? `${link.quantity} available` : "Quantity not set"}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      )}
    </Dialog>
  );
}
