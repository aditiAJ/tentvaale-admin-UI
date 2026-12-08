"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { MiniBundle, MiniBundleItem } from "@/features/master-data/api/miniBundles";
import { bundleDiscountTotal, wholeNumber } from "@/features/quotations/miniSets";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

const inr = (amount: number) => formatMoney({ amount, currency: "INR" });

/** A number of sets or days of a saved set: what is typed shows until the box is left; only a whole number counts. */
function CountInput({
  caption,
  label,
  value,
  disabled,
  onChange,
}: {
  caption: string;
  label: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {caption}
      <Input
        value={typed ?? String(value)}
        onChange={(event) => {
          setTyped(event.target.value);
          const number = wholeNumber(event.target.value);
          if (number !== null) onChange(number);
        }}
        onBlur={() => setTyped(null)}
        aria-label={label}
        inputMode="numeric"
        disabled={disabled}
        className="tabular h-8 w-16 text-right"
      />
    </label>
  );
}

/**
 * The heading over the lines of one saved set. A set is one commercial line: its number of sets and days move every item
 * together, and it is removed only as a whole.
 */
export function SavedSetHeader({
  name,
  discountPercent,
  sets,
  days,
  columns,
  disabled,
  removable,
  onSets,
  onDays,
  onRemove,
  stock,
  note,
  options,
  onReplace,
  onSplit,
}: {
  /** What the customer asked about the set. */
  note?: string | null;
  /** The other choices of this Mini Bundle that can be quoted now. */
  options: SetOption[];
  onReplace: (combinationId: string) => void;
  onSplit: () => void;
  /** The set's stock status. */
  stock?: React.ReactNode;
  name: string;
  discountPercent: number;
  sets: number;
  days: number;
  columns: number;
  disabled: boolean;
  removable: boolean;
  onSets: (sets: number) => void;
  onDays: (days: number) => void;
  onRemove: () => void;
}) {
  return (
    <tr className="border-t border-border bg-muted/40">
      <td colSpan={columns} className="px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-sm font-medium">Mini Bundle: {name}</span>
          {discountPercent ? (
            <span className="text-xs text-muted-foreground">{Number(discountPercent)}% off the set</span>
          ) : null}
          <CountInput caption="Sets" label={`Sets of ${name}`} value={sets} disabled={disabled} onChange={onSets} />
          <CountInput caption="Days" label={`Days for ${name}`} value={days} disabled={disabled} onChange={onDays} />
          {stock}
          {options.length ? (
            <Select
              value=""
              onChange={(event) => onReplace(event.target.value)}
              aria-label={`Replace ${name} with another combination`}
              disabled={disabled}
              className="ml-auto h-8 w-auto text-xs"
            >
              <option value="" disabled>
                Replace with…
              </option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={options.length ? undefined : "ml-auto"}
            disabled={disabled}
            title="Quote the same products on their own, at normal rates without the set's discount"
            onClick={onSplit}
          >
            Split into single products
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || !removable}
            title={removable ? undefined : "A quotation needs at least one line"}
            onClick={onRemove}
          >
            <Trash2 />
            Remove set
          </Button>
        </div>
        {note ? <CustomerNote note={note} /> : null}
      </td>
    </tr>
  );
}

/** What the customer asked, made to stand out for whoever prices the set. */
export function CustomerNote({ note }: { note: string }) {
  return (
    <p className="mt-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-foreground">
      <span className="font-semibold">Customer asks:</span> {note}
    </p>
  );
}

/** One thing of a Mini Bundle that can be quoted: its full set ("") or a combination. */
export interface SetOption {
  id: string;
  name: string;
  discountPercent: number;
  items: MiniBundleItem[];
}

/** What of a Mini Bundle can be quoted now, the full set first. */
export function optionsOf(bundle: MiniBundle | undefined): SetOption[] {
  if (!bundle || !bundle.active) return [];
  const full =
    bundle.unavailableReasons.length === 0
      ? [{ id: "", name: "Full set", discountPercent: bundle.discountPercent, items: bundle.items }]
      : [];
  return [
    ...full,
    ...bundle.combinations
      .filter((combination) => combination.active && combination.unavailableReasons.length === 0)
      .map((combination) => ({
        id: combination.id,
        name: combination.name,
        discountPercent: combination.discountPercent,
        // Nothing in a combination can be swapped.
        items: combination.items.map((item) => ({ ...item, swapOptions: [] })),
      })),
  ];
}

const optionOf = (bundle: MiniBundle | undefined, combinationId: string) =>
  optionsOf(bundle).find((option) => option.id === combinationId);

export interface NewSetValues {
  /** "" for the full set. */
  combinationId: string;
  note: string;
  miniBundleId: string;
  sets: string;
  rentalDays: string;
  /** One entry per item, in the Mini Bundle's order: "" for the item itself, else "productId:variantId". */
  swaps: string[];
}

const choiceKey = (choice: { productId: string; variantId: string }) => `${choice.productId}:${choice.variantId}`;

const itemName = (item: { productName: string; variantName: string | null }) =>
  item.variantName ? `${item.productName} (${item.variantName})` : item.productName;

/** The product an item of a new set is quoted as, with the chosen alternative. */
const chosen = (item: MiniBundleItem, key: string) => item.swapOptions.find((swap) => choiceKey(swap) === key) ?? item;

/** What the customer pays per day for a product or variant. */
export type SetRate = (choice: { productId: string; variantId: string; dailyRate: number }) => number;

/** A new set's lines as the estimate adds them up, each before the set's discount. */
export function newSetLines(bundle: MiniBundle | undefined, values: NewSetValues, rate: SetRate, groupId: string) {
  const sets = wholeNumber(values.sets);
  const days = wholeNumber(values.rentalDays);
  const option = optionOf(bundle, values.combinationId);
  if (!option || sets === null || days === null) return [];
  return option.items.map((item, index) => ({
    groupId,
    percent: option.discountPercent,
    amount: rate(chosen(item, values.swaps[index] ?? "")) * item.quantity * sets * days,
  }));
}

/** What a new set would take from stock, one entry per item with the chosen alternative; empty until it can be checked. */
export function newSetStockLines(bundle: MiniBundle | undefined, values: NewSetValues) {
  const sets = wholeNumber(values.sets);
  const days = wholeNumber(values.rentalDays);
  const option = optionOf(bundle, values.combinationId);
  if (!option || sets === null || days === null) return [];
  return option.items.map((item, index) => {
    const used = chosen(item, values.swaps[index] ?? "");
    return {
      name: itemName(used),
      productId: used.productId,
      variantId: used.variantId,
      quantity: item.quantity * sets,
      rentalDays: days,
    };
  });
}

/** The alternatives chosen on a new set, as the server takes them. */
export function swapsOf(bundle: MiniBundle, values: { swaps: string[]; combinationId: string }) {
  return (optionOf(bundle, values.combinationId)?.items ?? []).flatMap((item, index) => {
    const swap = item.swapOptions.find((option) => choiceKey(option) === values.swaps[index]);
    return swap
      ? [{ productId: item.productId, variantId: item.variantId, toProductId: swap.productId, toVariantId: swap.variantId }]
      : [];
  });
}

/** A set being added: its number of sets and days, and any item to be quoted as an offered alternative. */
export function NewSetCard({
  bundle,
  values,
  rate,
  disabled,
  errors,
  onChange,
  onRemove,
  removable,
  stock,
}: {
  /** The set's stock status. */
  stock?: React.ReactNode;
  /** Undefined while the list loads, or if it can no longer be quoted. */
  bundle: MiniBundle | undefined;
  values: NewSetValues;
  rate: SetRate;
  disabled: boolean;
  errors?: { sets?: string; rentalDays?: string };
  onChange: (values: NewSetValues) => void;
  onRemove: () => void;
  removable: boolean;
}) {
  const name = bundle?.name ?? "Mini Bundle";
  const lines = newSetLines(bundle, values, rate, "new");
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  const discount = bundleDiscountTotal(lines);
  const sets = wholeNumber(values.sets) ?? 1;
  const options = optionsOf(bundle);
  const option = options.find((candidate) => candidate.id === values.combinationId);
  const items = option?.items ?? [];

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" role="group" aria-label={`New set of ${name}`}>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-40 flex-1">
          <p className="text-sm font-medium">Mini Bundle: {name}</p>
          {options.length > 1 || (options.length === 1 && options[0].id) ? (
            <Select
              value={values.combinationId}
              onChange={(event) => onChange({ ...values, combinationId: event.target.value, swaps: [] })}
              aria-label={`Combination of the new ${name}`}
              disabled={disabled}
              className="my-1 h-8 w-auto min-w-44 text-sm"
            >
              {options.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </Select>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {option?.discountPercent ? `${Number(option.discountPercent)}% off the set` : ""}
          </p>
          <div className="mt-1.5 max-w-xs">{stock}</div>
        </div>
        {(["sets", "rentalDays"] as const).map((key) => (
          <label key={key} className="flex flex-col gap-1 text-xs text-muted-foreground">
            {key === "sets" ? "Sets" : "Days"}
            <Input
              value={values[key]}
              onChange={(event) => onChange({ ...values, [key]: event.target.value })}
              aria-label={`${key === "sets" ? "Sets" : "Days"} of the new ${name}`}
              aria-invalid={Boolean(errors?.[key])}
              inputMode="numeric"
              disabled={disabled}
              className="tabular h-8 w-20 text-right"
            />
            {errors?.[key] ? <span className="text-destructive">{errors[key]}</span> : null}
          </label>
        ))}
        <div className="min-w-36 text-right">
          <p className="tabular text-sm font-medium">{lines.length ? inr(total) : "—"}</p>
          {discount > 0 ? <p className="tabular text-xs text-muted-foreground">less {inr(discount)}</p> : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled || !removable}
          onClick={onRemove}
          aria-label={`Remove the new ${name}`}
          title={removable ? "Remove set" : "A quotation needs at least one line"}
        >
          <Trash2 />
        </Button>
      </div>
      <ul className="space-y-1.5">
        {items.map((item, index) => {
          const key = values.swaps[index] ?? "";
          const current = chosen(item, key);
          const offered = item.swapOptions.filter((swap) => swap.available);
          return (
            <li key={`${item.productId}:${item.variantId}`} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="tabular w-16 text-right text-muted-foreground">{item.quantity * sets} ×</span>
              {offered.length ? (
                <Select
                  value={key}
                  onChange={(event) => {
                    const swaps = items.map((_, position) => values.swaps[position] ?? "");
                    swaps[index] = event.target.value;
                    onChange({ ...values, swaps });
                  }}
                  aria-label={`Choice for ${itemName(item)}`}
                  disabled={disabled}
                  className="h-8 w-auto min-w-56 text-sm"
                >
                  <option value="">{itemName(item)}</option>
                  {offered.map((swap) => {
                    // What choosing it changes: the difference for one set for one day.
                    const change = (rate(swap) - rate(item)) * item.quantity;
                    return (
                      <option key={choiceKey(swap)} value={choiceKey(swap)}>
                        {itemName(swap)}
                        {change ? ` (${change > 0 ? "+" : "−"}${inr(Math.abs(change))} per set per day)` : ""}
                      </option>
                    );
                  })}
                </Select>
              ) : (
                <span>{itemName(item)}</span>
              )}
              <span className="tabular text-xs text-muted-foreground">{inr(rate(current))} per day</span>
            </li>
          );
        })}
      </ul>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Customer requirements
        <Input
          value={values.note}
          onChange={(event) => onChange({ ...values, note: event.target.value })}
          aria-label={`Customer requirements for the new ${name}`}
          maxLength={1000}
          placeholder="Optional. Changes nothing in the set or its price."
          disabled={disabled}
          className="h-8 text-sm"
        />
      </label>
    </div>
  );
}
