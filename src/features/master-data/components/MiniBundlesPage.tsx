"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listBundleOccasions, masterDataKeys } from "@/features/master-data/api";
import { AlertTriangle, Boxes, Eye, EyeOff, Info, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  deleteMiniBundle,
  listMiniBundles,
  miniBundleKeys,
  setMiniBundleActive,
  type MiniBundle,
} from "@/features/master-data/api/miniBundles";
import { MiniBundleCover } from "@/features/master-data/components/MiniBundleCover";
import { MiniBundleDetailsDialog } from "@/features/master-data/components/MiniBundleDetailsDialog";
import { MiniBundleDialog } from "@/features/master-data/components/MiniBundleDialog";
import { MediaThumb } from "@/features/master-data/components/MediaThumb";
import { DEFAULT_SORT, SortSelect, sortItems, type SortKey } from "@/features/master-data/sorting";
import { useProductMedia } from "@/features/master-data/useProductMedia";
import { quantityLabel } from "@/features/master-data/storefront";
import { useCan } from "@/features/auth";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

type StatusFilter = "all" | "active" | "inactive" | "unavailable";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "unavailable", label: "Unavailable" },
];

/** How many of a set's products the card names before "+N more". */
const PREVIEW_ITEMS = 3;

const GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

const rupees = (amount: number) => formatMoney({ amount, currency: "INR" });

const itemName = (item: { productName: string; variantName: string | null }) =>
  item.variantName ? `${item.productName} (${item.variantName})` : item.productName;

function matches(miniBundle: MiniBundle, term: string): boolean {
  return [
    miniBundle.name,
    miniBundle.sku,
    miniBundle.categoryName,
    miniBundle.subCategoryName,
    ...miniBundle.items.flatMap((item) => [item.productName, item.productSku]),
  ]
    .join(" ")
    .toLowerCase()
    .includes(term);
}

function hasStatus(miniBundle: MiniBundle, status: StatusFilter): boolean {
  if (status === "active") return miniBundle.active;
  if (status === "inactive") return !miniBundle.active;
  if (status === "unavailable") return miniBundle.unavailableReasons.length > 0;
  return true;
}

/** The Mini Bundles of the Bundle module: list, add, edit, switch on and off, delete. */
export function MiniBundlesPage() {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const canAdd = useCan("BUNDLE_ADD");
  const canEdit = useCan("BUNDLE_EDIT");
  const canDelete = useCan("BUNDLE_DELETE");
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<MiniBundle | null>(null);
  const [editing, setEditing] = useState<MiniBundle | null>(null);
  const [switching, setSwitching] = useState<MiniBundle | null>(null);
  const [removing, setRemoving] = useState<MiniBundle | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>(DEFAULT_SORT);
  const [occasionIds, setOccasionIds] = useState<string[]>([]);
  const term = useDeferredValue(search).trim().toLowerCase();
  const productMedia = useProductMedia();

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: miniBundleKeys.all,
    queryFn: ({ signal }) => listMiniBundles(signal),
  });

  // A Mini Bundle keeps its occasions by id; the names are the ones bundles use.
  const allOccasions = useQuery({
    queryKey: masterDataKeys.bundleOccasions,
    queryFn: ({ signal }) => listBundleOccasions(signal),
  });
  const occasionsById = useMemo(
    () => new Map((allOccasions.data ?? []).map((occasion) => [occasion.id, occasion])),
    [allOccasions.data],
  );
  // The chips offer the occasions Mini Bundles are really filed under, each with its count.
  const occasions = useMemo(
    () =>
      [...occasionsById.values()]
        .map((occasion) => ({
          id: occasion.id,
          name: occasion.name,
          count: (data ?? []).filter((miniBundle) => miniBundle.occasionIds.includes(occasion.id)).length,
        }))
        .filter((occasion) => occasion.count > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data, occasionsById],
  );

  const visible = useMemo(
    () =>
      sortItems(
        (data ?? []).filter(
          (miniBundle) =>
            hasStatus(miniBundle, status) &&
            (occasionIds.length === 0 || miniBundle.occasionIds.some((id) => occasionIds.includes(id))) &&
            (!term || matches(miniBundle, term)),
        ),
        sort,
        {
          id: (miniBundle) => miniBundle.id,
          name: (miniBundle) => miniBundle.name,
          price: (miniBundle) => ({ amount: miniBundle.discountedPrice, currency: "INR" }),
        },
      ),
    [data, status, term, sort, occasionIds],
  );

  const filtering = search.trim() !== "" || status !== "all" || occasionIds.length > 0;
  const clearFilters = () => {
    setSearch("");
    setStatus("all");
    setOccasionIds([]);
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: miniBundleKeys.all });

  return (
    <div className="space-y-4">
      <BackButton fallback="/master-data/bundles" label="Bundles" />
      <PageHeader
        title="Mini Bundles"
        description="Ready-made sets of your products, sold as one item in the product list. They hold no stock of their own."
        actions={
          canAdd ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New Mini Bundle
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, SKU, category or product"
            aria-label="Search Mini Bundles"
            className="h-9 w-full rounded-md border border-border bg-background pr-3 pl-8 text-sm outline-none transition-colors hover:border-primary/40 focus:border-primary focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </div>
        <div role="group" aria-label="Status" className="inline-flex flex-wrap rounded-md border border-border bg-card p-0.5">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatus(option.value)}
              aria-pressed={status === option.value}
              className={cn(
                "h-8 rounded px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                status === option.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <SortSelect value={sort} onChange={setSort} />
        <p className="text-xs text-muted-foreground tabular" aria-live="polite">
          {isPending ? "Loading…" : `${visible.length} of ${data?.length ?? 0} Mini Bundles`}
        </p>
        {filtering && occasions.length === 0 ? (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded px-1 text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {occasions.length > 0 ? (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Occasions">
          {occasions.map((occasion) => {
            const on = occasionIds.includes(occasion.id);
            return (
              <button
                key={occasion.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setOccasionIds((current) => (on ? current.filter((id) => id !== occasion.id) : [...current, occasion.id]))
                }
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  on
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                {occasion.name}
                <span className="text-[0.7rem] tabular opacity-70">{occasion.count}</span>
              </button>
            );
          })}
          {filtering ? (
            <button
              type="button"
              onClick={clearFilters}
              className="shrink-0 rounded px-2 text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

      {isPending ? (
        <div className={GRID} aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[30rem]" />
          ))}
        </div>
      ) : null}

      {visible.length > 0 ? (
        // Laid out as a bundle's card. Cards in a row stretch to one height, so price and buttons line up.
        <div className={GRID}>
          {visible.map((miniBundle) => {
            const unavailable = miniBundle.unavailableReasons.length > 0;
            const preview = miniBundle.items.slice(0, PREVIEW_ITEMS);
            const more = miniBundle.items.length - preview.length;
            const saving = miniBundle.pricePerSet - miniBundle.discountedPrice;
            const pieces = miniBundle.items.reduce((sum, item) => sum + item.quantity, 0);
            const filedUnder = miniBundle.occasionIds.flatMap((id) => occasionsById.get(id) ?? []);
            return (
              <article
                key={miniBundle.id}
                className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm transition-colors hover:border-primary/50"
              >
                <div className="relative border-b border-border">
                  <MiniBundleCover
                    images={miniBundle.images}
                    alt={miniBundle.name}
                    dimmed={!miniBundle.active}
                    className="aspect-16/10"
                  />
                  <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1.5">
                    {!miniBundle.active ? <Badge className="bg-card/90">Inactive</Badge> : null}
                    {unavailable ? (
                      <Badge variant="outline" className="bg-card/90 text-destructive">
                        Unavailable
                      </Badge>
                    ) : null}
                    {seesMoney && miniBundle.discountPercent > 0 ? (
                      <Badge variant="outline" className="bg-card/90 text-primary">
                        {Number(miniBundle.discountPercent)}% off
                      </Badge>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    <h3 className="line-clamp-2 text-base leading-snug font-semibold" title={miniBundle.name}>
                      {miniBundle.name}
                    </h3>
                    <p className="font-mono text-xs text-muted-foreground">{miniBundle.sku}</p>
                    {miniBundle.tagline ? (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{miniBundle.tagline}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md bg-muted px-2 py-1">
                      {pieces} piece{pieces === 1 ? "" : "s"}
                    </span>
                    <span className="rounded-md bg-muted px-2 py-1">
                      {miniBundle.categoryName} / {miniBundle.subCategoryName}
                    </span>
                  </div>

                  {filedUnder.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {filedUnder.map((occasion) => (
                        <Badge
                          key={occasion.id}
                          className={occasion.active ? undefined : "opacity-60"}
                          title={occasion.active ? undefined : "Hidden on the storefront"}
                        >
                          {occasion.name}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  {unavailable ? (
                    <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 text-xs">
                      <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                      <ul className="space-y-0.5">
                        {miniBundle.unavailableReasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="rounded-lg border border-border bg-background p-2.5">
                    <p className="mb-1.5 text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      What&apos;s inside
                    </p>
                    <ul className="space-y-1.5">
                      {preview.map((item) => {
                        const off = !item.productActive || !item.variantActive;
                        return (
                          <li
                            key={`${item.productId}:${item.variantId}`}
                            className={cn("flex items-center gap-2 text-xs", off && "text-destructive")}
                          >
                            <MediaThumb media={productMedia.get(item.productId)} className="size-6 rounded-full" />
                            <span className="min-w-0 flex-1 truncate" title={itemName(item)}>
                              {itemName(item)}
                            </span>
                            <span className="shrink-0 text-muted-foreground tabular">
                              {quantityLabel(item.quantity, item.rateType)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {more > 0 ? (
                      <button
                        type="button"
                        onClick={() => setViewing(miniBundle)}
                        className="mt-1.5 rounded text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        +{more} more
                      </button>
                    ) : null}
                  </div>

                  <div className={seesMoney ? "mt-auto" : "hidden"}>
                    <p className="text-xs text-muted-foreground">Price per set per day</p>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-lg font-semibold text-primary tabular">{rupees(miniBundle.discountedPrice)}</span>
                      {saving > 0 ? (
                        <span className="text-sm text-muted-foreground line-through tabular">{rupees(miniBundle.pricePerSet)}</span>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 border-t border-border px-2 py-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setViewing(miniBundle)}
                    aria-haspopup="dialog"
                    aria-label={`View details of ${miniBundle.name}`}
                  >
                    <Info />
                    Details
                  </Button>
                  <div className="flex gap-1">
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setEditing(miniBundle)}
                        aria-label={`Edit ${miniBundle.name}`}
                        title="Edit"
                      >
                        <Pencil />
                      </Button>
                    ) : null}
                    {(miniBundle.active ? canDelete : canEdit) ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSwitching(miniBundle)}
                        aria-label={`${miniBundle.active ? "Deactivate" : "Activate"} ${miniBundle.name}`}
                        title={miniBundle.active ? "Deactivate" : "Activate"}
                      >
                        {miniBundle.active ? <EyeOff /> : <Eye />}
                      </Button>
                    ) : null}
                    {canDelete ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setRemoving(miniBundle)}
                        aria-label={`Delete ${miniBundle.name}`}
                        title="Delete"
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {isError || (!isPending && visible.length === 0) ? (
        <Card>
          {isError ? (
            <EmptyState
              title="Could not load Mini Bundles"
              description={error instanceof Error ? error.message : undefined}
              action={
                <Button variant="outline" onClick={() => refetch()}>
                  Try again
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Boxes />}
              title={data?.length ? "No Mini Bundles match those filters" : "No Mini Bundles yet"}
              description={
                data?.length
                  ? "Try a different search or status."
                  : "Group products you already have, such as pillars and a stage, into one ready-made set."
              }
              action={
                data?.length ? (
                  <Button variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : canAdd ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus />
                    New Mini Bundle
                  </Button>
                ) : null
              }
            />
          )}
        </Card>
      ) : null}

      {viewing ? (
        <MiniBundleDetailsDialog
          miniBundle={viewing}
          productMedia={productMedia}
          onClose={() => setViewing(null)}
          onEdit={
            canEdit
              ? () => {
                  setEditing(viewing);
                  setViewing(null);
                }
              : undefined
          }
        />
      ) : null}
      {creating ? <MiniBundleDialog onClose={() => setCreating(false)} /> : null}
      {editing ? <MiniBundleDialog existing={editing} onClose={() => setEditing(null)} /> : null}
      {switching ? (
        <ConfirmDialog
          title={`${switching.active ? "Deactivate" : "Activate"} ${switching.name}?`}
          description={
            switching.active
              ? "It stays on record but is not offered. Nothing already quoted or ordered is affected."
              : "It can be offered again, as long as nothing else makes it unavailable."
          }
          confirmLabel={switching.active ? "Deactivate" : "Activate"}
          destructive={switching.active}
          fallbackError="Could not change the Mini Bundle."
          action={() => setMiniBundleActive(switching.id, !switching.active)}
          onDone={() => {
            refresh();
            setSwitching(null);
          }}
          onClose={() => setSwitching(null)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`Delete ${removing.name}?`}
          description="The products in it are not affected."
          confirmLabel="Delete Mini Bundle"
          fallbackError="Could not delete the Mini Bundle."
          action={() => deleteMiniBundle(removing.id)}
          onDone={() => {
            refresh();
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
