"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PaintBucket, X } from "lucide-react";
import { toast } from "sonner";
import { finishKey, getProductFinish, saveProductFinish, type ProductFinish } from "@/features/master-data/api/finish";
import { masterDataKeys } from "@/features/master-data/api";
import type { ProductView } from "@/features/master-data/types";
import { useCan } from "@/features/auth";
import { listPaintableStock, repaintKeys } from "@/features/inventory/api/repaints";
import { ColourUpload, type ColourPictureValue } from "@/features/master-data/components/ColourPicture";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/components/ui/search-select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

const FRAME = "max-w-3xl";

/** One product's repaint charge and colours, and how the stock of each warehouse splits into them. */
export function RepaintDialog({
  product,
  need,
  onClose,
}: {
  product: ProductView;
  /** What a quotation asks in one colour; the window says how many are still to repaint. */
  need?: { colourId: number; quantity: number };
  onClose: () => void;
}) {
  const finish = useQuery({
    queryKey: finishKey(product.id),
    queryFn: ({ signal }) => getProductFinish(product.id, signal),
    staleTime: 0,
    retry: false,
  });
  const blocked = finish.data?.finishMode === "FIXED" ? finish.data.notPaintableReason : null;

  if (finish.data && !blocked) {
    // Remounted when the server's counts change, so older numbers never overwrite newer ones.
    return <FinishForm key={JSON.stringify(finish.data.warehouses)} product={product} finish={finish.data} need={need} onClose={onClose} />;
  }
  return (
    <Dialog open onClose={onClose} title={`Repaint · ${product.name}`} className={FRAME}>
      {blocked ? (
        <Alert tone="info" title={blocked} />
      ) : finish.isError ? (
        <Alert tone="error" title={finish.error instanceof Error ? finish.error.message : "Could not load the colours"} />
      ) : (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
    </Dialog>
  );
}

const countKey = (warehouseId: number, colourId: number) => `${warehouseId}:${colourId}`;

/** Swatches for the usual colour names, offered in one click; a name not here is picked by hand. */
const SWATCHES: Record<string, string> = {
  white: "#ffffff", "warm white": "#fbf3e4", ivory: "#fffff0", "ivory white": "#fdfbee", cream: "#fff3d6", beige: "#e3d5b8",
  black: "#1c1c1c", grey: "#8c8f94", gray: "#8c8f94", silver: "#c3c7cc", gold: "#d4af37", "rose gold": "#b76e79", brass: "#b5a642",
  red: "#d22b2b", maroon: "#7b1e2b", pink: "#f08fb0", blush: "#e8b7b4", orange: "#ef7d22", yellow: "#f6c915", mustard: "#d9a521",
  green: "#2e8b57", emerald: "#0f8a5f", "emerald green": "#0f8a5f", blue: "#2563c9", "navy blue": "#1b2a52", purple: "#6f42a8",
  brown: "#7a4e2d", "walnut brown": "#5c4033", natural: "#d2b48c", "natural wood": "#c19a6b",
};

function FinishForm({
  product,
  finish,
  need,
  onClose,
}: {
  product: ProductView;
  finish: ProductFinish;
  need?: { colourId: number; quantity: number };
  onClose: () => void;
}) {
  const canEdit = useCan("PRODUCT_EDIT");
  const canStock = useCan("WAREHOUSE_STOCK") && canEdit;
  const seesStock = useCan("STOCK_VIEW");
  const queryClient = useQueryClient();

  const [rate, setRate] = useState(finish.repaintRate == null ? "" : String(finish.repaintRate));
  const [selected, setSelected] = useState<number[]>(finish.colours.map((c) => c.colourId));
  const [display, setDisplay] = useState<number | null>(finish.displayColourId);
  const [hex, setHex] = useState<Record<number, string>>(() =>
    Object.fromEntries(finish.availableColours.filter((c) => c.hex).map((c) => [c.colourId, c.hex as string])),
  );
  const [pictures, setPictures] = useState<Record<number, ColourPictureValue>>(() =>
    Object.fromEntries(finish.colours.map((c) => [c.colourId, { imageUrl: c.imageUrl ?? "", thumbnailUrl: c.thumbnailUrl ?? "" }])),
  );
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      finish.warehouses.flatMap((w) => w.colours.map((c) => [countKey(w.warehouseId, c.colourId), String(c.quantity)])),
    ),
  );
  // Only to show what is out on rent; the window works without it.
  const onRent = useQuery({
    queryKey: repaintKeys.stock,
    queryFn: ({ signal }) => listPaintableStock(signal),
    enabled: seesStock && finish.finishMode === "PAINTABLE",
    staleTime: 0,
    retry: false,
  });
  const outOf = (warehouseId: number) =>
    onRent.data?.find((p) => String(p.productId) === product.id)?.warehouses.find((w) => w.warehouseId === warehouseId)?.onRent ?? 0;

  // A colour of the product that was since switched off in the Colour list keeps its row.
  const known = [...finish.availableColours, ...finish.colours.filter((c) => !finish.availableColours.some((a) => a.colourId === c.colourId))];
  const chosen = selected.flatMap((id) => known.filter((c) => c.colourId === id));
  const addable = finish.availableColours.filter((c) => !selected.includes(c.colourId));
  const stocked = finish.warehouses.filter((w) => w.quantity > 0);

  const countOf = (w: number, c: number) => Number(counts[countKey(w, c)] || 0);
  const totalOf = (w: number) => chosen.reduce((sum, c) => sum + (countOf(w, c.colourId) || 0), 0);
  const ofColour = (c: number) => stocked.reduce((sum, w) => sum + (countOf(w.warehouseId, c) || 0), 0);
  const stockTotal = stocked.reduce((sum, w) => sum + w.quantity, 0);
  const colouredTotal = stocked.reduce((sum, w) => sum + totalOf(w.warehouseId), 0);
  const uncoloured = stocked.reduce((sum, w) => sum + Math.max(w.quantity - totalOf(w.warehouseId), 0), 0);
  const badCount = stocked.some((w) =>
    chosen.some((c) => !Number.isInteger(countOf(w.warehouseId, c.colourId)) || countOf(w.warehouseId, c.colourId) < 0),
  );
  const over = stocked.find((w) => totalOf(w.warehouseId) > w.quantity);
  const unswatched = chosen.filter((c) => !hex[c.colourId] && SWATCHES[c.name.trim().toLowerCase()]);

  /** What still stops a save, in the order the form reads. */
  const problem = !(Number(rate) > 0)
    ? "Enter the repaint charge per unit."
    : chosen.length === 0
      ? "Add at least one colour."
      : display === null || !selected.includes(display)
        ? "Choose which colour the photos show."
        : badCount
          ? "Quantities must be whole numbers, 0 or more."
          : over
            ? `${over.name} has ${formatCount(over.quantity)} units, so its colours cannot add up to ${formatCount(totalOf(over.warehouseId))}.`
            : null;

  const save = useMutation({
    mutationFn: () =>
      saveProductFinish(product.id, {
        finishMode: "PAINTABLE",
        repaintRate: Number(rate),
        displayColourId: display ?? undefined,
        colours: chosen.map((c) => ({
          colourId: c.colourId,
          hex: hex[c.colourId],
          repaintRate: finish.colours.find((p) => p.colourId === c.colourId)?.repaintRate ?? null,
          imageUrl: pictures[c.colourId]?.imageUrl || undefined,
          thumbnailUrl: pictures[c.colourId]?.thumbnailUrl || undefined,
        })),
        stock: stocked.map((w) => ({
          warehouseId: w.warehouseId,
          colours: chosen.map((c) => ({ colourId: c.colourId, quantity: countOf(w.warehouseId, c.colourId) })),
        })),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(finishKey(product.id), saved);
      queryClient.invalidateQueries({ queryKey: masterDataKeys.products });
      queryClient.invalidateQueries({ queryKey: masterDataKeys.warehouses });
      queryClient.invalidateQueries({ queryKey: repaintKeys.stock });
      toast.success(`${product.name} saved`);
      onClose();
    },
  });

  const needed = need ? chosen.find((c) => c.colourId === need.colourId) : undefined;
  const toRepaint = need && needed ? Math.max(need.quantity - ofColour(need.colourId), 0) : 0;

  const add = (id: number) => {
    setSelected((all) => [...all, id]);
    if (display === null) setDisplay(id);
  };
  const cell = "border-b border-border px-3 py-1.5";

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Repaint · ${product.name}`}
      description={`SKU ${product.sku}`}
      className={FRAME}
      footer={
        <>
          <p role="status" className="mr-auto self-center text-xs text-destructive">
            {problem}
          </p>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            {canEdit ? "Cancel" : "Close"}
          </Button>
          {canEdit ? (
            <Button onClick={() => save.mutate()} disabled={save.isPending || problem !== null}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              Save
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        {save.error ? <Alert tone="error" title={save.error instanceof Error ? save.error.message : "Could not save"} /> : null}

        {need && needed ? (
          <Alert
            tone={toRepaint > 0 ? "warning" : "info"}
            title={
              toRepaint > 0
                ? `${formatCount(need.quantity)} ${needed.name} needed for the quotation. Repaint ${formatCount(toRepaint)}.`
                : `${needed.name} now covers the ${formatCount(need.quantity)} needed. Save to keep it.`
            }
          >
            After painting, add them to {needed.name} and take them off the colour you painted. At dispatch, enter them
            under &quot;Painted earlier&quot;, not as already {needed.name}, or their repaint charge is refunded.
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-stretch gap-3">
          <label className="flex-1 basis-56 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
            <span className="block text-xs font-medium text-muted-foreground">Repaint charge</span>
            <span className="mt-1 flex items-center gap-2">
              <span className="relative block w-32">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">₹</span>
                <Input
                  inputMode="decimal"
                  aria-label="Repaint charge per unit in rupees"
                  value={rate}
                  disabled={!canEdit}
                  onChange={(e) => setRate(e.target.value)}
                  className="tabular h-9 pl-7 font-medium"
                />
              </span>
              <span className="text-xs text-muted-foreground">for each unit repainted</span>
            </span>
          </label>
          <dl className="flex flex-1 basis-72 divide-x divide-border rounded-lg border border-border bg-muted/30">
            {(
              [
                ["Total stock", stockTotal, ""],
                ["With a colour", colouredTotal, over ? "text-destructive" : ""],
                ["No colour set", uncoloured, "text-muted-foreground"],
              ] as const
            ).map(([label, value, tone]) => (
              <div key={label} className="flex-1 px-3 py-2.5">
                <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                <dd className={cn("tabular mt-1 text-xl leading-9 font-semibold", tone)}>{formatCount(value)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <section aria-label="Colours and stock" className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-sm font-semibold">
              Colours <span className="font-normal text-muted-foreground">({chosen.length})</span>
            </h3>
            {canEdit && unswatched.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                title="Sets the swatch customers see, from each colour's name. You can change any of them."
                onClick={() => setHex((all) => ({ ...all, ...Object.fromEntries(unswatched.map((c) => [c.colourId, SWATCHES[c.name.trim().toLowerCase()]])) }))}
              >
                <PaintBucket />
                Fill swatches by name
              </Button>
            ) : null}
            {canEdit ? (
              <SearchSelect
                value=""
                onChange={(value) => (value ? add(Number(value)) : undefined)}
                options={addable.map((c) => ({ value: String(c.colourId), label: c.name }))}
                placeholder={addable.length ? "Add a colour" : "All colours added"}
                disabled={addable.length === 0}
                className="w-52"
                aria-label="Add a colour"
              />
            ) : null}
          </div>

          {chosen.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              No colours yet. Add the colours this product can be painted.
            </p>
          ) : (
            <div className="max-h-[46vh] overflow-auto rounded-lg border border-border">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-10 bg-card">
                  <tr className="align-bottom">
                    <th scope="col" className={cn(cell, "text-left text-xs font-medium text-muted-foreground")}>Colour</th>
                    <th scope="col" className={cn(cell, "text-left text-xs font-medium text-muted-foreground")}>Picture</th>
                    {stocked.map((w) => {
                      const used = totalOf(w.warehouseId);
                      const tooMany = used > w.quantity;
                      const out = outOf(w.warehouseId);
                      return (
                        <th key={w.warehouseId} scope="col" className={cn(cell, "min-w-36 text-right font-normal")}>
                          <span className="block text-sm font-medium">{w.name}</span>
                          <span className={cn("tabular block text-xs", tooMany ? "font-medium text-destructive" : "text-muted-foreground")}>
                            {formatCount(used)} of {formatCount(w.quantity)}
                            {out > 0 ? ` · ${formatCount(out)} on rent` : ""}
                          </span>
                          <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                            <span
                              className={cn("block h-full rounded-full transition-[width]", tooMany ? "bg-destructive" : "bg-primary")}
                              style={{ width: `${Math.min((used / w.quantity) * 100, 100)}%` }}
                            />
                          </span>
                        </th>
                      );
                    })}
                    <th scope="col" className={cn(cell, "text-right text-xs font-medium text-muted-foreground")}>Total</th>
                    <th scope="col" className={cn(cell, "text-center text-xs whitespace-nowrap font-medium text-muted-foreground")}>In photos</th>
                    {canEdit ? <th className={cn(cell, "w-10")}><span className="sr-only">Remove</span></th> : null}
                  </tr>
                </thead>
                <tbody>
                  {chosen.map((c) => (
                    <tr key={c.colourId} className="group hover:bg-muted/40">
                      <th scope="row" className={cn(cell, "text-left font-medium")}>
                        <span className="flex items-center gap-2.5">
                          <label
                            title={hex[c.colourId] ? "The swatch customers see. Click to change it." : "No swatch yet. Click to pick one."}
                            className={cn(
                              "relative size-6 shrink-0 rounded-full focus-within:ring-2 focus-within:ring-ring",
                              canEdit && "cursor-pointer",
                              hex[c.colourId] ? "ring-1 ring-foreground/20 ring-inset" : "border border-dashed border-muted-foreground/60",
                            )}
                            style={{ backgroundColor: hex[c.colourId] }}
                          >
                            <input
                              type="color"
                              disabled={!canEdit}
                              aria-label={`Swatch for ${c.name}`}
                              value={(hex[c.colourId] ?? "#999999").toLowerCase()}
                              onChange={(e) => setHex((all) => ({ ...all, [c.colourId]: e.target.value }))}
                              className="absolute inset-0 size-full cursor-[inherit] opacity-0"
                            />
                          </label>
                          <span className="min-w-24 first-letter:uppercase">{c.name}</span>
                        </span>
                      </th>
                      <td className={cell}>
                        <ColourUpload
                          name={c.name}
                          value={pictures[c.colourId] ?? { imageUrl: "", thumbnailUrl: "" }}
                          disabled={!canEdit}
                          onChange={(value) => setPictures((all) => ({ ...all, [c.colourId]: value }))}
                        />
                      </td>
                      {stocked.map((w) => (
                        <td key={w.warehouseId} className={cn(cell, "text-right")}>
                          <Input
                            inputMode="numeric"
                            placeholder="0"
                            disabled={!canStock || !w.active}
                            value={counts[countKey(w.warehouseId, c.colourId)] ?? ""}
                            onChange={(e) => setCounts((all) => ({ ...all, [countKey(w.warehouseId, c.colourId)]: e.target.value }))}
                            onFocus={(e) => e.target.select()}
                            aria-label={`${c.name} in ${w.name}`}
                            aria-invalid={(totalOf(w.warehouseId) > w.quantity && countOf(w.warehouseId, c.colourId) > 0) || undefined}
                            className="tabular ml-auto h-8 w-20 text-right"
                          />
                        </td>
                      ))}
                      <td className={cn(cell, "tabular text-right font-medium")}>{formatCount(ofColour(c.colourId))}</td>
                      <td className={cn(cell, "text-center")}>
                        <input
                          type="radio"
                          name="photo-colour"
                          checked={display === c.colourId}
                          disabled={!canEdit}
                          onChange={() => setDisplay(c.colourId)}
                          aria-label={`The photos show ${c.name}`}
                          className="mx-auto block size-4 accent-[var(--primary)]"
                        />
                      </td>
                      {canEdit ? (
                        <td className={cn(cell, "px-1 text-center")}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground"
                            onClick={() => setSelected((all) => all.filter((id) => id !== c.colourId))}
                            aria-label={`Remove ${c.name}`}
                            title="Remove. Its units then have no colour set."
                          >
                            <X />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
                {stocked.length > 0 ? (
                  <tfoot className="sticky bottom-0 bg-muted text-muted-foreground">
                    <tr>
                      <th scope="row" className="px-3 py-2 text-left text-xs font-medium">No colour set</th>
                      <td />
                      {stocked.map((w) => {
                        const left = w.quantity - totalOf(w.warehouseId);
                        return (
                          <td key={w.warehouseId} className={cn("tabular px-3 py-2 text-right text-sm", left < 0 && "font-medium text-destructive")}>
                            {left < 0 ? `${formatCount(-left)} too many` : formatCount(left)}
                          </td>
                        );
                      })}
                      <td className="tabular px-3 py-2 text-right text-sm">{formatCount(uncoloured)}</td>
                      <td colSpan={canEdit ? 2 : 1} />
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            {stocked.length === 0
              ? "No stock yet. Add it with Edit product, step 1, then split it into colours here."
              : "To change a warehouse's stock, use Edit product, step 1."}
            {canStock ? "" : " You need permission to update stock to change these numbers."}
          </p>
        </section>
      </div>
    </Dialog>
  );
}
