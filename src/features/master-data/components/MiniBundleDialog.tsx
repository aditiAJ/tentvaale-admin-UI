"use client";

import { useMemo, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  createBundleOccasion,
  listBundleOccasions,
  listCategories,
  listProducts,
  masterDataKeys,
} from "@/features/master-data/api";
import { miniBundleKeys, saveMiniBundle, type MiniBundle } from "@/features/master-data/api/miniBundles";
import { mediaFromUrl } from "@/features/master-data/api/backend";
import { addMiniBundleItem } from "@/features/master-data/miniBundleItems";
import { miniBundlePrice } from "@/features/master-data/miniBundlePrice";
import { unitLabel } from "@/features/master-data/storefront";
import { choosableVariants } from "@/features/master-data/variants";
import {
  BUNDLE_HIGHLIGHT_LIMIT,
  BUNDLE_OCCASION_LIMIT,
  PRODUCT_MEDIA_LIMITS,
  type BundleOccasionView,
  type MediaAsset,
  type ProductView,
} from "@/features/master-data/types";
import { MediaField } from "@/features/master-data/components/MediaField";
import { SetColourSelect } from "@/features/master-data/components/SetColourSelect";
import { ColourThumb } from "@/features/master-data/components/ColourPicture";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { positiveIntegerField } from "@/lib/forms";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ToggleChips } from "@/components/ui/tag-input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";

const FORM_ID = "mini-bundle-form";
/** As many as the server takes. */
const COMBINATION_LIMIT = 12;
/** Pictures only, as many as a product may have. */
const IMAGE_LIMITS = { images: PRODUCT_MEDIA_LIMITS.images, videos: 0 };

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200, "Maximum 200 characters"),
  subCategoryId: z.string().min(1, "Choose where it is listed"),
  tagline: z.string().trim().max(300, "Maximum 300 characters"),
  description: z.string().trim().max(4000, "Maximum 4000 characters"),
  hsnCode: z
    .string()
    .trim()
    .refine((value) => value === "" || /^(\d{4}|\d{6}|\d{8})$/.test(value), "HSN code must be 4, 6 or 8 digits"),
  occasionIds: z.array(z.string()).max(BUNDLE_OCCASION_LIMIT, `At most ${BUNDLE_OCCASION_LIMIT} occasions`),
  discountPercent: z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "A percentage such as 10 or 12.5")
    .transform((value) => (value === "" ? 0 : Number(value)))
    .refine((value) => value <= 90, "At most 90%"),
  highlights: z
    .array(z.object({ text: z.string().trim().min(1, "Write the highlight").max(300, "Maximum 300 characters") }))
    .max(BUNDLE_HIGHLIGHT_LIMIT, `At most ${BUNDLE_HIGHLIGHT_LIMIT} highlights`),
  components: z
    .array(
      z.object({
        productId: z.string(),
        variantId: z.string(),
        quantity: positiveIntegerField("Quantity"),
        swaps: z.array(z.object({ productId: z.string(), variantId: z.string() })),
        // A repaint product's colour in this set; "" for a product sold in one colour.
        colourId: z.string(),
      }),
    )
    .min(1, "A Mini Bundle needs at least one product"),
  combinations: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Name the combination").max(100, "Maximum 100 characters"),
        discountPercent: z
          .string()
          .trim()
          .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "A percentage such as 10 or 12.5")
          .refine((value) => Number(value) <= 90, "At most 90%"),
        variantIds: z.array(z.string()),
        // Checked as each file is added, by the picture field itself.
        images: z.array(z.custom<MediaAsset>()),
      }),
    )
    .max(COMBINATION_LIMIT, `At most ${COMBINATION_LIMIT} combinations`),
}).superRefine((values, context) => {
  const inSet = new Set(values.components.map((line) => line.variantId));
  const names = new Set<string>();
  values.combinations.forEach((combination, index) => {
    if (combination.variantIds.filter((id) => inSet.has(id)).length < 2) {
      context.addIssue({ code: "custom", path: ["combinations", index, "variantIds"], message: "Choose at least 2 products" });
    }
    const name = combination.name.toLowerCase();
    if (names.has(name)) {
      context.addIssue({ code: "custom", path: ["combinations", index, "name"], message: "This name is used already" });
    }
    names.add(name);
  });
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

const addQuantity = positiveIntegerField("Quantity");

/** What the form needs to know about a product or one of its variants, from the catalogue or from the saved record. */
interface Describe {
  label: (productId: string, variantId: string) => string;
  rate: (productId: string, variantId: string) => number;
}

/** The products as a type-to-search list: by name, SKU or generic name. */
function productOptions(catalogue: ProductView[]): SearchSelectOption[] {
  return catalogue.map((product) => ({
    value: product.id,
    label: product.name,
    hint: product.sku,
    keywords: `${product.sku} ${product.genericName}`,
  }));
}

/** The variant to store for a picked product: the chosen one, or a plain product's only one. */
function variantToStore(product: ProductView, chosen: string): string {
  return product.hasVariants ? chosen : (product.variants[0]?.id ?? "");
}

/**
 * Add or edit one Mini Bundle: where it is listed among the products, its pictures and words, and the existing products
 * it is made of, each with how many one set takes and the alternatives a customer may swap it for. Products are only
 * chosen here, never created.
 *
 * There is no price field: as for a bundle, one set costs the sum of its items for a day, less the discount.
 */
export function MiniBundleDialog({ existing, onClose }: { existing?: MiniBundle; onClose: () => void }) {
  const queryClient = useQueryClient();
  const canAddOccasion = useCan("CATEGORY_ADD");
  const [formError, setFormError] = useState<string | null>(null);
  const [pickProductId, setPickProductId] = useState("");
  const [pickVariantId, setPickVariantId] = useState("");
  const [pickColourId, setPickColourId] = useState("");
  const [pickQuantity, setPickQuantity] = useState("1");
  const [pickError, setPickError] = useState<string | null>(null);
  const [newOccasion, setNewOccasion] = useState("");
  const [occasionError, setOccasionError] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaAsset[]>(() =>
    (existing?.images ?? []).map((image) => ({ ...mediaFromUrl(image.url), thumbnailUrl: image.thumbnailUrl })),
  );
  const [mediaBusy, setMediaBusy] = useState(false);
  // The combinations whose pictures are still being read, by their row.
  const [busyRows, setBusyRows] = useState<string[]>([]);
  const [tab, setTab] = useState<"details" | "combinations">("details");

  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const categories = useQuery({ queryKey: masterDataKeys.categories, queryFn: ({ signal }) => listCategories(signal) });
  const occasions = useQuery({
    queryKey: masterDataKeys.bundleOccasions,
    queryFn: ({ signal }) => listBundleOccasions(signal),
  });

  const {
    control,
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: existing?.name ?? "",
      subCategoryId: existing?.subCategoryId ?? "",
      tagline: existing?.tagline ?? "",
      description: existing?.description ?? "",
      hsnCode: existing?.hsnCode ?? "",
      occasionIds: existing?.occasionIds ?? [],
      discountPercent: existing?.discountPercent ? String(existing.discountPercent) : "",
      highlights: (existing?.highlights ?? []).map((text) => ({ text })),
      components: (existing?.items ?? []).map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: String(item.quantity),
        colourId: item.colourId ?? "",
        swaps: item.swapOptions.map((swap) => ({ productId: swap.productId, variantId: swap.variantId })),
      })),
      combinations: (existing?.combinations ?? []).map((combination) => ({
        name: combination.name,
        discountPercent: combination.discountPercent ? String(combination.discountPercent) : "",
        variantIds: combination.variantIds,
        images: combination.images.map((image) => ({ ...mediaFromUrl(image.url), thumbnailUrl: image.thumbnailUrl })),
      })),
    },
  });

  const highlightRows = useFieldArray({ control, name: "highlights" });
  const combinationRows = useFieldArray({ control, name: "combinations" });
  const watchedCombinations = useWatch({ control, name: "combinations" });
  const { fields, remove, replace } = useFieldArray({ control, name: "components" });
  const watched = useWatch({ control, name: "components" });
  const typedDiscount = useWatch({ control, name: "discountPercent" });
  const pickedOccasions = useWatch({ control, name: "occasionIds" });
  const chosenSubCategory = useWatch({ control, name: "subCategoryId" });

  // The catalogue lists active products only; one deactivated since it was added is described from the saved record.
  const catalogue = useMemo(() => products.data ?? [], [products.data]);
  const byId = useMemo(() => new Map(catalogue.map((product) => [product.id, product])), [catalogue]);
  const options = useMemo(() => productOptions(catalogue), [catalogue]);
  const saved = useMemo(() => {
    const map = new Map<string, { name: string; variantName: string | null; rate: number }>();
    for (const item of existing?.items ?? []) {
      for (const line of [item, ...item.swapOptions]) {
        map.set(`${line.productId}:${line.variantId}`, {
          name: line.productName,
          variantName: line.variantName,
          rate: line.dailyRate,
        });
      }
    }
    return map;
  }, [existing]);

  const describe: Describe = {
    label: (productId, variantId) => {
      const product = byId.get(productId);
      const stored = saved.get(`${productId}:${variantId}`);
      const name = product?.name ?? stored?.name ?? productId;
      // A plain product's only variant is the product itself, so it is not named.
      const variantName = product
        ? product.hasVariants
          ? product.variants.find((variant) => variant.id === variantId)?.name
          : null
        : stored?.variantName;
      return variantName ? `${name} (${variantName})` : name;
    },
    rate: (productId, variantId) => {
      const product = byId.get(productId);
      const variant = product?.variants.find((candidate) => candidate.id === variantId);
      return Number(
        (variant ?? product)?.retailRate.amount ?? saved.get(`${productId}:${variantId}`)?.rate ?? 0,
      );
    },
  };

  const preview = miniBundlePrice(
    (watched ?? []).map((line) => ({
      rate: describe.rate(line.productId, line.variantId),
      quantity: /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0,
    })),
    /^\d{1,2}(\.\d{1,2})?$/.test(typedDiscount.trim()) ? Math.min(Number(typedDiscount), 90) : 0,
  );

  const occasionOptions = (occasions.data ?? []).filter(
    (occasion) => occasion.active || pickedOccasions.includes(occasion.id),
  );
  const occasionLabel = (id: string) => {
    const occasion = occasions.data?.find((candidate) => candidate.id === id);
    if (!occasion) return id;
    return occasion.active ? occasion.name : `${occasion.name} (hidden)`;
  };

  const addOccasion = useMutation({
    mutationFn: (name: string) => createBundleOccasion({ name }),
    onSuccess: (occasion) => {
      queryClient.setQueryData<BundleOccasionView[]>(masterDataKeys.bundleOccasions, (list) =>
        list ? [...list, occasion] : list,
      );
      queryClient.invalidateQueries({ queryKey: masterDataKeys.bundleOccasions });
      setValue("occasionIds", [...getValues("occasionIds"), occasion.id], { shouldValidate: true });
      setNewOccasion("");
      setOccasionError(null);
    },
    onError: (error) =>
      setOccasionError(error instanceof ApiError ? error.message : "Could not add the occasion."),
  });
  const submitNewOccasion = () => {
    const name = newOccasion.trim();
    if (name) addOccasion.mutate(name);
    else setOccasionError("Name the occasion");
  };

  const pickedProduct = byId.get(pickProductId);
  // A repaint product is added in one of its colours: the same pillar in two colours is two lines.
  const pickFinish = useQuery({
    queryKey: finishKey(pickedProduct?.id ?? ""),
    queryFn: ({ signal }) => getProductFinish(pickedProduct!.id, signal),
    enabled: Boolean(pickedProduct?.repaintEnabled),
    retry: false,
  });
  const pickColour = { paintable: pickFinish.data?.finishMode === "PAINTABLE", colours: pickFinish.data?.colours ?? [] };

  const addPicked = () => {
    if (!pickedProduct) {
      setPickError("Choose a product");
      return;
    }
    if (pickedProduct.hasVariants && !pickVariantId) {
      setPickError("Choose a variant");
      return;
    }
    if (pickedProduct.repaintEnabled && pickColour.paintable && !pickColourId) {
      setPickError("Choose its colour");
      return;
    }
    const parsed = addQuantity.safeParse(pickQuantity);
    if (!parsed.success) {
      setPickError(parsed.error.issues[0]?.message ?? "Enter a quantity");
      return;
    }
    // The same product and variant twice is one line with the quantities added.
    const current = getValues("components");
    const merged = addMiniBundleItem(
      current.map((line) => ({
        productId: line.productId,
        variantId: line.variantId || undefined,
        colourId: line.colourId || undefined,
        quantity: /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0,
      })),
      pickProductId,
      parsed.data,
      variantToStore(pickedProduct, pickVariantId) || undefined,
      pickColour.paintable ? pickColourId : undefined,
    );
    replace(
      merged.map((line) => ({
        productId: line.productId,
        variantId: line.variantId ?? "",
        quantity: String(line.quantity),
        colourId: line.colourId ?? "",
        swaps:
          current.find(
            (before) =>
              before.productId === line.productId && before.variantId === (line.variantId ?? "") && before.colourId === (line.colourId ?? ""),
          )?.swaps ?? [],
      })),
    );
    setPickError(null);
    setPickProductId("");
    setPickVariantId("");
    setPickColourId("");
    setPickQuantity("1");
  };

  const mutation = useMutation({
    mutationFn: (values: FormOutput) =>
      saveMiniBundle(
        {
          name: values.name,
          subCategoryId: values.subCategoryId,
          tagline: values.tagline || null,
          description: values.description || null,
          hsnCode: values.hsnCode || null,
          images: media.flatMap((item) =>
            item.kind === "IMAGE" && item.url
              ? [
                  {
                    url: item.url,
                    thumbnailUrl: item.thumbnailUrl ?? null,
                    altText: existing?.images.find((image) => image.url === item.url)?.altText ?? null,
                  },
                ]
              : [],
          ),
          highlights: values.highlights.map((row) => row.text),
          occasionIds: values.occasionIds,
          items: values.components.map((line) => ({
            productId: line.productId,
            variantId: line.variantId || undefined,
            quantity: line.quantity,
            colourId: line.colourId || undefined,
            swapOptions: line.swaps.map((swap) => ({
              productId: swap.productId,
              variantId: swap.variantId || undefined,
            })),
          })),
          discountPercent: values.discountPercent,
          combinations: values.combinations.map((combination) => ({
            name: combination.name,
            discountPercent: Number(combination.discountPercent),
            // A product removed from the set since it was picked is dropped.
            variantIds: combination.variantIds.filter((id) => values.components.some((line) => line.variantId === id)),
            images: combination.images.flatMap((item) =>
              item.kind === "IMAGE" && item.url
                ? [
                    {
                      url: item.url,
                      thumbnailUrl: item.thumbnailUrl ?? null,
                      altText:
                        existing?.combinations.flatMap((c) => c.images).find((image) => image.url === item.url)?.altText ??
                        null,
                    },
                  ]
                : [],
            ),
          })),
        },
        existing?.id,
      ),
    onSuccess: (miniBundle) => {
      queryClient.invalidateQueries({ queryKey: miniBundleKeys.all });
      toast.success(existing ? `${miniBundle.name} updated` : `${miniBundle.name} added`, {
        description: `${formatMoney({ amount: miniBundle.discountedPrice, currency: "INR" })} per set per day`,
      });
      onClose();
    },
    onError: (error) =>
      setFormError(error instanceof ApiError ? error.message : "Could not save the Mini Bundle."),
  });

  const componentsError = errors.components?.root?.message ?? errors.components?.message;

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "Edit Mini Bundle" : "New Mini Bundle"}
      description="Existing products sold together as one item in the product list. Its price is worked out from them."
      className="max-w-3xl"
      bodyClassName="max-h-[66vh] overflow-y-auto"
      footer={
        <>
          {/* The price stays in view while products are picked; the Price step says how it is worked out. */}
          <p className="mr-auto self-center text-sm text-muted-foreground" aria-hidden="true">
            {fields.length ? (
              <>
                Per set per day{" "}
                <span className="font-semibold text-foreground tabular">
                  {formatMoney({ amount: preview.discounted, currency: "INR" })}
                </span>
              </>
            ) : (
              "Add products to see the price"
            )}
          </p>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={mutation.isPending || mediaBusy || busyRows.length > 0}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Create Mini Bundle"}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(
          (values) => {
            if (mediaBusy || busyRows.length > 0) return;
            setFormError(null);
            mutation.mutate(values);
          },
          // Show the tab that holds the mistake.
          (invalid) => setTab(Object.keys(invalid).every((key) => key === "combinations") ? "combinations" : "details"),
        )}
      >
        {formError ? <Alert tone="error" title={formError} /> : null}

        <div role="tablist" aria-label="Mini Bundle form" className="flex gap-1 border-b border-border">
          {(
            [
              ["details", "Details"],
              ["combinations", `Combinations (${combinationRows.fields.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Both tabs stay mounted, so nothing typed or uploading is lost on switching. */}
        <div role="tabpanel" className={tab === "combinations" ? "space-y-3" : "hidden"}>
          {fields.length < 2 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
              Add at least 2 products on the Details tab, then make combinations of them here.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                A combination is some of this set&apos;s products, sold together with its own discount. Quantities are the ones
                set on the Details tab.
              </p>
              {combinationRows.fields.map((row, index) => {
                const combination = watchedCombinations?.[index];
                const picked = (watched ?? []).filter((line) => combination?.variantIds.includes(line.variantId));
                const typed = combination?.discountPercent.trim() ?? "";
                const price = miniBundlePrice(
                  picked.map((line) => ({
                    rate: describe.rate(line.productId, line.variantId),
                    quantity: /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0,
                  })),
                  /^\d{1,2}(\.\d{1,2})?$/.test(typed) ? Math.min(Number(typed), 90) : 0,
                );
                const rowErrors = errors.combinations?.[index];
                return (
                  <section key={row.id} aria-label={`Combination ${index + 1}`} className="space-y-3 rounded-lg border border-border p-3">
                    <div className="flex items-start gap-2">
                      <Field label="Name" required error={rowErrors?.name?.message} className="min-w-0 flex-1">
                        {(props) => <Input {...props} {...register(`combinations.${index}.name`)} placeholder="Basic" />}
                      </Field>
                      <Field label="Discount (%)" error={rowErrors?.discountPercent?.message} className="w-28">
                        {(props) => (
                          <Input {...props} {...register(`combinations.${index}.discountPercent`)} inputMode="decimal" placeholder="0" />
                        )}
                      </Field>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-5"
                        onClick={() => combinationRows.remove(index)}
                        disabled={mutation.isPending}
                        aria-label={`Remove combination ${index + 1}`}
                        title="Remove"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <Controller
                      control={control}
                      name={`combinations.${index}.variantIds`}
                      render={({ field }) => (
                        <ToggleChips
                          aria-label={`Products in combination ${index + 1}`}
                          options={[...new Set(fields.map((line) => line.variantId))]}
                          labelFor={(id) => {
                            const line = fields.find((candidate) => candidate.variantId === id);
                            return line ? describe.label(line.productId, line.variantId) : id;
                          }}
                          value={field.value}
                          onChange={field.onChange}
                          disabled={mutation.isPending}
                        />
                      )}
                    />
                    {rowErrors?.variantIds?.message ? (
                      <p className="text-xs text-destructive">{rowErrors.variantIds.message}</p>
                    ) : null}
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium">Photos of this combination</p>
                      <p className="text-xs text-muted-foreground">
                        Shown in the shop when it is picked, the first one first. With none, the Mini Bundle&apos;s photos stay.
                      </p>
                      <Controller
                        control={control}
                        name={`combinations.${index}.images`}
                        render={({ field }) => (
                          <MediaField
                            media={field.value}
                            limits={IMAGE_LIMITS}
                            onChange={field.onChange}
                            onBusyChange={(busy) =>
                              setBusyRows((rows) => (busy ? [...rows, row.id] : rows.filter((id) => id !== row.id)))
                            }
                            disabled={mutation.isPending}
                          />
                        )}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground" aria-live="polite">
                      {picked.length} of {fields.length} products · per day{" "}
                      <span className="font-semibold text-foreground tabular">
                        {formatMoney({ amount: price.discounted, currency: "INR" })}
                      </span>
                      {price.discounted !== price.total ? (
                        <span className="ml-2 line-through tabular">{formatMoney({ amount: price.total, currency: "INR" })}</span>
                      ) : null}
                    </p>
                  </section>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => combinationRows.append({ name: "", discountPercent: "", variantIds: [], images: [] })}
                disabled={mutation.isPending || combinationRows.fields.length >= COMBINATION_LIMIT}
              >
                <Plus />
                Add combination
              </Button>
            </>
          )}
        </div>

        <div role="tabpanel" className={tab === "details" ? "space-y-4" : "hidden"}>

        <FormSection step={1} title="Basics" hint="What it is called and where shoppers find it.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required error={errors.name?.message}>
              {(props) => <Input {...props} {...register("name")} placeholder="Mandap" autoFocus />}
            </Field>
            <Field
              label="Listed under"
              required
              error={errors.subCategoryId?.message}
              hint="Where shoppers find it among the products"
            >
              {(props) => (
                <Select
                  {...props}
                  value={chosenSubCategory}
                  onChange={(event) => setValue("subCategoryId", event.target.value, { shouldValidate: true })}
                  disabled={categories.isPending || mutation.isPending}
                >
                  <option value="">{categories.isPending ? "Loading categories" : "Choose a sub-category"}</option>
                  {(categories.data ?? []).map((category) => (
                    <optgroup
                      key={category.id}
                      label={category.active ? category.name : `${category.name} (switched off)`}
                    >
                      {category.subCategories.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.active ? sub.name : `${sub.name} (switched off)`}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </FormSection>

        <FormSection step={2} title="Products in one set" hint="Required. Pick products you already have, and any alternatives a customer may swap to.">
          <div className="space-y-2">
            <div className="flex flex-wrap items-start gap-2">
              <SearchSelect
                value={pickProductId}
                onChange={(value) => {
                  setPickProductId(value);
                  setPickVariantId("");
                  setPickColourId("");
                  setPickError(null);
                }}
                options={options}
                placeholder={products.isPending ? "Loading catalogue" : "Search by name, SKU or generic name"}
                disabled={products.isPending || mutation.isPending}
                aria-label="Product to add"
                className="min-w-0 flex-1 basis-56"
              />
              {pickedProduct?.hasVariants ? (
                <Select
                  value={pickVariantId}
                  onChange={(event) => {
                    setPickVariantId(event.target.value);
                    setPickError(null);
                  }}
                  disabled={mutation.isPending}
                  aria-label="Variant to add"
                  className="w-40"
                >
                  <option value="">Choose a variant</option>
                  {choosableVariants(pickedProduct).map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              {pickColour.paintable ? (
                <Select
                  value={pickColourId}
                  onChange={(event) => {
                    setPickColourId(event.target.value);
                    setPickError(null);
                  }}
                  disabled={mutation.isPending}
                  aria-label="Colour to add"
                  className="w-40"
                >
                  <option value="">Choose its colour</option>
                  {pickColour.colours.map((colour) => (
                    <option key={colour.colourId} value={colour.colourId}>
                      {colour.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              <Input
                value={pickQuantity}
                onChange={(event) => {
                  setPickQuantity(event.target.value);
                  setPickError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addPicked();
                  }
                }}
                inputMode="numeric"
                aria-label="Quantity to add"
                className="tabular w-20 text-right"
                disabled={mutation.isPending}
              />
              <Button type="button" variant="outline" onClick={addPicked} disabled={mutation.isPending}>
                <Plus />
                Add
              </Button>
            </div>
            {pickError ? <Alert tone="error" title={pickError} /> : null}

            {fields.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
                No products yet. Search above, set how many one set takes, then press Add.
              </p>
            ) : null}
            {fields.length ? (
              <ul className="divide-y divide-border rounded-md border border-border">
                {fields.map((field, index) => {
                  const line = watched?.[index];
                  const rowError = errors.components?.[index]?.quantity?.message;
                  const label = describe.label(field.productId, field.variantId);
                  const product = byId.get(field.productId);
                  const stored = existing?.items.find(
                    (item) => item.productId === field.productId && item.variantId === field.variantId,
                  );
                  const inactive =
                    (Boolean(byId.size) && !product) ||
                    product?.variants.find((variant) => variant.id === field.variantId)?.active === false;
                  return (
                    <li key={field.id} className="space-y-2 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <ColourThumb product={product} colourId={line?.colourId} className="size-10 rounded-md" />
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium">{label}</span>
                          {inactive ? <Badge className="ml-2 align-middle">Inactive</Badge> : null}
                          <span className="block text-xs text-muted-foreground tabular">
                            {formatMoney({ amount: describe.rate(field.productId, field.variantId), currency: "INR" })}{" "}
                            each per day
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground">×</span>
                        <Input
                          {...register(`components.${index}.quantity`)}
                          inputMode="numeric"
                          aria-label={`Quantity of ${label}`}
                          aria-invalid={Boolean(rowError)}
                          className="tabular h-8 w-20 text-right"
                          disabled={mutation.isPending}
                        />
                        <SetColourSelect
                          productId={field.productId}
                          value={watched?.[index]?.colourId ?? ""}
                          label={label}
                          disabled={mutation.isPending}
                          onChange={(colourId) => setValue(`components.${index}.colourId`, colourId, { shouldDirty: true })}
                          className="h-8 w-36 text-xs"
                        />
                        <span className="w-10 text-xs text-muted-foreground">
                          {unitLabel(product?.rateType ?? stored?.rateType)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => remove(index)}
                          disabled={mutation.isPending}
                          aria-label={`Remove ${label} from this Mini Bundle`}
                          title="Remove"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      {rowError ? <p className="text-right text-xs text-destructive">{rowError}</p> : null}
                      <SwapEditor
                        index={index}
                        control={control}
                        byId={byId}
                        options={options}
                        itemProductId={field.productId}
                        itemVariantId={line?.variantId ?? field.variantId}
                        describe={describe}
                        unavailable={
                          new Set(
                            (stored?.swapOptions ?? [])
                              .filter((swap) => !swap.available)
                              .map((swap) => `${swap.productId}:${swap.variantId}`),
                          )
                        }
                        disabled={mutation.isPending}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {componentsError ? <Alert tone="error" title={componentsError} /> : null}
          </div>
        </FormSection>

        <FormSection step={3} title="Price" hint="Worked out from the products. Add a discount if you want one.">
          <div className="grid items-start gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Discount (%)" error={errors.discountPercent?.message}>
              {(props) => (
                <Input {...props} {...register("discountPercent")} inputMode="decimal" placeholder="0" />
              )}
            </Field>
            <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
              One set for one day:{" "}
              <span className="font-medium tabular">
                {formatMoney({ amount: preview.discounted, currency: "INR" })}
              </span>
              {preview.discounted !== preview.total ? (
                <span className="ml-2 text-muted-foreground line-through tabular">
                  {formatMoney({ amount: preview.total, currency: "INR" })}
                </span>
              ) : null}
              <span className="block text-xs text-muted-foreground">
                Worked out from the products at retail rates. Customer discounts apply on top of these rates.
              </span>
            </p>
          </div>
        </FormSection>

        <FormSection step={4} title="Shop page and invoice details" hint="All optional.">
          <Field label="Tagline" error={errors.tagline?.message}>
            {(props) => <Input {...props} {...register("tagline")} placeholder="A complete ceremony mandap" />}
          </Field>

          <Field label="Description" error={errors.description?.message}>
            {(props) => <Textarea {...props} {...register("description")} />}
          </Field>

          <div className="space-y-2">
            <p className="text-xs font-medium">Highlights</p>
            {highlightRows.fields.map((row, index) => {
              const rowError = errors.highlights?.[index]?.text?.message;
              return (
                <div key={row.id}>
                  <div className="flex items-center gap-2">
                    <Input
                      {...register(`highlights.${index}.text`)}
                      aria-label={`Highlight ${index + 1}`}
                      aria-invalid={Boolean(rowError)}
                      disabled={mutation.isPending}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => highlightRows.remove(index)}
                      disabled={mutation.isPending}
                      aria-label={`Remove highlight ${index + 1}`}
                      title="Remove"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {rowError ? <p className="mt-1 text-xs text-destructive">{rowError}</p> : null}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => highlightRows.append({ text: "" })}
              disabled={mutation.isPending || highlightRows.fields.length >= BUNDLE_HIGHLIGHT_LIMIT}
            >
              <Plus />
              Add highlight
            </Button>
          </div>

          <Field label="Occasions" error={errors.occasionIds?.message ?? occasionError ?? undefined}>
            {(props) => (
              <div className="space-y-2">
                <Controller
                  control={control}
                  name="occasionIds"
                  render={({ field }) => (
                    <ToggleChips
                      id={props.id}
                      aria-label="Occasions"
                      options={occasionOptions.map((occasion) => occasion.id)}
                      labelFor={occasionLabel}
                      value={field.value}
                      onChange={field.onChange}
                      disabled={mutation.isPending}
                    />
                  )}
                />
                {canAddOccasion ? (
                  <div className="flex items-center gap-2">
                    <Input
                      value={newOccasion}
                      onChange={(event) => {
                        setNewOccasion(event.target.value);
                        setOccasionError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          submitNewOccasion();
                        }
                      }}
                      aria-label="New occasion"
                      placeholder="New occasion"
                      className="h-8 max-w-48"
                      disabled={mutation.isPending || addOccasion.isPending}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={submitNewOccasion}
                      disabled={mutation.isPending || addOccasion.isPending}
                    >
                      {addOccasion.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                      Add occasion
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </Field>

          <Field
            label="HSN / SAC code"
            hint="Optional. Printed on the invoice's one line for this set; the codes of the items inside are not printed."
            error={errors.hsnCode?.message}
          >
            {(props) => <Input {...props} {...register("hsnCode")} inputMode="numeric" maxLength={8} />}
          </Field>
        </FormSection>

        <FormSection step={5} title="Pictures" hint="Optional. The first picture is shown on the product list.">
          <MediaField
            media={media}
            limits={IMAGE_LIMITS}
            onChange={setMedia}
            onBusyChange={setMediaBusy}
            disabled={mutation.isPending}
            allowUrl={false}
            expressive
          />
        </FormSection>
        </div>
      </form>
    </Dialog>
  );
}

/** One numbered part of the form, so a long form reads as a few short steps. */
function FormSection({ step, title, hint, children }: { step: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
      <header className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular"
        >
          {step}
        </span>
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

/** The alternatives a customer may swap one item for; only those listed here are offered. */
function SwapEditor({
  index,
  control,
  byId,
  options,
  itemProductId,
  itemVariantId,
  describe,
  unavailable,
  disabled,
}: {
  index: number;
  control: Control<FormInput, unknown, FormOutput>;
  byId: Map<string, ProductView>;
  options: SearchSelectOption[];
  itemProductId: string;
  itemVariantId: string;
  describe: Describe;
  /** "productId:variantId" of saved alternatives that cannot be offered now. */
  unavailable: Set<string>;
  disabled: boolean;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: `components.${index}.swaps` });
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const picked = byId.get(productId);

  const add = () => {
    if (!picked) {
      setError("Choose a product");
      return;
    }
    if (picked.hasVariants && !variantId) {
      setError("Choose a variant");
      return;
    }
    const chosen = variantToStore(picked, variantId);
    if (productId === itemProductId && chosen === itemVariantId) {
      setError("An item cannot be its own alternative");
      return;
    }
    if (fields.some((swap) => swap.productId === productId && swap.variantId === chosen)) {
      setError("Already listed");
      return;
    }
    append({ productId, variantId: chosen });
    setProductId("");
    setVariantId("");
    setError(null);
  };

  const item = describe.label(itemProductId, itemVariantId);

  return (
    <div className="text-xs">
      <button
        type="button"
        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-muted-foreground outline-none transition-colors hover:border-primary/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <ArrowLeftRight className="size-3" aria-hidden="true" />
        Swap options ({fields.length})
      </button>
      {open || fields.length ? (
        <div className="mt-1.5 space-y-1.5">
          {fields.length ? (
            <div className="flex flex-wrap gap-1.5">
              {fields.map((swap, swapIndex) => {
                const label = describe.label(swap.productId, swap.variantId);
                const off = unavailable.has(`${swap.productId}:${swap.variantId}`);
                return (
                  <Badge key={swap.id} variant="outline" className="gap-1">
                    {label}
                    {off ? <span className="text-destructive">· unavailable</span> : null}
                    <button
                      type="button"
                      onClick={() => remove(swapIndex)}
                      disabled={disabled}
                      aria-label={`Remove swap option ${label}`}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                );
              })}
            </div>
          ) : null}
          {open ? (
            <div className="flex flex-wrap items-center gap-2">
              <SearchSelect
                value={productId}
                onChange={(value) => {
                  setProductId(value);
                  setVariantId("");
                  setError(null);
                }}
                options={options}
                placeholder="Alternative product…"
                disabled={disabled}
                aria-label={`Alternative product for ${item}`}
                className="w-56"
              />
              {picked?.hasVariants ? (
                <Select
                  value={variantId}
                  onChange={(event) => {
                    setVariantId(event.target.value);
                    setError(null);
                  }}
                  disabled={disabled}
                  aria-label="Alternative variant"
                  className="h-9 w-36"
                >
                  <option value="">Variant…</option>
                  {choosableVariants(picked).map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              <Button type="button" variant="outline" size="sm" onClick={add} disabled={disabled}>
                <Plus />
                Add alternative
              </Button>
            </div>
          ) : null}
          {error ? <Alert tone="error" title={error} /> : null}
        </div>
      ) : null}
    </div>
  );
}
