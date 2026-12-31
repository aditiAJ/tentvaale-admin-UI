"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getProduct, listProducts, masterDataKeys } from "@/features/master-data/api";
import { choosableVariants } from "@/features/master-data/variants";
import { createInfraItem, infraKeys, updateInfraItem } from "@/features/infra/api";
import {
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  PROFILES,
  buildSpec,
  feetText,
  fieldsFor,
  profileLabel,
  type InfraItemType,
  type SpecDraft,
  type SpecField,
} from "@/features/infra/items";
import type { InfraItem } from "@/features/infra/types";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";

const FORM_ID = "infra-item-form";

function draftOf(item?: InfraItem): SpecDraft {
  return {
    itemType: item?.itemType ?? "PILLAR",
    heightFt: feetText(item?.heightFt),
    lengthFt: feetText(item?.lengthFt),
    widthFt: feetText(item?.widthFt),
    profile: item?.profile ?? "",
    interlocking: item?.interlocking ?? true,
    legsEach: item?.legsEach?.toString() ?? "",
    hframesEach: item?.hframesEach?.toString() ?? "",
    diameterFt: feetText(item?.diameterFt),
    arcsPerCircle: item?.arcsPerCircle?.toString() ?? "",
  };
}

const FEET_LABELS: Partial<Record<SpecField, string>> = {
  heightFt: "Height (ft)",
  diameterFt: "Circle diameter (ft)",
  legsEach: "Legs per platform",
  hframesEach: "H-frames per platform",
  arcsPerCircle: "Arcs per circle",
};

/**
 * Says what a product (or one of its variants) is to the calculators: its type and the sizes that matter for it. The
 * product keeps working everywhere else exactly as before.
 */
export function InfraItemDialog({ existing, onClose }: { existing?: InfraItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState(existing ? String(existing.productId) : "");
  const [variantId, setVariantId] = useState(existing?.variantId ? String(existing.variantId) : "");
  const [draft, setDraft] = useState<SpecDraft>(() => draftOf(existing));
  const [errors, setErrors] = useState<Partial<Record<SpecField | "productId" | "variantId", string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const listed = products.data?.find((p) => p.id === productId);
  // A list row may not carry its variants, so a product that has some is loaded on its own.
  const full = useQuery({
    queryKey: ["infra", "product", productId],
    queryFn: ({ signal }) => getProduct(productId, signal),
    enabled: Boolean(listed?.hasVariants),
  });
  const needsVariant = Boolean(listed?.hasVariants);
  const variants = full.data ? choosableVariants(full.data, variantId || undefined) : [];

  const productOptions = useMemo<SearchSelectOption[]>(
    () =>
      (products.data ?? []).map((p) => ({
        value: p.id,
        label: p.name,
        hint: p.sku,
        keywords: [p.sku, p.genericName ?? ""].join(" "),
      })),
    [products.data],
  );

  const set = <K extends keyof SpecDraft>(key: K, value: SpecDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const fields = fieldsFor(draft.itemType, draft.interlocking);

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof createInfraItem>[0]) =>
      existing ? updateInfraItem(existing.id, input) : createInfraItem(input),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: infraKeys.items });
      toast.success(existing ? `${saved.sizeLabel} saved` : `${saved.sizeLabel} added`);
      onClose();
    },
    onError: (error) => setFormError(error instanceof ApiError ? error.message : "Could not save the item."),
  });

  function submit() {
    setFormError(null);
    const next: typeof errors = {};
    if (!productId) next.productId = "Choose a product";
    if (needsVariant && !variantId) next.variantId = "Choose the variant this is";
    const built = buildSpec(draft);
    if ("errors" in built) Object.assign(next, built.errors);
    setErrors(next);
    if (Object.keys(next).length || "errors" in built) return;
    mutation.mutate({
      ...built.body,
      productId: Number(productId),
      variantId: needsVariant && variantId ? Number(variantId) : undefined,
    });
  }

  const feetInput = (field: "heightFt" | "lengthFt" | "widthFt" | "diameterFt", label: string, whenEmpty?: string) => (
    <Field key={field} label={label} required={!whenEmpty} error={errors[field]} hint={whenEmpty}>
      {(props) => (
        <Input {...props} inputMode="decimal" value={draft[field]} onChange={(e) => set(field, e.target.value)} placeholder="12" />
      )}
    </Field>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "Edit infra item" : "New infra item"}
      description="Choose the product, then say what it is to the calculators. Stock stays where it is kept today."
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Add item"}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {formError ? <Alert tone="error" title={formError} /> : null}
        <Field label="Product" required error={errors.productId}>
          {(props) => (
            <SearchSelect
              id={props.id}
              aria-invalid={props["aria-invalid"]}
              value={productId}
              onChange={(value) => {
                setProductId(value);
                setVariantId("");
              }}
              options={productOptions}
              placeholder={products.isPending ? "Loading catalogue" : "Search name or SKU"}
              disabled={products.isPending}
            />
          )}
        </Field>
        {needsVariant ? (
          <Field label="Variant" required error={errors.variantId} hint="Each size is its own item: add one per variant.">
            {(props) => (
              <Select {...props} value={variantId} onChange={(e) => setVariantId(e.target.value)} disabled={full.isPending}>
                <option value="">{full.isPending ? "Loading variants" : "Choose a variant"}</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        <Field
          label="What it is"
          required
          hint={draft.itemType === "FABRIC" ? "The cloth of a panelling or of a mandap's ceilings. Its product must be charged per running ft, or per sq ft for ceilings only." : undefined}
        >
          {(props) => (
            <Select {...props} value={draft.itemType} onChange={(e) => set("itemType", e.target.value as InfraItemType)}>
              {ITEM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ITEM_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((field) => {
            if (field === "heightFt" || field === "diameterFt") return feetInput(field, FEET_LABELS[field]!);
            if (field === "lengthFt" && draft.itemType === "BARRICADE")
              return feetInput(field, "Length of one barricade (ft)", "Empty: the product's own length");
            if (field === "lengthFt") return feetInput(field, draft.itemType === "PLATFORM" ? "Long side (ft)" : "Length (ft)");
            if (field === "widthFt" && draft.itemType === "FABRIC")
              return feetInput(field, "Roll width (ft)", "Only to cover ceilings with cloth kept in running feet");
            if (field === "widthFt") return feetInput(field, "Short side (ft)");
            if (field === "profile")
              return (
                <Field key={field} label="Profile" required error={errors.profile}>
                  {(props) => (
                    <Select {...props} value={draft.profile} onChange={(e) => set("profile", e.target.value)}>
                      <option value="">Choose</option>
                      {PROFILES.map((p) => (
                        <option key={p} value={p}>
                          {profileLabel(p)}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              );
            if (field === "interlocking")
              return (
                <label key={field} className="flex items-start gap-2 self-end pb-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[var(--primary)]"
                    checked={draft.interlocking}
                    onChange={(e) => set("interlocking", e.target.checked)}
                  />
                  <span>
                    <span className="font-medium">Interlocking</span>
                    <span className="block text-xs text-muted-foreground">
                      Neighbouring platforms share their supports. Untick for a platform that stands on its own legs.
                    </span>
                  </span>
                </label>
              );
            return (
              <Field
                key={field}
                label={FEET_LABELS[field]!}
                required={field !== "hframesEach"}
                error={errors[field]}
                hint={field === "hframesEach" ? "Leave empty if it never stands on H-frames" : undefined}
              >
                {(props) => (
                  <Input {...props} inputMode="numeric" value={draft[field]} onChange={(e) => set(field, e.target.value)} />
                )}
              </Field>
            );
          })}
        </div>
      </form>
    </Dialog>
  );
}
