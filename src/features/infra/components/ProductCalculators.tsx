"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import {
  deleteProductCalculator,
  getProductCalculators,
  productCalculatorKeys,
  saveProductCalculator,
} from "@/features/infra/api";
import {
  BEAM_CHOICES,
  CALCULATORS,
  GRIDS,
  PRESET_SIZE,
  SUPPORTS,
  TRUSS_CENTRES,
  TRUSS_PROFILES,
  TRUSS_STYLES,
  givenByLine,
  missingSides,
  presetDraft,
  presetSettings,
  presetSummary,
  type CalcKey,
  type PresetDraft,
} from "@/features/infra/calcs";
import type { ProductCalculator, ProductCalculators } from "@/features/infra/types";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";

const FORM_ID = "product-calculator-form";
const labelOf = (calcType: string) => CALCULATORS.find((c) => c.key === calcType)?.label ?? calcType;

interface VariantOption {
  id: string;
  name: string;
}

/** "60 × 120 × 12 ft" from the product's size in feet, or null when it has none. */
function sizeText(size: ProductCalculators["size"]): string | null {
  if (!size) return null;
  const sides = [size.lengthFt, size.widthFt, size.heightFt].map((s) => (s == null ? "?" : String(s)));
  return sides.every((s) => s === "?") ? null : `${sides.join(" × ")} ft`;
}

/**
 * The calculator a product (or each variant) is worked out with on a quotation line (ADR-024): what it is, and the
 * size it will use. The size is the product's own length, width and height; a variant may carry its own.
 */
export function ProductCalculatorsSection({
  productId,
  variants,
  rateType,
}: {
  productId: string;
  variants: VariantOption[];
  /** How it is charged: a panelling's length per running foot and a mandap's size per sq ft are the quotation line's. */
  rateType?: string;
}) {
  const canManage = useCan("INFRA_MANAGE");
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ preset?: ProductCalculator } | null>(null);
  const [removing, setRemoving] = useState<ProductCalculator | null>(null);
  const { data, isPending, isError } = useQuery({
    queryKey: productCalculatorKeys.of(productId),
    queryFn: ({ signal }) => getProductCalculators(productId, signal),
  });

  if (isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (isError || !data) return <Alert tone="error" title="The calculator settings could not be loaded." />;

  const presets = data.presets;
  const size = sizeText(data.size);
  const free = [{ id: "", name: "Product itself" }, ...variants].filter(
    (target) => !presets.some((p) => String(p.variantId ?? "") === target.id),
  );

  return (
    <div className="rounded-xl border border-border bg-background">
      {presets.length === 0 ? (
        <p className="px-3 py-4 text-center text-sm text-muted-foreground">
          No calculator. A quotation line for this product will not offer to work out its materials.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {presets.map((preset) => (
            <li key={preset.id} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
              <Calculator className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {labelOf(preset.calcType)}
                  <span className="font-normal text-muted-foreground"> · {preset.variantName ?? "Product itself"}</span>
                </p>
                <p className="text-xs text-muted-foreground">{presetSummary(preset.calcType, preset.inputs, preset.missing)}</p>
                {preset.missing.length ? (
                  <p className="mt-1 text-xs text-[var(--warning)]">
                    The product has no {missingSides(preset.calcType, preset.missing)}: it will be asked for on the
                    quotation{preset.variantId ? ", or give the variant its own size" : ", or add it to the product"}.
                  </p>
                ) : null}
              </div>
              {canManage ? (
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing({ preset })} aria-label="Change">
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoving(preset)} aria-label="Remove">
                    <Trash2 />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage && free.length ? (
        <div className="border-t border-border px-3 py-2">
          <Button variant="outline" size="sm" onClick={() => setEditing({})}>
            <Plus />
            {presets.length ? "Add for a variant" : "Set up a calculator"}
          </Button>
        </div>
      ) : null}

      {editing ? (
        <ProductCalculatorDialog
          productId={productId}
          productSize={size}
          rateType={rateType}
          preset={editing.preset}
          targets={editing.preset ? [] : free}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title="Remove this calculator?"
          description="Quotation lines will no longer offer to work out its materials. Saved calculations are kept."
          confirmLabel="Remove"
          fallbackError="Could not remove the calculator."
          action={() => deleteProductCalculator(productId, removing.variantId)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: productCalculatorKeys.of(productId) });
            setRemoving(null);
            toast.success("Calculator removed");
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

function ProductCalculatorDialog({
  productId,
  productSize,
  rateType,
  preset,
  targets,
  onClose,
}: {
  productId: string;
  productSize: string | null;
  rateType?: string;
  preset?: ProductCalculator;
  /** Where a new one can go: the product itself and the variants without one. */
  targets: VariantOption[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState(preset ? String(preset.variantId ?? "") : (targets[0]?.id ?? ""));
  const [draft, setDraft] = useState<PresetDraft>(() => presetDraft(preset?.calcType ?? "PLAIN_MANDAP", preset?.settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const forVariant = target !== "";
  const lineGives = givenByLine(draft.calcType, rateType);
  const set = <K extends keyof PresetDraft>(key: K, value: PresetDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const save = useMutation({
    mutationFn: (settings: Record<string, unknown>) =>
      saveProductCalculator(productId, { variantId: forVariant ? Number(target) : null, calcType: draft.calcType, settings }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productCalculatorKeys.of(productId) });
      toast.success("Calculator saved");
      onClose();
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Could not save the calculator."),
  });

  function submit() {
    setFormError(null);
    const built = presetSettings(draft, forVariant);
    if ("errors" in built) {
      setErrors(built.errors);
      return;
    }
    setErrors({});
    save.mutate(built.settings);
  }

  const feet = (key: keyof PresetDraft, label: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      {(props) => (
        <Input {...props} inputMode="decimal" value={String(draft[key] ?? "")} onChange={(e) => set(key, e.target.value as never)} />
      )}
    </Field>
  );
  const choose = (key: keyof PresetDraft, label: string, options: readonly { value: string; label: string }[]) => (
    <Field label={label}>
      {(props) => (
        <Select {...props} value={String(draft[key])} onChange={(e) => set(key, e.target.value as never)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
  const tick = (key: "grouted" | "interlocking", label: string, hint: string) => (
    <label className="flex items-start gap-2 text-sm sm:col-span-2">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-[var(--primary)]"
        checked={draft[key]}
        onChange={(e) => set(key, e.target.checked)}
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={preset ? "Change the calculator" : "Set up a calculator"}
      description="Used when a quotation line for this product works out its materials. The dates come from the quotation."
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : null}
            Save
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="For">
            {(props) => (
              <Select {...props} value={target} onChange={(e) => setTarget(e.target.value)} disabled={Boolean(preset)}>
                {(preset ? [{ id: String(preset.variantId ?? ""), name: preset.variantName ?? "Product itself" }] : targets).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Calculator">
            {(props) => (
              <Select
                {...props}
                value={draft.calcType}
                onChange={(e) => setDraft(presetDraft(e.target.value as CalcKey))}
              >
                {CALCULATORS.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {forVariant ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {PRESET_SIZE[draft.calcType].map((field) =>
              field && !lineGives.includes(field.key) ? (
                <Field key={field.key} label={field.label} error={errors[field.key]} hint="Empty: the product's">
                  {(props) => (
                    <Input
                      {...props}
                      inputMode="decimal"
                      value={draft.size[field.key] ?? ""}
                      onChange={(e) => set("size", { ...draft.size, [field.key]: e.target.value })}
                    />
                  )}
                </Field>
              ) : null,
            )}
          </div>
        ) : (
          <Alert
            tone={productSize || lineGives.length ? "info" : "warning"}
            title={
              lineGives.length
                ? `The ${draft.calcType === "PLAIN_MANDAP" ? "length and width" : "running feet"} come from the quotation line. Pillars are as high as the product, or 12 ft when it has no height.`
                : productSize
                  ? `Size from the product: ${productSize}`
                  : "This product has no length, width or height yet: add them with Edit product, or they are asked for on the quotation."
            }
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {draft.calcType === "PLAIN_MANDAP" ? (
            <>
              {choose("grid", "Grid", GRIDS)}
              {tick("grouted", "Grouted", "Pillars fixed in the ground. Untick for pillars standing on base plates.")}
            </>
          ) : null}
          {draft.calcType === "STAGE" ? (
            <>
              {choose("support", "Stands on", SUPPORTS)}
              {feet("supportHeightFt", "Support height (ft)", "Empty: the stage height")}
              {tick("interlocking", "Interlocking", "Neighbouring platforms share their supports.")}
            </>
          ) : null}
          {draft.calcType === "PANELLING" ? (
            <>
              {choose("beams", "Beams", BEAM_CHOICES)}
              {choose("pillarsBy", "Pillars by", [
                { value: "spacing", label: "Spacing" },
                { value: "count", label: "Number" },
              ])}
              {draft.pillarsBy === "spacing"
                ? feet("spacingFt", "Pillar spacing (ft)", "Empty: asked on the quotation")
                : feet("pillarCount", "Number of pillars", "Empty: asked on the quotation")}
            </>
          ) : null}
          {draft.calcType === "TRUSS" ? (
            <>
              {choose("style", "Style", TRUSS_STYLES)}
              {choose("profile", "Profile", TRUSS_PROFILES)}
              {draft.style === "LEHARIYA" ? choose("centre", "Centre", TRUSS_CENTRES) : null}
              {draft.style === "LEHARIYA" && draft.centre !== "NONE" ? feet("centreHeightFt", "Centre height (ft)") : null}
              {draft.style === "LEHARIYA" && draft.centre === "BOX" ? (
                <>
                  {feet("boxLengthFt", "Box length (ft)")}
                  {feet("boxWidthFt", "Box width (ft)")}
                </>
              ) : null}
            </>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
