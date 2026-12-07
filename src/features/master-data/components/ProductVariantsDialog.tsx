"use client";

import { FadeImg } from "@/components/ui/fade-img";
import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { getProduct, listSupplierLinks, listSuppliers, masterDataKeys } from "@/features/master-data/api";
import { SkuThumb } from "@/features/master-data/components/SkuThumb";
import { supplierHref } from "@/features/master-data/components/SuppliersPage";
import { skuImage } from "@/features/master-data/variants";
import type { ProductVariantView, ProductView } from "@/features/master-data/types";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { videoOf } from "@/features/master-data/components/ProductVideoButton";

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

function StockPill({ stock }: { stock: number }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular ${
        stock > 0 ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
      }`}
    >
      <span className={`size-1.5 rounded-full ${stock > 0 ? "bg-success" : "bg-muted-foreground/50"}`} />
      {stock > 0 ? `${stock} in stock` : "No stock"}
    </span>
  );
}

function Row({
  image,
  name,
  sku,
  stock,
  wholesale,
  retail,
  off,
  maxOrderable,
}: {
  image: string | null;
  name: string;
  sku?: string;
  stock: number;
  wholesale: ProductVariantView["wholesaleRate"];
  retail: ProductVariantView["retailRate"];
  off?: boolean;
  maxOrderable?: number | null;
}) {
  return (
    <li className={`rounded-lg border border-border bg-background px-3 py-2.5 ${off ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <SkuThumb src={image} className="size-12" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{name}</span>
            {off ? <Badge>Off</Badge> : null}
          </p>
          {sku ? <p className="font-mono text-[0.7rem] text-muted-foreground">{sku}</p> : null}
        </div>
        <StockPill stock={stock} />
      </div>
      <dl className={`mt-2 grid gap-2 text-xs ${maxOrderable != null ? "grid-cols-3" : "grid-cols-2"}`}>
        <div>
          <dt className="text-muted-foreground">Retail</dt>
          <dd className="font-semibold text-primary tabular">{formatMoney(retail)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Wholesale</dt>
          <dd className="font-medium tabular">{formatMoney(wholesale)}</dd>
        </div>
        {maxOrderable != null ? (
          <div>
            <dt className="text-muted-foreground">Maximum orderable</dt>
            <dd className="font-medium tabular">{maxOrderable}</dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

/**
 * A product's variants in a dialog: a summary up top, then the variants grouped by what they differ by (same type
 * together, in the order types first appear), each with its SKU, stock and both rates.
 */
export function ProductVariantsDialog({
  product: row,
  onClose,
  onEdit,
}: {
  product: ProductView;
  onClose: () => void;
  /** Present only for someone who may edit; opens the product's edit dialog. */
  onEdit?: () => void;
}) {
  // A list row carries no variants, so the product itself is loaded when the dialog opens.
  const full = useQuery({
    queryKey: ["master-data", "product", row.id],
    queryFn: ({ signal }) => getProduct(row.id, signal),
    gcTime: 0,
  });
  const product = full.data ?? row;
  const suppliers = useQuery({ queryKey: masterDataKeys.suppliers, queryFn: ({ signal }) => listSuppliers(signal) });
  const links = useQuery({ queryKey: masterDataKeys.supplierLinks, queryFn: ({ signal }) => listSupplierLinks(signal) });
  const supplied = (suppliers.data ?? []).flatMap((supplier) => {
    const skus = (links.data ?? []).filter((link) => link.productId === row.id && link.supplierId === supplier.id);
    return skus.length ? [{ supplier, skus }] : [];
  });
  const list = realVariants(product);
  const images = (product.media ?? []).filter((item) => item.kind === "IMAGE" && item.url);
  const video = videoOf(product.media);
  const typeOf = (variant: ProductVariantView) => variantType(product, variant.attributeFacetIds) || "Other";
  const types = [...new Set(list.map(typeOf))];
  // The product's own pieces (its default variant) are not a variant, so they show as a figure up top, not as a row.
  const ownStock = product.variants.find((variant) => variant.isDefault && !variant.hasAttributes)?.stock ?? 0;
  const variantStock = list.reduce((sum, variant) => sum + variant.stock, 0);

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${product.name} · variants`}
      description={`${product.sku}${product.categoryName ? ` · ${product.categoryName}` : ""}`}
      className="max-w-xl"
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
        <Alert tone="error" title="The variants of this product could not be loaded. Please try again." />
      ) : (
      <div className="space-y-4">
        {images.length || video ? (
          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Product media">
            {images.map((image) => (
              <span key={image.id} className="relative size-24 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                <FadeImg
                  src={image.thumbnailUrl ?? image.url ?? undefined}
                  alt={image.fileName}
                  className="size-full object-cover"
                />
              </span>
            ))}
            {video ? (
              <video
                src={video.url ?? undefined}
                controls
                playsInline
                preload="metadata"
                aria-label={`${product.name} video`}
                className="h-24 shrink-0 rounded-lg border border-border bg-black"
              />
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-md bg-muted px-2 py-1">
            <span className="font-semibold tabular">{list.length}</span> variant{list.length === 1 ? "" : "s"}
          </span>
          {list.length > 0 ? (
            <span className="rounded-md bg-muted px-2 py-1">
              <span className="font-semibold tabular">{variantStock}</span> in {ownStock > 0 ? "variants" : "stock"}
            </span>
          ) : null}
          {ownStock > 0 ? (
            <span className="rounded-md bg-muted px-2 py-1">
              <span className="font-semibold tabular">{ownStock}</span> of the product itself
            </span>
          ) : list.length === 0 ? (
            <span className="rounded-md bg-muted px-2 py-1">No stock recorded</span>
          ) : null}
          {product.maxOrderable != null ? (
            <span className="rounded-md bg-muted px-2 py-1">
              Maximum orderable <span className="font-semibold tabular">{product.maxOrderable}</span>
            </span>
          ) : null}
        </div>

        {supplied.length ? (
          <section aria-label="Suppliers">
            <h3 className="mb-1.5 text-[0.7rem] font-semibold tracking-wide text-primary uppercase">Suppliers</h3>
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {supplied.map(({ supplier, skus }) => (
                <li key={supplier.id} className="rounded-lg border border-border px-3 py-2">
                  <p className="flex items-center gap-2 text-sm">
                    <Link href={supplierHref(supplier.id)} className="font-medium hover:underline">
                      {supplier.name}
                    </Link>
                    {!supplier.active ? <Badge>Inactive</Badge> : null}
                  </p>
                  <ul className="mt-1.5 flex flex-wrap gap-2">
                    {skus.map((link) => (
                      <li key={link.variantId} className="flex items-center gap-2 rounded-md bg-muted/50 py-1 pr-2.5 pl-1">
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
          </section>
        ) : null}

        {list.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            No variants. This product rents as one item.
          </p>
        ) : (
          <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
            {types.map((type) => (
              <section key={type} aria-label={type}>
                <h3 className="mb-1.5 text-[0.7rem] font-semibold tracking-wide text-primary uppercase">{type}</h3>
                <ul className="space-y-2">
                  {list
                    .filter((variant) => typeOf(variant) === type)
                    .map((variant) => (
                      <Row
                        key={variant.id}
                        image={skuImage(product, variant.id)}
                        name={variant.name}
                        sku={variant.sku}
                        stock={variant.stock}
                        wholesale={variant.wholesaleRate}
                        retail={variant.retailRate}
                        off={variant.active === false}
                        maxOrderable={variant.maxOrderable}
                      />
                    ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      )}
    </Dialog>
  );
}
