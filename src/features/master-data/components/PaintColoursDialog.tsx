"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { finishKey, getProductFinish, saveProductFinish, type ProductFinish } from "@/features/master-data/api/finish";
import { masterDataKeys } from "@/features/master-data/api";
import type { ProductView } from "@/features/master-data/types";
import { useCan } from "@/features/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";

/** Whether a product can be repainted, in which colours, and how many units of each warehouse are which colour. */
export function PaintColoursDialog({ product, onClose }: { product: ProductView; onClose: () => void }) {
  const finish = useQuery({
    queryKey: finishKey(product.id),
    queryFn: ({ signal }) => getProductFinish(product.id, signal),
    staleTime: 0,
    retry: false,
  });

  if (finish.data) return <FinishForm product={product} finish={finish.data} onClose={onClose} />;

  return (
    <Dialog open onClose={onClose} title={`Paint colours · ${product.name}`}>
      {finish.isError ? (
        <Alert tone="error" title={finish.error instanceof Error ? finish.error.message : "Could not load the colours"} />
      ) : (
        <Skeleton className="h-32 w-full" />
      )}
    </Dialog>
  );
}

const countKey = (warehouseId: number, colourId: number) => `${warehouseId}:${colourId}`;

function FinishForm({ product, finish, onClose }: { product: ProductView; finish: ProductFinish; onClose: () => void }) {
  const canEdit = useCan("PRODUCT_EDIT");
  const canStock = useCan("WAREHOUSE_STOCK");
  const queryClient = useQueryClient();

  const [paintable, setPaintable] = useState(finish.finishMode === "PAINTABLE");
  const [rate, setRate] = useState(finish.repaintRate == null ? "" : String(finish.repaintRate));
  const [selected, setSelected] = useState<number[]>(finish.colours.map((c) => c.colourId));
  const [display, setDisplay] = useState(finish.displayColourId == null ? "" : String(finish.displayColourId));
  const [hex, setHex] = useState<Record<number, string>>(() =>
    Object.fromEntries(finish.availableColours.filter((c) => c.hex).map((c) => [c.colourId, c.hex as string])),
  );
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      finish.warehouses.flatMap((w) => w.colours.map((c) => [countKey(w.warehouseId, c.colourId), String(c.quantity)])),
    ),
  );

  const chosen = finish.availableColours.filter((c) => selected.includes(c.colourId));
  const countOf = (w: number, c: number) => Number(counts[countKey(w, c)] || 0);
  const totalOf = (w: number) => chosen.reduce((sum, c) => sum + (countOf(w, c.colourId) || 0), 0);
  const badCount = finish.warehouses.some((w) =>
    chosen.some((c) => !Number.isInteger(countOf(w.warehouseId, c.colourId)) || countOf(w.warehouseId, c.colourId) < 0),
  );

  /** What still stops a save, in the order the form reads. */
  const problem = !paintable
    ? null
    : !(Number(rate) > 0)
      ? "Enter the repaint charge per unit."
      : chosen.length === 0
        ? "Tick at least one colour."
        : !selected.includes(Number(display))
          ? "Choose which colour the photos show."
          : badCount
            ? "Quantities must be whole numbers, 0 or more."
            : null;

  const save = useMutation({
    mutationFn: () =>
      saveProductFinish(
        product.id,
        paintable
          ? {
              finishMode: "PAINTABLE",
              repaintRate: Number(rate),
              displayColourId: Number(display),
              colours: chosen.map((c) => ({
                colourId: c.colourId,
                hex: hex[c.colourId],
                repaintRate: finish.colours.find((p) => p.colourId === c.colourId)?.repaintRate ?? null,
              })),
              stock: finish.warehouses
                .filter((w) => w.quantity > 0 || totalOf(w.warehouseId) > 0)
                .map((w) => ({
                  warehouseId: w.warehouseId,
                  colours: chosen.map((c) => ({ colourId: c.colourId, quantity: countOf(w.warehouseId, c.colourId) })),
                })),
            }
          : { finishMode: "FIXED" },
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(finishKey(product.id), saved);
      queryClient.invalidateQueries({ queryKey: masterDataKeys.products });
      queryClient.invalidateQueries({ queryKey: masterDataKeys.warehouses });
      toast.success(`${product.name} saved`);
      onClose();
    },
  });

  const blocked = finish.finishMode === "FIXED" ? finish.notPaintableReason : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Paint colours · ${product.name}`}
      description="A paintable product is one stock item that can be repainted. Colours are not variants."
      className="max-w-2xl"
      bodyClassName="max-h-[65vh] overflow-y-auto"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          {canEdit ? (
            <Button onClick={() => save.mutate()} disabled={save.isPending || problem !== null || blocked !== null}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              Save
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        {blocked ? <Alert tone="info" title={blocked} /> : null}
        {save.error ? <Alert tone="error" title={save.error instanceof Error ? save.error.message : "Could not save"} /> : null}

        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-4 accent-[var(--primary)]"
            checked={paintable}
            disabled={!canEdit || blocked !== null}
            onChange={(e) => setPaintable(e.target.checked)}
          />
          This product can be repainted
        </label>

        {!paintable && finish.finishMode === "PAINTABLE" ? (
          <Alert tone="warning" title="Saving removes its palette and colour counts. Stock quantities stay as they are." />
        ) : null}

        {paintable ? (
          <>
            <Field label="Repaint charge per unit (₹)" required>
              {(props) => (
                <Input {...props} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="w-40" />
              )}
            </Field>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Colours it can be painted</legend>
              {finish.availableColours.length === 0 ? (
                <p className="text-sm text-muted-foreground">The Colour list is empty. Add colours to it first.</p>
              ) : (
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {finish.availableColours.map((c) => {
                    const on = selected.includes(c.colourId);
                    return (
                      <li key={c.colourId} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5">
                        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-4 accent-[var(--primary)]"
                            checked={on}
                            onChange={() =>
                              setSelected((all) => (on ? all.filter((id) => id !== c.colourId) : [...all, c.colourId]))
                            }
                          />
                          <span className="truncate">{c.name}</span>
                        </label>
                        {on ? (
                          <input
                            type="color"
                            aria-label={`Swatch for ${c.name}`}
                            title="The swatch customers see"
                            value={(hex[c.colourId] ?? "#999999").toLowerCase()}
                            onChange={(e) => setHex((all) => ({ ...all, [c.colourId]: e.target.value }))}
                            className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent p-0"
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>

            <Field label="Colour shown in the photos" required>
              {(props) => (
                <Select {...props} value={display} onChange={(e) => setDisplay(e.target.value)} className="w-56">
                  <option value="">Choose a colour</option>
                  {chosen.map((c) => (
                    <option key={c.colourId} value={c.colourId}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Stock by colour</legend>
              <p className="text-xs text-muted-foreground">
                Count every unit the warehouse owns, including units out on rent. The total becomes its stock.
                {canStock ? "" : " You need permission to update stock to change these numbers."}
              </p>
              {finish.warehouses.map((w) => (
                <div key={w.warehouseId} className="rounded-md border border-border p-2">
                  <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
                    {w.name}
                    <span className="tabular text-xs font-normal text-muted-foreground">
                      owns {formatCount(w.quantity)} now · total below{" "}
                      <strong className={totalOf(w.warehouseId) === w.quantity ? "" : "text-[var(--warning)]"}>
                        {formatCount(totalOf(w.warehouseId))}
                      </strong>
                      {w.placed > 0 ? ` · ${formatCount(w.placed)} placed` : ""}
                    </span>
                  </p>
                  {chosen.length ? (
                    <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {chosen.map((c) => (
                        <label key={c.colourId} className="text-xs text-muted-foreground">
                          {c.name}
                          <Input
                            inputMode="numeric"
                            placeholder="0"
                            disabled={!canStock || !w.active}
                            value={counts[countKey(w.warehouseId, c.colourId)] ?? ""}
                            onChange={(e) =>
                              setCounts((all) => ({ ...all, [countKey(w.warehouseId, c.colourId)]: e.target.value }))
                            }
                            aria-label={`${c.name} in ${w.name}`}
                            className="tabular h-8 text-right"
                          />
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </fieldset>
            {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
