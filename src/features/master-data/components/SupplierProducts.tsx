"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import {
  listProducts,
  listSupplierStock,
  masterDataKeys,
  removeSupplierStock,
  setSupplierStockBulk,
} from "@/features/master-data/api";
import type { SetSupplierStockRequest, SupplierStockView } from "@/features/master-data/types";
import { SkuThumb } from "@/features/master-data/components/SkuThumb";
import { choosableVariants, skuImage } from "@/features/master-data/variants";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Choice {
  checked: boolean;
  quantity: string;
  rate: string;
}

/** One SKU that can be tagged. */
interface Item {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  variant: string | null;
  sku: string;
  image: string | null;
}

/** The server takes this many lines in one save. */
const MAX_LINES = 300;

const savedChoice = (line: SupplierStockView | undefined): Choice => ({
  checked: Boolean(line),
  quantity: line ? String(line.quantity) : "",
  rate: line?.rate == null ? "" : String(line.rate),
});

/**
 * The products ticked on one supplier, held until the supplier form is saved. Unticking a tagged one takes it off.
 * `supplierId` is left out for a supplier that does not exist yet; `enabled` is false for someone who may not tag.
 */
export function useSupplierProducts(supplierId: string | undefined, enabled: boolean) {
  const [edits, setEdits] = useState<Record<string, Choice>>({});

  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal), enabled });
  const stock = useQuery({
    queryKey: masterDataKeys.supplierStock(supplierId ?? "new"),
    queryFn: ({ signal }) => listSupplierStock(supplierId!, signal),
    enabled: enabled && Boolean(supplierId),
  });

  const lines = useMemo(
    () => new Map((stock.data ?? []).map((line) => [`${line.productId}:${line.variantId ?? ""}`, line])),
    [stock.data],
  );

  const items = useMemo<Item[]>(
    () =>
      (products.data ?? [])
        .filter((product) => product.active !== false)
        .flatMap((product) => {
          const choosable = new Set(choosableVariants(product).map((v) => v.id));
          // A variant already tagged stays listed even if it would not be offered afresh, so it can be unticked.
          const variants = product.variants.filter((v) => choosable.has(v.id) || lines.has(`${product.id}:${v.id}`));
          return (variants.length ? variants : [null]).map((variant) => ({
            key: `${product.id}:${variant?.id ?? ""}`,
            productId: product.id,
            variantId: variant?.id ?? null,
            name: product.name,
            variant: variant && !(variant.isDefault && !variant.hasAttributes) ? variant.name : null,
            sku: variant?.sku || product.sku,
            image: skuImage(product, variant?.id),
          }));
        }),
    [products.data, lines],
  );

  const choiceOf = (key: string) => edits[key] ?? savedChoice(lines.get(key));
  const change = (key: string, patch: Partial<Choice>) =>
    setEdits((current) => ({ ...current, [key]: { ...(current[key] ?? savedChoice(lines.get(key))), ...patch } }));

  const toSave: SetSupplierStockRequest[] = [];
  const toRemove: Item[] = [];
  let invalid: Item | null = null;
  for (const item of items) {
    const choice = edits[item.key];
    if (!choice) continue;
    const line = lines.get(item.key);
    if (!choice.checked) {
      if (line) toRemove.push(item);
      continue;
    }
    const quantity = choice.quantity.trim();
    const rate = choice.rate.trim();
    if (!/^\d*$/.test(quantity) || !/^(\d+(\.\d{1,2})?)?$/.test(rate)) invalid ??= item;
    const before = savedChoice(line);
    if (!line || (quantity || "0") !== before.quantity || (rate && rate !== before.rate)) {
      toSave.push({
        productId: item.productId,
        variantId: item.variantId ?? undefined,
        quantity: Number(quantity || 0),
        rate: rate ? Number(rate) : undefined,
      });
    }
  }
  return {
    items,
    choiceOf,
    change,
    loading: products.isLoading || stock.isLoading,
    failed: products.isError || stock.isError,
    changed: toSave.length + toRemove.length > 0,
    chosen: items.filter((item) => choiceOf(item.key).checked).length,
    removing: toRemove.length,
    /** Why it cannot be saved as it is, or null. */
    problem: invalid
      ? `Check the quantity and rate of ${invalid.name} (${invalid.sku}).`
      : toSave.length > MAX_LINES
        ? `Save at most ${MAX_LINES} products at once.`
        : null,
    async save(id: string) {
      if (toSave.length) await setSupplierStockBulk(id, toSave);
      for (const item of toRemove) await removeSupplierStock(id, item.productId, item.variantId);
    },
  };
}

export function SupplierProductsList({ picks }: { picks: ReturnType<typeof useSupplierProducts> }) {
  const { items, choiceOf, change, loading, failed, chosen, removing } = picks;
  const [search, setSearch] = useState("");
  const [onlyChosen, setOnlyChosen] = useState(false);

  const term = search.trim().toLowerCase();
  const shown = items.filter(
    (item) =>
      (!onlyChosen || choiceOf(item.key).checked) &&
      (!term || `${item.name} ${item.variant ?? ""} ${item.sku}`.toLowerCase().includes(term)),
  );

  return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product, variant or SKU"
              aria-label="Search products"
              className="pl-8"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={onlyChosen}
              onChange={(event) => setOnlyChosen(event.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            Tagged only
          </label>
        </div>
        <p className="text-xs text-muted-foreground tabular" aria-live="polite">
          Tick what they can provide. Quantity and rate are optional. {chosen} tagged
          {removing ? ` · ${removing} to remove` : ""}
        </p>

        {failed ? <Alert tone="error" title="Could not load the products." /> : null}

        <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
          {loading ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Loading…</li> : null}
          {!loading && !shown.length ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">No product matches.</li>
          ) : null}
          {!loading &&
            shown.map((item) => {
              const choice = choiceOf(item.key);
              const label = item.variant ? `${item.name} (${item.variant})` : item.name;
              return (
                <li key={item.key} className={cn("flex flex-wrap items-center gap-3 px-3 py-2", choice.checked && "bg-primary/5")}>
                  <label className="flex min-w-52 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={choice.checked}
                      onChange={(event) => change(item.key, { checked: event.target.checked })}
                      className="size-4 shrink-0 accent-[var(--primary)]"
                    />
                    <SkuThumb src={item.image} className="size-12" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{item.name}</span>
                      {item.variant ? <span className="block text-xs text-muted-foreground">{item.variant}</span> : null}
                      <span className="block font-mono text-[0.7rem] text-muted-foreground">{item.sku}</span>
                    </span>
                  </label>
                  {choice.checked ? (
                    <span className="flex gap-2">
                      <Input
                        value={choice.quantity}
                        onChange={(event) => change(item.key, { quantity: event.target.value })}
                        inputMode="numeric"
                        placeholder="Qty"
                        aria-label={`Quantity of ${label}`}
                        className="tabular h-8 w-20"
                      />
                      <Input
                        value={choice.rate}
                        onChange={(event) => change(item.key, { rate: event.target.value })}
                        inputMode="decimal"
                        placeholder="Rate ₹"
                        aria-label={`Rate of ${label}`}
                        className="tabular h-8 w-24"
                      />
                    </span>
                  ) : null}
                </li>
              );
            })}
        </ul>
      </div>
  );
}
