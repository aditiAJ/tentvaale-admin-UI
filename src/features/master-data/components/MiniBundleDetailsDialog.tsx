"use client";

import { useCan } from "@/features/auth";
import { AlertTriangle, Pencil } from "lucide-react";
import type { MiniBundle } from "@/features/master-data/api/miniBundles";
import { MiniBundleCover } from "@/features/master-data/components/MiniBundleCover";
import { MediaThumb } from "@/features/master-data/components/MediaThumb";
import { miniBundlePrice } from "@/features/master-data/miniBundlePrice";
import { quantityLabel } from "@/features/master-data/storefront";
import type { MediaAsset } from "@/features/master-data/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const rupees = (amount: number) => formatMoney({ amount, currency: "INR" });

const itemName = (item: { productName: string; variantName: string | null }) =>
  item.variantName ? `${item.productName} (${item.variantName})` : item.productName;

/** Everything about one Mini Bundle, to read: what one set holds at what rate, the alternatives, price and shop words. */
export function MiniBundleDetailsDialog({
  miniBundle,
  productMedia,
  onClose,
  onEdit,
}: {
  miniBundle: MiniBundle;
  productMedia: Map<string, MediaAsset[] | undefined>;
  onClose: () => void;
  /** Left out for someone who may not edit. */
  onEdit?: () => void;
}) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const saving = miniBundle.pricePerSet - miniBundle.discountedPrice;
  return (
    <Dialog
      open
      onClose={onClose}
      title={miniBundle.name}
      description={`${miniBundle.sku} · ${miniBundle.categoryName} / ${miniBundle.subCategoryName}`}
      className="max-w-2xl"
      bodyClassName="max-h-[65vh] space-y-4 overflow-y-auto"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {onEdit ? (
            <Button onClick={onEdit}>
              <Pencil />
              Edit
            </Button>
          ) : null}
        </>
      }
    >
      {miniBundle.unavailableReasons.length > 0 ? (
        <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <ul className="space-y-0.5">
            {miniBundle.unavailableReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <MiniBundleCover images={miniBundle.images} alt={miniBundle.name} className="self-start rounded-lg border border-border" />
        <div className="space-y-3">
          <div className={seesMoney ? "rounded-lg border border-border bg-muted/40 p-3" : "hidden"}>
            <p className="text-xs text-muted-foreground">One set for one day</p>
            <p className="text-2xl font-semibold text-primary tabular">{rupees(miniBundle.discountedPrice)}</p>
            {saving > 0 ? (
              <p className="text-xs text-muted-foreground tabular">
                <span className="line-through">{rupees(miniBundle.pricePerSet)}</span> · {Number(miniBundle.discountPercent)}% off,
                saves {rupees(saving)}
              </p>
            ) : null}
          </div>
          {miniBundle.tagline ? <p className="text-sm font-medium">{miniBundle.tagline}</p> : null}
          {miniBundle.description ? <p className="text-sm whitespace-pre-line text-muted-foreground">{miniBundle.description}</p> : null}
          <p className="text-xs text-muted-foreground">
            HSN / SAC code: <span className="font-medium text-foreground">{miniBundle.hsnCode ?? "Not set"}</span>
          </p>
        </div>
      </div>

      <section aria-label="Products in one set">
        <h3 className="mb-2 text-sm font-semibold">
          Products in one set <span className="font-normal text-muted-foreground">({miniBundle.items.length})</span>
        </h3>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {miniBundle.items.map((item) => {
            const off = !item.productActive || !item.variantActive;
            return (
              <li key={`${item.productId}:${item.variantId}`} className="flex gap-3 p-3">
                <MediaThumb media={productMedia.get(item.productId)} className="size-11 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium", off && "text-destructive")}>
                    {itemName(item)}
                    {off ? <Badge variant="destructive" className="ml-2 align-middle">Inactive</Badge> : null}
                  </p>
                  <p className="text-xs text-muted-foreground tabular">
                    {quantityLabel(item.quantity, item.rateType)}{seesMoney ? ` × ${rupees(item.dailyRate)} per day` : ""}
                  </p>
                  {item.swapOptions.length > 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Can swap for:{" "}
                      {item.swapOptions.map((swap) => `${itemName(swap)}${swap.available ? "" : " (unavailable)"}`).join(", ")}
                    </p>
                  ) : null}
                </div>
                {seesMoney ? <p className="shrink-0 text-sm font-medium tabular">{rupees(item.dailyRate * item.quantity)}</p> : null}
              </li>
            );
          })}
        </ul>
      </section>

      {miniBundle.combinations.length > 0 ? (
        <section aria-label="Combinations">
          <h3 className="mb-1.5 text-sm font-semibold">Combinations</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {miniBundle.combinations.map((combination) => {
              const items = miniBundle.items.filter((item) => combination.variantIds.includes(item.variantId));
              const price = miniBundlePrice(
                items.map((item) => ({ rate: item.dailyRate, quantity: item.quantity })),
                Number(combination.discountPercent),
              );
              return (
                <li key={combination.name} className="flex gap-3 p-3">
                  {combination.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={combination.images[0].thumbnailUrl ?? combination.images[0].url}
                      alt={combination.images[0].altText ?? ""}
                      className="size-12 shrink-0 rounded border border-border bg-muted object-contain"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{combination.name}</p>
                    <p className="text-xs text-muted-foreground">{items.map(itemName).join(", ")}</p>
                  </div>
                  {seesMoney ? (
                    <p className="shrink-0 text-right text-sm font-medium tabular">
                      {rupees(price.discounted)}
                      {combination.discountPercent ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {Number(combination.discountPercent)}% off
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {miniBundle.highlights.length > 0 ? (
        <section aria-label="Highlights">
          <h3 className="mb-1.5 text-sm font-semibold">Highlights</h3>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
            {miniBundle.highlights.map((highlight) => (
              <li key={highlight}>{highlight}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </Dialog>
  );
}
