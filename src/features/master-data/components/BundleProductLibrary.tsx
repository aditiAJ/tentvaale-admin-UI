"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ImageOff, Plus, Search } from "lucide-react";
import type { ProductView } from "@/features/master-data/types";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import { useColourPictures } from "@/features/master-data/components/ColourPicture";
import { ratePerDayLabel } from "@/features/master-data/storefront";
import { choosableVariants } from "@/features/master-data/variants";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { FadeImg } from "@/components/ui/fade-img";

/** The most cards drawn at once, so a large catalogue stays quick; searching narrows it. */
const LIMIT = 60;

/** A product's picture in a box sized by `className`: the chosen variant's own, else the product's first image. */
export function ProductPicture({
  product,
  variantId,
  pictureUrl,
  className,
}: {
  product: ProductView | undefined;
  variantId?: string;
  /** A picture to show in place of the product's, such as the colour a repaint product is in. */
  pictureUrl?: string;
  className?: string;
}) {
  const image = product?.media?.find((item) => item.kind === "IMAGE" && (item.thumbnailUrl || item.url));
  const src =
    pictureUrl || product?.variants.find((variant) => variant.id === variantId)?.imageUrl || image?.thumbnailUrl || image?.url;
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-muted text-muted-foreground",
        className,
      )}
    >
      {src && src !== failed ? (
        <FadeImg src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} className="size-full object-contain" />
      ) : (
        <ImageOff className="size-5" aria-hidden="true" />
      )}
    </span>
  );
}

/** A repaint product's picture in the colour it is held in, else its usual one. */
export function ColourProductPicture({
  product,
  variantId,
  colourId,
  className,
}: {
  product: ProductView | undefined;
  variantId?: string;
  colourId?: string;
  className?: string;
}) {
  const picture = useColourPictures(colourId ? product?.id : undefined)(colourId);
  return <ProductPicture product={product} variantId={variantId} pictureUrl={picture} className={className} />;
}

/**
 * The catalogue as a list on the right for filling a bundle, which folds away to one arrow button to give the bundle the room:
 * search, narrow by category, and press Add. Each press puts one line of quantity 1 where the form is adding; the
 * quantity is set on the bundle's card. A product already added can be added again.
 */
export function BundleProductLibrary({
  open,
  onToggle,
  catalogue,
  loading,
  disabled,
  target,
  addedCount,
  onAdd,
}: {
  open: boolean;
  onToggle: () => void;
  catalogue: ProductView[];
  loading: boolean;
  disabled: boolean;
  /** Where an added product goes, in words. */
  target: string;
  /** How many lines of this product the target already has. */
  addedCount: (productId: string) => number;
  onAdd: (productId: string, variantId: string, colourId?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const categories = [
    ...new Set(catalogue.flatMap((product) => (product.categoryName ? [product.categoryName] : []))),
  ].sort();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = catalogue.filter(
    (product) =>
      product.active !== false &&
      (!category || product.categoryName === category) &&
      words.every((word) =>
        `${product.name} ${product.sku} ${product.genericName ?? ""} ${product.categoryName ?? ""} ${product.subCategoryName ?? ""}`
          .toLowerCase()
          .includes(word),
      ),
  );

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onToggle}
        className="size-8 shrink-0 self-end rounded-full shadow-sm sm:self-start"
        aria-expanded={false}
        aria-label="Show the product list"
        title="Show the product list"
      >
        <ChevronLeft />
      </Button>
    );
  }

  return (
    <aside
      aria-label="Choose products"
      className="flex max-h-[26rem] shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-muted/30 sm:max-h-none sm:w-60 md:w-72 lg:w-80"
    >
      <div className="space-y-2 border-b border-border p-2.5">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-7 shrink-0 rounded-full"
            onClick={onToggle}
            aria-expanded
            aria-label="Hide the product list"
            title="Hide the product list"
          >
            <ChevronRight />
          </Button>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Choose products</p>
            <p className="truncate text-xs text-muted-foreground">
              Adding to <span className="font-medium text-primary">{target}</span>
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Enter here must not save the bundle.
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder="Search name, SKU or category"
            aria-label="Search products"
            className="pl-8"
          />
        </div>
        <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading the catalogue…</p>
        ) : matches.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No product matches that.</p>
        ) : (
          <ul className="space-y-1.5">
            {matches.slice(0, LIMIT).map((product) => (
              <LibraryRow
                key={product.id}
                product={product}
                added={addedCount(product.id)}
                target={target}
                disabled={disabled}
                onAdd={onAdd}
              />
            ))}
          </ul>
        )}
        {matches.length > LIMIT ? (
          <p className="pt-2 text-center text-xs text-muted-foreground">
            Showing the first {LIMIT} of {matches.length}. Search to narrow the list.
          </p>
        ) : null}
      </div>
    </aside>
  );
}

function LibraryRow({
  product,
  added,
  target,
  disabled,
  onAdd,
}: {
  product: ProductView;
  added: number;
  target: string;
  disabled: boolean;
  onAdd: (productId: string, variantId: string, colourId?: string) => void;
}) {
  const variants = product.hasVariants ? choosableVariants(product) : [];
  // A single variant is nothing to choose.
  const [chosen, setChosen] = useState("");
  const variantId = variants.length === 1 ? variants[0].id : chosen;
  const [missing, setMissing] = useState(false);
  const variant = variants.find((candidate) => candidate.id === variantId);
  // A repaint product is added in one of its colours, each its own line with its own picture.
  const finish = useQuery({
    queryKey: finishKey(product.id),
    queryFn: ({ signal }) => getProductFinish(product.id, signal),
    enabled: Boolean(product.repaintEnabled),
    retry: false,
  });
  const colours = finish.data?.finishMode === "PAINTABLE" ? finish.data.colours : [];

  return (
    <li
      className={cn(
        "rounded-lg border bg-card p-1.5 transition-colors",
        added ? "border-primary/60" : "border-border hover:border-primary/40",
      )}
    >
      <div className="flex items-center gap-2.5">
        <ProductPicture product={product} variantId={variantId} className="size-12 rounded-md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium" title={product.name}>
            {product.name}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {formatMoney(variant?.retailRate ?? product.retailRate)} {ratePerDayLabel(product.rateType)}
          </p>
          {added ? <p className="text-[11px] font-semibold text-primary">Added{added > 1 ? ` ×${added}` : ""}</p> : null}
        </div>
        {colours.length > 0 ? null : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (product.hasVariants && !variantId) {
              setMissing(true);
              return;
            }
            onAdd(product.id, variantId);
          }}
          aria-label={`Add ${product.name} to ${target}`}
          title={`Add to ${target}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-all hover:bg-primary hover:text-primary-foreground active:scale-90 disabled:pointer-events-none disabled:opacity-40"
        >
          <Plus className="size-4" />
        </button>
        )}
      </div>
      {colours.length > 0 ? (
        <ul className="mt-1.5 grid gap-1" aria-label={`Colours of ${product.name}`}>
          {colours.map((colour) => (
            <li key={colour.colourId} className="flex items-center gap-2 rounded-md border border-border px-1.5 py-1">
              <span
                className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted"
                style={colour.hex && !(colour.thumbnailUrl || colour.imageUrl) ? { backgroundColor: colour.hex } : undefined}
              >
                {colour.thumbnailUrl || colour.imageUrl ? (
                  <FadeImg src={(colour.thumbnailUrl || colour.imageUrl) as string} alt="" className="size-full object-cover" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs">{colour.name}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAdd(product.id, variantId, String(colour.colourId))}
                aria-label={`Add ${product.name} in ${colour.name} to ${target}`}
                title={`Add in ${colour.name}`}
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary transition-all hover:bg-primary hover:text-primary-foreground active:scale-90 disabled:pointer-events-none disabled:opacity-40"
              >
                <Plus className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {variants.length > 1 ? (
        <Select
          value={chosen}
          onChange={(event) => {
            setChosen(event.target.value);
            setMissing(false);
          }}
          disabled={disabled}
          aria-label={`Variant of ${product.name}`}
          aria-invalid={missing}
          className="mt-1.5 h-8 text-xs"
        >
          <option value="">Choose a variant</option>
          {variants.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name}
            </option>
          ))}
        </Select>
      ) : null}
      {missing ? <p className="mt-1 text-xs text-destructive">Choose a variant first</p> : null}
    </li>
  );
}
