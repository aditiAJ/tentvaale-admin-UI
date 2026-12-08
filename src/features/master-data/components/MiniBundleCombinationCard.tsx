"use client";

import { useState } from "react";
import { useFieldArray, useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { z } from "zod";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { addMiniBundleItem } from "@/features/master-data/miniBundleItems";
import { miniBundlePrice } from "@/features/master-data/miniBundlePrice";
import { choosableVariants } from "@/features/master-data/variants";
import type { ProductView } from "@/features/master-data/types";
import { formatMoney } from "@/lib/money";
import { positiveIntegerField } from "@/lib/forms";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";

export const combinationSchema = z.object({
  /** "" until it is saved. Not "id": the field array keeps that name for itself. */
  savedId: z.string(),
  name: z.string().trim().min(1, "Name the combination").max(100, "Maximum 100 characters"),
  description: z.string().trim().max(500, "Maximum 500 characters"),
  discountPercent: z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "A percentage such as 10 or 12.5")
    .refine((value) => Number(value) <= 90, "At most 90%"),
  active: z.boolean(),
  preselected: z.boolean(),
  items: z
    .array(z.object({ productId: z.string(), variantId: z.string(), quantity: positiveIntegerField("Quantity") }))
    .min(1, "Add at least one product"),
});

/** The part of the Mini Bundle form this card reads and writes. */
export interface CombinationsForm {
  combinations: z.input<typeof combinationSchema>[];
}

interface Props {
  index: number;
  count: number;
  control: Control<CombinationsForm>;
  register: UseFormRegister<CombinationsForm>;
  errors: FieldErrors<CombinationsForm>;
  /** The products that may be added: counted in pieces. */
  options: SearchSelectOption[];
  byId: Map<string, ProductView>;
  describe: { label: (productId: string, variantId: string) => string; rate: (productId: string, variantId: string) => number };
  /** The full set's lines, for starting a combination from it. */
  fullSet: () => { productId: string; variantId: string; quantity: string }[];
  /** The name of an earlier list with exactly the same products and quantities. */
  sameAs?: string;
  onPreselect: (checked: boolean) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  disabled: boolean;
}

/** One combination: its name and discount, and its own products and quantities. */
export function MiniBundleCombinationCard({
  index,
  count,
  control,
  register,
  errors,
  options,
  byId,
  describe,
  fullSet,
  sameAs,
  onPreselect,
  onMove,
  onRemove,
  disabled,
}: Props) {
  const { fields, replace, remove } = useFieldArray({ control, name: `combinations.${index}.items` });
  const values = useWatch({ control, name: `combinations.${index}` });
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [pickError, setPickError] = useState<string | null>(null);

  const product = byId.get(productId);
  const lines = values?.items ?? [];
  const typed = values?.discountPercent.trim() ?? "";
  const price = miniBundlePrice(
    lines.map((line) => ({
      rate: describe.rate(line.productId, line.variantId),
      quantity: /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0,
    })),
    /^\d{1,2}(\.\d{1,2})?$/.test(typed) ? Math.min(Number(typed), 90) : 0,
  );
  const rowErrors = errors.combinations?.[index];

  const add = () => {
    if (!product) return setPickError("Choose a product");
    if (product.hasVariants && !variantId) return setPickError("Choose a variant");
    const amount = positiveIntegerField("Quantity").safeParse(quantity);
    if (!amount.success) return setPickError(amount.error.issues[0]?.message ?? "Enter a quantity");
    const merged = addMiniBundleItem(
      lines.map((line) => ({
        productId: line.productId,
        variantId: line.variantId,
        quantity: /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0,
      })),
      productId,
      amount.data,
      product.hasVariants ? variantId : (product.variants[0]?.id ?? ""),
    );
    replace(merged.map((line) => ({ productId: line.productId, variantId: line.variantId ?? "", quantity: String(line.quantity) })));
    setPickError(null);
    setProductId("");
    setVariantId("");
    setQuantity("1");
  };

  return (
    <section aria-label={`Combination ${index + 1}`} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-start gap-2">
        <Field label="Name" required error={rowErrors?.name?.message} className="min-w-0 flex-1">
          {(props) => <Input {...props} {...register(`combinations.${index}.name`)} placeholder="Basic" />}
        </Field>
        <Field label="Discount (%)" error={rowErrors?.discountPercent?.message} className="w-24">
          {(props) => (
            <Input {...props} {...register(`combinations.${index}.discountPercent`)} inputMode="decimal" placeholder="0" />
          )}
        </Field>
        <div className="mt-5 flex">
          <Button type="button" variant="ghost" size="icon" onClick={() => onMove(index - 1)} disabled={disabled || index === 0} aria-label={`Move combination ${index + 1} up`} title="Move up">
            <ArrowUp />
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={() => onMove(index + 1)} disabled={disabled || index === count - 1} aria-label={`Move combination ${index + 1} down`} title="Move down">
            <ArrowDown />
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={onRemove} disabled={disabled} aria-label={`Remove combination ${index + 1}`} title="Remove">
            <Trash2 />
          </Button>
        </div>
      </div>
      <Field label="Short description" error={rowErrors?.description?.message}>
        {(props) => <Input {...props} {...register(`combinations.${index}.description`)} placeholder="Optional, shown to customers" />}
      </Field>

      <div className="flex flex-wrap items-start gap-2">
        <SearchSelect
          value={productId}
          onChange={(value) => {
            setProductId(value);
            setVariantId("");
            setPickError(null);
          }}
          options={options}
          placeholder="Search a product to add"
          disabled={disabled}
          className="min-w-48 flex-1"
        />
        {product?.hasVariants ? (
          <Select
            aria-label={`Variant for combination ${index + 1}`}
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
            disabled={disabled}
            className="w-44"
          >
            <option value="">Choose a variant</option>
            {choosableVariants(product).map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Input
          aria-label={`Quantity to add to combination ${index + 1}`}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          inputMode="numeric"
          className="w-20"
          disabled={disabled}
        />
        <Button type="button" variant="outline" onClick={add} disabled={disabled}>
          <Plus />
          Add
        </Button>
      </div>
      {pickError ? <p className="text-xs text-destructive">{pickError}</p> : null}

      {fields.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          No products yet.
          <Button type="button" variant="ghost" size="sm" onClick={() => replace(fullSet())} disabled={disabled || fullSet().length === 0}>
            Start from the full set
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {fields.map((field, line) => (
            <li key={field.id} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm">{describe.label(field.productId, field.variantId)}</span>
              <Input
                {...register(`combinations.${index}.items.${line}.quantity`)}
                aria-label={`Quantity of ${describe.label(field.productId, field.variantId)}`}
                aria-invalid={Boolean(rowErrors?.items?.[line]?.quantity)}
                inputMode="numeric"
                className="w-20"
              />
              <Button type="button" variant="ghost" size="icon" onClick={() => remove(line)} disabled={disabled} aria-label={`Remove ${describe.label(field.productId, field.variantId)}`} title="Remove">
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rowErrors?.items?.message || rowErrors?.items?.root?.message ? (
        <p className="text-xs text-destructive">{rowErrors.items.message ?? rowErrors.items.root?.message}</p>
      ) : null}
      {sameAs ? <p className="text-xs text-warning">Same products and quantities as {sameAs}.</p> : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" {...register(`combinations.${index}.active`)} disabled={disabled} />
          On sale
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={values?.preselected ?? false}
            onChange={(event) => onPreselect(event.target.checked)}
            disabled={disabled}
          />
          Picked first on the shop
        </label>
        <p className="ml-auto text-muted-foreground" aria-live="polite">
          Per day{" "}
          <span className="font-semibold text-foreground tabular">{formatMoney({ amount: price.discounted, currency: "INR" })}</span>
          {price.discounted !== price.total ? (
            <span className="ml-2 line-through tabular">{formatMoney({ amount: price.total, currency: "INR" })}</span>
          ) : null}
        </p>
      </div>
    </section>
  );
}
