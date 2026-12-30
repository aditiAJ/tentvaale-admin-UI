"use client";

import { SetColourSelect } from "@/features/master-data/components/SetColourSelect";
import { useCan } from "@/features/auth";
import { useMemo, useRef, useState } from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Armchair,
  Camera,
  Check,
  ChevronDown,
  DoorOpen,
  FileText,
  Footprints,
  ImageIcon,
  LayoutGrid,
  Loader2,
  Mic,
  Minus,
  Package,
  PartyPopper,
  Plus,
  ListChecks,
  Trash2,
  Wallpaper,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  createBundle,
  createBundleOccasion,
  listBundleOccasions,
  listBundles,
  listProducts,
  masterDataKeys,
  updateBundle,
} from "@/features/master-data/api";
import { dayTotal, groupBySection, orderBySection, sectionSuggestions } from "@/features/master-data/bundles";
import { BundleProductLibrary, ColourProductPicture } from "@/features/master-data/components/BundleProductLibrary";
import { unitLabel } from "@/features/master-data/storefront";
import { choosableVariants, isPlainDefault } from "@/features/master-data/variants";
import {
  BUNDLE_HIGHLIGHT_LIMIT,
  BUNDLE_OCCASION_LIMIT,
  PRODUCT_MEDIA_LIMITS,
  type BundleOccasionView,
  type BundleView,
  type MediaAsset,
  type ProductView,
} from "@/features/master-data/types";
import { MediaField } from "@/features/master-data/components/MediaField";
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

const FORM_ID = "bundle-form";

/** The picture on a section's box; a typed name gets the general one. */
const SECTION_ICONS: Record<string, LucideIcon> = {
  "entry gate": DoorOpen,
  "entry passage": Footprints,
  "photo booth": Camera,
  "main backdrop": Wallpaper,
  seating: Armchair,
  stage: Mic,
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A section as the form holds it: the name can be edited while its lines keep pointing at the key. */
type FormSection = { key: string; name: string };

/** Blank is "not given"; otherwise a whole number, as the backend keeps guest counts. */
const optionalWholeNumber = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d*$/, `${label}: whole numbers only`)
    .transform((value) => (value === "" ? undefined : Number(value)));

const swapSchema = z.object({ productId: z.string(), variantId: z.string() });

const schema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(200, "Maximum 200 characters"),
    components: z
      .array(
        z.object({
          productId: z.string(),
          // "" for a product without variants.
          variantId: z.string(),
          quantity: positiveIntegerField("Quantity"),
          swaps: z.array(swapSchema),
          // A repaint product's colour in this set; "" for a product sold in one colour.
          colourId: z.string(),
          // Which of the form's sections the line sits in; "" for none.
          sectionKey: z.string(),
        }),
      )
      .min(1, "A bundle needs at least one product"),
    tagline: z.string().trim().max(300, "Maximum 300 characters"),
    occasionIds: z
      .array(z.string())
      .max(BUNDLE_OCCASION_LIMIT, `At most ${BUNDLE_OCCASION_LIMIT} occasions`),
    description: z.string().trim().max(4000, "Maximum 4000 characters"),
    guestMin: optionalWholeNumber("Guests from"),
    guestMax: optionalWholeNumber("Guests to"),
    // One decimal place, hours: "3.5".
    setupHours: z
      .string()
      .trim()
      .regex(/^(\d+(\.\d)?)?$/, "Hours, with at most one decimal")
      .transform((value) => (value === "" ? undefined : Number(value))),
    // Percent off the one-day sum, 0 to 90, at most two decimals: "10" or "12.5".
    discountPercent: z
      .string()
      .trim()
      .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "A percentage such as 10 or 12.5")
      .transform((value) => (value === "" ? 0 : Number(value)))
      .refine((value) => value <= 90, "At most 90%"),
    highlights: z
      .array(
        z.object({
          text: z.string().trim().min(1, "Write the highlight").max(300, "Maximum 300 characters"),
        }),
      )
      .max(BUNDLE_HIGHLIGHT_LIMIT, `At most ${BUNDLE_HIGHLIGHT_LIMIT} highlights`),
  })
  .superRefine((value, context) => {
    if (
      value.guestMin !== undefined &&
      value.guestMax !== undefined &&
      value.guestMax < value.guestMin
    ) {
      context.addIssue({
        code: "custom",
        path: ["guestMax"],
        message: "Cannot be below the minimum",
      });
    }
  });

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

/**
 * Add or edit one bundle: its products with a quantity each (and a variant where a product has
 * them), the alternatives a customer may swap each product for, the occasions it suits, and the
 * storefront page details.
 *
 * There is no price field. A bundle's price is worked out from its products: the sum of each
 * product's day rate times its quantity, shown to customers as "From ₹X per event" (ADR-005).
 *
 * The form has two steps: the bundle's details, and its products, where the catalogue sits beside what the bundle
 * holds. Products can be added straight to the bundle or under sections of the event ("Entry Gate", "Seating", or a
 * typed name); the storefront shows the sections in the order they stand here. Every add makes its own line,
 * even for a product already listed: what a bundle holds is the admin's call.
 */
export function BundleDialog({
  existing,
  onClose,
}: {
  existing?: BundleView;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  // The saved lines grouped back into the form's sections. A key stays with its section while it is renamed.
  const [saved] = useState(() => {
    const groups = groupBySection(existing?.components ?? []);
    const sections: FormSection[] = groups.flatMap((group, index) =>
      group.name === null ? [] : [{ key: `saved-${index}`, name: group.name }],
    );
    const lines = groups.flatMap((group, index) =>
      group.lines.map((component) => ({ component, sectionKey: group.name === null ? "" : `saved-${index}` })),
    );
    return { sections, lines };
  });
  const [sections, setSections] = useState<FormSection[]>(saved.sections);
  const nextSection = useRef(0);
  const [customSection, setCustomSection] = useState("");
  const [tab, setTab] = useState<"details" | "products">("details");
  // The section the catalogue adds to; "" for none.
  const [activeKey, setActiveKey] = useState(saved.sections[0]?.key ?? "");
  const [libraryOpen, setLibraryOpen] = useState(true);
  // Sections folded away on the right.
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [media, setMedia] = useState<MediaAsset[]>(existing?.media ?? []);
  const [mediaBusy, setMediaBusy] = useState(false);
  const canAddOccasion = useCan("CATEGORY_ADD");
  const [newOccasion, setNewOccasion] = useState("");
  const [occasionError, setOccasionError] = useState<string | null>(null);

  const products = useQuery({
    queryKey: masterDataKeys.products,
    queryFn: ({ signal }) => listProducts(signal),
  });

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
      components: saved.lines.map(({ component, sectionKey }) => ({
        sectionKey,
        productId: component.productId,
        variantId: component.variantId ?? "",
        quantity: String(component.quantity),
        colourId: component.colourId ?? "",
        swaps: (component.swapOptions ?? []).map((swap) => ({
          productId: swap.productId,
          variantId: swap.variantId ?? "",
        })),
      })),
      tagline: existing?.tagline ?? "",
      occasionIds: (existing?.occasions ?? []).map((occasion) => occasion.id),
      description: existing?.description ?? "",
      guestMin: existing?.guestMin != null ? String(existing.guestMin) : "",
      guestMax: existing?.guestMax != null ? String(existing.guestMax) : "",
      setupHours: existing?.setupHours != null ? String(existing.setupHours) : "",
      discountPercent: existing?.discountPercent ? String(existing.discountPercent) : "",
      highlights: (existing?.highlights ?? []).map((text) => ({ text })),
    },
  });

  const highlightRows = useFieldArray({ control, name: "highlights" });
  const { fields, remove, append } = useFieldArray({ control, name: "components" });
  const pickedOccasions = useWatch({ control, name: "occasionIds" });
  const watched = useWatch({ control, name: "components" });
  const discount = Number(useWatch({ control, name: "discountPercent" })) || 0;

  // Shown occasions can be picked; a hidden one is offered only while this bundle already has it,
  // so it can be taken off but not newly added.
  const occasionOptions = (occasions.data ?? []).filter(
    (occasion) => occasion.active || pickedOccasions.includes(occasion.id),
  );
  const occasionLabel = (occasionId: string) => {
    const occasion = occasions.data?.find((candidate) => candidate.id === occasionId);
    if (!occasion) return occasionId;
    return occasion.active ? occasion.name : `${occasion.name} (hidden)`;
  };

  const addOccasion = useMutation({
    mutationFn: (name: string) => createBundleOccasion({ name }),
    onSuccess: (occasion) => {
      // Into the list at once, so it is a chip before the refetch lands; a picked id missing from
      // the chips would be dropped by the next toggle.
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
    if (!name) {
      setOccasionError("Name the occasion");
      return;
    }
    addOccasion.mutate(name);
  };

  // The catalogue lists active products only; one deactivated after it joined the bundle is
  // labelled from the bundle's own copy instead.
  const catalogue = useMemo(() => products.data ?? [], [products.data]);
  const byId = useMemo(() => new Map(catalogue.map((product) => [product.id, product])), [catalogue]);
  const fallback = useMemo(() => {
    const map = new Map<string, string>();
    for (const component of existing?.components ?? []) {
      map.set(component.productId, component.productName);
      for (const swap of component.swapOptions ?? []) map.set(swap.productId, swap.productName);
    }
    return map;
  }, [existing]);

  /** "Gold Chair (Velvet)" for a line or swap option; the id if neither list knows it. */
  const labelOf = (productId: string, variantId: string) => {
    const product = byId.get(productId);
    const name = product?.name ?? fallback.get(productId) ?? productId;
    const variant = product?.variants.find((candidate) => candidate.id === variantId);
    return variant && !isPlainDefault(variant) ? `${name} (${variant.name})` : name;
  };
  const isInactive = (productId: string) => Boolean(byId.size) && !byId.has(productId);

  // The custom section names saved on other bundles are offered again here.
  const bundles = useQuery({
    queryKey: masterDataKeys.bundles,
    queryFn: ({ signal }) => listBundles(signal),
  });
  const offeredNames = sectionSuggestions(
    (bundles.data ?? []).flatMap((bundle) =>
      bundle.components.flatMap((component) => (component.sectionName ? [component.sectionName] : [])),
    ),
    [],
  );

  const addSection = (name: string) => {
    if (!name.trim()) return;
    nextSection.current += 1;
    const key = `new-${nextSection.current}`;
    setSections((current) => [...current, { key, name: name.trim() }]);
    setActiveKey(key);
    setCustomSection("");
  };

  const unfold = (key: string) =>
    setFolded((current) => new Set([...current].filter((candidate) => candidate !== key)));

  const toggleFold = (key: string) =>
    setFolded((current) =>
      current.has(key) ? new Set([...current].filter((candidate) => candidate !== key)) : new Set([...current, key]),
    );

  /** Makes a section the one added to, and brings it into view. */
  const pickSection = (key: string) => {
    setActiveKey(key);
    unfold(key);
    requestAnimationFrame(() =>
      document.querySelector(`[data-section="${key || "none"}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  };

  const renameSection = (key: string, name: string) =>
    setSections((current) => current.map((section) => (section.key === key ? { ...section, name } : section)));

  const moveSection = (from: number, to: number) =>
    setSections((current) => {
      const next = [...current];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });

  const removeSection = (section: FormSection) => {
    const lines = getValues("components").flatMap((line, index) => (line.sectionKey === section.key ? [index] : []));
    if (
      lines.length > 0 &&
      !window.confirm(`Remove the section "${section.name}" and the ${lines.length} product line(s) in it?`)
    ) {
      return;
    }
    if (lines.length > 0) remove(lines);
    setSections((current) => current.filter((candidate) => candidate.key !== section.key));
  };

  // A removed section stops being the one added to.
  const target = sections.find((section) => section.key === activeKey);
  const targetKey = target?.key ?? "";
  const targetName = target ? target.name || "Unnamed section" : sections.length ? "Other items" : "the bundle";

  const addLine = (productId: string, variantId: string, colourId = "") => {
    append({ sectionKey: targetKey, productId, variantId, quantity: "1", colourId, swaps: [] }, { shouldFocus: false });
    unfold(targetKey);
    // The new card is at the end of the row, which may be out of sight.
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-row="${targetKey || "none"}"]`);
      row?.scrollTo({ left: row.scrollWidth, behavior: "smooth" });
      row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  const stepQuantity = (index: number, by: number) => {
    const current = Number(getValues(`components.${index}.quantity`)) || 0;
    setValue(`components.${index}.quantity`, String(Math.max(1, current + by)), { shouldValidate: true });
  };

  /** A line's day rate: the variant's own where it names one. Undefined for a product no longer in the catalogue. */
  const rateOf = (productId: string, variantId: string) => {
    const product = byId.get(productId);
    return variantId ? product?.variants.find((variant) => variant.id === variantId)?.retailRate : product?.retailRate;
  };
  const lineCount = fields.length;
  const total = dayTotal(
    (watched ?? []).map((line) => ({ rate: rateOf(line.productId, line.variantId), quantity: line.quantity })),
  );

  const mutation = useMutation({
    mutationFn: (values: FormOutput) => {
      const request = {
        name: values.name,
        components: orderBySection(values.components, sections).map((component) => ({
          sectionName: component.sectionName,
          productId: component.productId,
          variantId: component.variantId || undefined,
          quantity: component.quantity,
          colourId: component.colourId || undefined,
          swapOptions: component.swaps.map((swap) => ({
            productId: swap.productId,
            variantId: swap.variantId || undefined,
          })),
        })),
        media,
        tagline: values.tagline || null,
        occasionIds: values.occasionIds,
        description: values.description || null,
        guests: null,
        setupTime: null,
        guestMin: values.guestMin ?? null,
        guestMax: values.guestMax ?? null,
        setupHours: values.setupHours ?? null,
        discountPercent: values.discountPercent,
        highlights: values.highlights.map((row) => row.text),
      };
      return existing ? updateBundle(existing.id, request) : createBundle(request);
    },
    onSuccess: (bundle) => {
      queryClient.invalidateQueries({ queryKey: masterDataKeys.bundles });
      toast.success(existing ? `${bundle.name} updated` : `${bundle.name} added`, {
        description: `From ${formatMoney(bundle.rentalRate)} per event`,
      });
      onClose();
    },
    onError: (error) =>
      setFormError(error instanceof ApiError ? error.message : "Could not save the bundle."),
  });

  const componentsError = errors.components?.root?.message ?? errors.components?.message;

  const linesIn = (key: string) => (watched ?? []).filter((line) => line.sectionKey === key);

  // One box per offered name, then one per section the form has under any other name.
  const matched = offeredNames.map((name) => ({ name, section: sections.find((section) => sameName(section.name, name)) }));
  const boxes: { name: string; section?: FormSection }[] = [
    ...matched,
    ...sections
      .filter((section) => !matched.some((box) => box.section?.key === section.key))
      .map((section) => ({ name: section.name || "Unnamed section", section })),
  ];
  // "Other items" is listed once it holds something or is being added to.
  const blocks: (FormSection | null)[] = [...sections, ...(!targetKey || linesIn("").length ? [null] : [])];

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "Edit bundle" : "New bundle"}
      description="A group of products offered together. Its price is worked out from the products."
      className="flex h-[calc(100dvh-2rem)] max-w-7xl flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col"
      footer={
        <>
          <p className="mr-auto self-center text-sm" aria-live="polite">
            <span className="text-muted-foreground">
              {lineCount} product line{lineCount === 1 ? "" : "s"}
            </span>
            {lineCount && total ? (
              <>
                <span className="text-muted-foreground"> · One day </span>
                <span className={cn("tabular font-semibold", discount > 0 && "text-muted-foreground line-through")}>
                  {formatMoney(total)}
                </span>
                {discount > 0 && discount <= 90 ? (
                  <span className="tabular ml-1.5 font-semibold">
                    {formatMoney({ ...total, amount: (Number(total.amount) * (100 - discount)) / 100 })}
                  </span>
                ) : null}
              </>
            ) : null}
          </p>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={mutation.isPending || mediaBusy}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Create bundle"}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        className="flex min-h-0 flex-1 flex-col gap-3"
        noValidate
        onSubmit={handleSubmit(
          (values) => {
            if (mediaBusy) return;
            setFormError(null);
            mutation.mutate(values);
          },
          // Shows the step that holds what is wrong.
          (invalid) => {
            setFolded(new Set());
            setTab(Object.keys(invalid).some((field) => field !== "components") ? "details" : "products");
          },
        )}
      >
        {formError ? <Alert tone="error" title={formError} /> : null}

        <div role="tablist" aria-label="Bundle form" className="flex w-fit gap-1 self-center rounded-full bg-muted p-1">
          {(
            [
              ["details", "Details", null],
              ["products", "Products", lineCount],
            ] as const
          ).map(([key, label, count], step) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "flex items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 text-sm font-medium transition-all duration-200",
                tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full text-[11px] font-semibold",
                  tab === key ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
                )}
              >
                {step + 1}
              </span>
              {label}
              {count ? <span className="tabular text-xs text-muted-foreground">{count}</span> : null}
            </button>
          ))}
        </div>

        <div className={cn("min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-2", tab !== "details" && "hidden")}>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="space-y-4">
              <Panel icon={<FileText />} title="Basics" note="What customers read first.">
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <Field label="Name" required error={errors.name?.message}>
                    {(props) => (
                      <Input {...props} {...register("name")} placeholder="Wedding Mandap Set" autoFocus />
                    )}
                  </Field>
                  <Field label="Tagline" error={errors.tagline?.message}>
                    {(props) => (
                      <Input {...props} {...register("tagline")} placeholder="The ceremony stage, styled end to end" />
                    )}
                  </Field>
                </div>
                <Field label="Description" error={errors.description?.message}>
                  {(props) => (
                    <Textarea
                      {...props}
                      {...register("description")}
                      rows={3}
                      placeholder="A complete styled stage for the main ceremony"
                    />
                  )}
                </Field>
              </Panel>

              <Panel icon={<PartyPopper />} title="Event and offer" note="Who it suits, and the discount on it.">
                <Field label="Occasions" error={errors.occasionIds?.message ?? occasionError ?? undefined}>
                  {(props) => (
                    <div className="flex flex-wrap items-center gap-2">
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
                        <div className="flex h-7 items-center rounded-full border border-dashed border-border pr-0.5 focus-within:border-primary">
                          <input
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
                            className="h-full w-28 bg-transparent pl-3 text-xs outline-none placeholder:text-muted-foreground/70"
                            disabled={mutation.isPending || addOccasion.isPending}
                          />
                          <button
                            type="button"
                            className="flex size-6 items-center justify-center rounded-full text-primary hover:bg-primary/10 disabled:text-muted-foreground disabled:opacity-50"
                            onClick={submitNewOccasion}
                            disabled={mutation.isPending || addOccasion.isPending || !newOccasion.trim()}
                            aria-label="Add occasion"
                            title="Add occasion"
                          >
                            {addOccasion.isPending ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Plus className="size-3.5" />
                            )}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </Field>

                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
                  <Field label="Min guests" error={errors.guestMin?.message}>
                    {(props) => (
                      <Input {...props} {...register("guestMin")} inputMode="numeric" placeholder="200" className="tabular" />
                    )}
                  </Field>
                  <Field label="Max guests" error={errors.guestMax?.message}>
                    {(props) => (
                      <Input {...props} {...register("guestMax")} inputMode="numeric" placeholder="500" className="tabular" />
                    )}
                  </Field>
                  <Field label="Setup time" error={errors.setupHours?.message}>
                    {(props) => (
                      <Suffixed unit="hours">
                        <Input {...props} {...register("setupHours")} inputMode="decimal" placeholder="10" className="tabular pr-14" />
                      </Suffixed>
                    )}
                  </Field>
                  <Field label="Discount" error={errors.discountPercent?.message}>
                    {(props) => (
                      <Suffixed unit="%">
                        <Input {...props} {...register("discountPercent")} inputMode="decimal" placeholder="0" className="tabular pr-8" />
                      </Suffixed>
                    )}
                  </Field>
                </div>
              </Panel>

              <Panel icon={<ListChecks />} title="Highlights" note="Short points shown with a tick on the bundle page.">
                {highlightRows.fields.length ? (
                  <ul className="space-y-1.5">
                    {highlightRows.fields.map((row, index) => {
                      const rowError = errors.highlights?.[index]?.text?.message;
                      return (
                        <li key={row.id}>
                          <div className="flex items-center gap-2">
                            <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            <Input
                              {...register(`highlights.${index}.text`)}
                              aria-label={`Highlight ${index + 1}`}
                              aria-invalid={Boolean(rowError)}
                              placeholder="Floral mandap with gold throne chairs"
                              className="h-8"
                              disabled={mutation.isPending}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                              onClick={() => highlightRows.remove(index)}
                              disabled={mutation.isPending}
                              aria-label={`Remove highlight ${index + 1}`}
                              title="Remove"
                            >
                              <X />
                            </Button>
                          </div>
                          {rowError ? <p className="mt-1 pl-6 text-xs text-destructive">{rowError}</p> : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <button
                  type="button"
                  onClick={() => highlightRows.append({ text: "" })}
                  disabled={mutation.isPending || highlightRows.fields.length >= BUNDLE_HIGHLIGHT_LIMIT}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                >
                  <Plus className="size-3.5" />
                  Add highlight
                </button>
              </Panel>
            </div>

            <Panel icon={<ImageIcon />} title="Photos and video" note="The primary photo is the cover on the bundle card and page.">
              <MediaField
                media={media}
                limits={PRODUCT_MEDIA_LIMITS}
                onChange={setMedia}
                onBusyChange={setMediaBusy}
                disabled={mutation.isPending}
                allowUrl={false}
                expressive
              />
            </Panel>
          </div>
        </div>

        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto sm:flex-row sm:overflow-hidden lg:gap-4",
            tab !== "products" && "hidden",
          )}
        >
          <div className="min-w-0 flex-1 space-y-4 px-1 py-0.5 sm:overflow-y-auto">
            {componentsError ? <Alert tone="error" title={componentsError} /> : null}

            <div>
              <p className="text-sm font-semibold">Event sections</p>
              <p className="mb-2 text-xs text-muted-foreground">
                Choose a box, then add products from the list on the right. Empty sections are not saved.
              </p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
                {boxes.map(({ name, section }) => (
                  <SectionBox
                    key={section?.key ?? `offer-${name}`}
                    name={name}
                    icon={SECTION_ICONS[name.trim().toLowerCase()] ?? LayoutGrid}
                    added={Boolean(section)}
                    selected={Boolean(section) && section!.key === targetKey}
                    count={section ? linesIn(section.key).length : 0}
                    disabled={mutation.isPending}
                    onClick={() => (section ? pickSection(section.key) : addSection(name))}
                  />
                ))}
                <SectionBox
                  name="No section"
                  icon={Package}
                  added={linesIn("").length > 0}
                  selected={!targetKey}
                  count={linesIn("").length}
                  disabled={mutation.isPending}
                  onClick={() => pickSection("")}
                />
                <div className="flex h-14 items-center gap-1 rounded-xl border border-dashed border-border pr-1.5 pl-3 transition-colors focus-within:border-primary">
                  <input
                    value={customSection}
                    onChange={(event) => setCustomSection(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addSection(customSection);
                      }
                    }}
                    maxLength={100}
                    aria-label="Custom section name"
                    placeholder="Custom section"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
                    disabled={mutation.isPending}
                  />
                  <button
                    type="button"
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground disabled:pointer-events-none disabled:opacity-40"
                    onClick={() => addSection(customSection)}
                    disabled={mutation.isPending || !customSection.trim()}
                    aria-label="Add section"
                    title="Add section"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
            </div>

            {blocks.map((section) => {
              const sectionKey = section?.key ?? "";
              const position = section ? sections.findIndex((candidate) => candidate.key === section.key) : -1;
              const lines = fields.flatMap((field, index) => (field.sectionKey === sectionKey ? [{ field, index }] : []));
              const title = section ? section.name || "this section" : sections.length ? "Other items" : "this bundle";
              const active = targetKey === sectionKey;
              const shut = folded.has(sectionKey);
              const sum = dayTotal(
                linesIn(sectionKey).map((line) => ({ rate: rateOf(line.productId, line.variantId), quantity: line.quantity })),
              );
              return (
                <section
                  key={sectionKey || "none"}
                  data-section={sectionKey || "none"}
                  aria-label={section ? `Section ${title}` : title}
                  onClick={() => setActiveKey(sectionKey)}
                  className={cn(
                    "rounded-xl border bg-muted/30 transition-colors duration-200",
                    active ? "border-primary/60" : "border-border",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-1.5 p-2">
                    <button
                      type="button"
                      onClick={() => toggleFold(sectionKey)}
                      className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-expanded={!shut}
                      aria-label={`${shut ? "Open" : "Close"} ${title}`}
                    >
                      <ChevronDown className={cn("size-4 transition-transform duration-200", shut && "-rotate-90")} />
                    </button>
                    {section ? (
                      <Input
                        value={section.name}
                        onChange={(event) => renameSection(section.key, event.target.value)}
                        maxLength={100}
                        aria-label="Section name"
                        title="Click to rename"
                        className="h-7 w-44 min-w-0 shrink border-transparent bg-transparent px-1.5 font-semibold hover:border-border"
                        disabled={mutation.isPending}
                      />
                    ) : (
                      <p className="min-w-0 px-1.5 text-sm font-semibold">
                        {sections.length ? "Other items" : "Products without a section"}
                      </p>
                    )}
                    <p className="tabular min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {lines.length} item{lines.length === 1 ? "" : "s"}
                      {sum ? ` · ${formatMoney(sum)} a day` : ""}
                    </p>
                    {active ? (
                      <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-semibold text-primary">
                        Adding here
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveKey(sectionKey)}
                        className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-primary"
                        aria-label={`Add products to ${title}`}
                      >
                        Add here
                      </button>
                    )}
                    {section ? (
                      <div className="flex shrink-0 text-muted-foreground">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          onClick={() => moveSection(position, position - 1)}
                          disabled={mutation.isPending || position === 0}
                          aria-label={`Move ${title} up`}
                          title="Move up"
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          onClick={() => moveSection(position, position + 1)}
                          disabled={mutation.isPending || position === sections.length - 1}
                          aria-label={`Move ${title} down`}
                          title="Move down"
                        >
                          <ArrowDown />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 hover:text-destructive"
                          onClick={() => removeSection(section)}
                          disabled={mutation.isPending}
                          aria-label={`Remove section ${title}`}
                          title="Remove section"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  {/* Hidden rather than removed when folded, so the quantity boxes stay part of the form. */}
                  <div className={cn("border-t border-border/60", shut && "hidden")}>
                    {lines.length ? (
                      <ul data-row={sectionKey || "none"} className="flex snap-x items-start gap-2.5 overflow-x-auto p-2.5">
                        {lines.map(({ field, index }) => {
                          const line = watched?.[index];
                          const rowError = errors.components?.[index]?.quantity?.message;
                          const variantId = line?.variantId ?? field.variantId;
                          const label = labelOf(field.productId, variantId);
                          const rate = rateOf(field.productId, variantId);
                          const lineTotal = dayTotal([{ rate, quantity: line?.quantity ?? "" }]);
                          return (
                            <li
                              key={field.id}
                              // Wider while its swap list is open.
                              className="flex w-40 shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm transition-[width] duration-200 has-[[data-swap-open]]:w-64"
                            >
                              <div className="relative">
                                <ColourProductPicture
                                  product={byId.get(field.productId)}
                                  variantId={variantId}
                                  colourId={line?.colourId}
                                  className="h-28 w-full"
                                />
                                <button
                                  type="button"
                                  className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-card/90 text-muted-foreground shadow hover:text-destructive"
                                  onClick={() => remove(index)}
                                  disabled={mutation.isPending}
                                  aria-label={`Remove ${label} from this bundle`}
                                  title="Remove from bundle"
                                >
                                  <X className="size-3.5" />
                                </button>
                              </div>
                              <div className="flex flex-col gap-1.5 p-2">
                                <p className="line-clamp-2 min-h-8 text-xs leading-4 font-medium" title={label}>
                                  {label}
                                  {isInactive(field.productId) ? <Badge className="ml-1 align-middle">Inactive</Badge> : null}
                                </p>
                                <p className="tabular text-xs font-semibold text-primary">
                                  {lineTotal ? `${formatMoney(lineTotal)} a day` : "\u00a0"}
                                </p>
                                <div className="flex h-8 items-center rounded-md border border-border">
                                  <button
                                    type="button"
                                    className="flex h-full w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-50"
                                    onClick={() => stepQuantity(index, -1)}
                                    disabled={mutation.isPending}
                                    aria-label={`One fewer ${label}`}
                                  >
                                    <Minus className="size-3.5" />
                                  </button>
                                  <input
                                    {...register(`components.${index}.quantity`)}
                                    inputMode="numeric"
                                    aria-label={`Quantity of ${label}`}
                                    aria-invalid={Boolean(rowError)}
                                    className="tabular h-full min-w-0 flex-1 bg-transparent text-center text-sm outline-none focus:bg-input aria-invalid:text-destructive"
                                    disabled={mutation.isPending}
                                  />
                                  <button
                                    type="button"
                                    className="flex h-full w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-50"
                                    onClick={() => stepQuantity(index, 1)}
                                    disabled={mutation.isPending}
                                    aria-label={`One more ${label}`}
                                  >
                                    <Plus className="size-3.5" />
                                  </button>
                                </div>
                                <p className="text-center text-[11px] text-muted-foreground">
                                  {unitLabel(byId.get(field.productId)?.rateType)}
                                </p>
                                {rowError ? <p className="text-xs text-destructive">{rowError}</p> : null}
                                <SetColourSelect
                                  productId={field.productId}
                                  value={line?.colourId ?? ""}
                                  label={label}
                                  disabled={mutation.isPending}
                                  onChange={(colourId) => setValue(`components.${index}.colourId`, colourId, { shouldDirty: true })}
                                />
                                <SwapEditor
                                  index={index}
                                  control={control}
                                  catalogue={catalogue}
                                  itemProductId={field.productId}
                                  itemVariantId={variantId}
                                  labelOf={labelOf}
                                  disabled={mutation.isPending}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="px-4 py-5 text-center text-xs text-muted-foreground">
                        {active ? "Press + on a product in the list to put it here." : "No products yet."}
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          <BundleProductLibrary
            open={libraryOpen}
            onToggle={() => setLibraryOpen((value) => !value)}
            catalogue={catalogue}
            loading={products.isPending}
            disabled={mutation.isPending}
            target={targetName}
            addedCount={(productId) => linesIn(targetKey).filter((line) => line.productId === productId).length}
            onAdd={addLine}
          />
        </div>
      </form>
    </Dialog>
  );
}

/** A titled card grouping related fields of the form. */
function Panel({
  icon,
  title,
  note,
  className,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  note: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("space-y-3 rounded-xl border border-border bg-muted/30 p-4", className)}>
      <header className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-4">
          {icon}
        </span>
        <div>
          <h3 className="text-sm leading-4 font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

/** One part of the event as a box to press: adds the section, or chooses it for the products added next. */
function SectionBox({
  name,
  icon: Icon,
  added,
  selected,
  count,
  disabled,
  onClick,
}: {
  name: string;
  icon: LucideIcon;
  added: boolean;
  selected: boolean;
  count: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      title={name}
      className={cn(
        "flex h-14 items-center gap-2.5 rounded-xl border px-2.5 text-left transition-all duration-200 disabled:opacity-60",
        selected
          ? "border-primary bg-primary/10 ring-1 ring-primary"
          : added
            ? "border-primary/40 bg-muted/60 hover:border-primary"
            : "border-dashed border-border hover:border-primary hover:bg-muted/40",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
          selected ? "bg-primary text-primary-foreground" : added ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-4 font-medium">{name}</span>
        <span className="block text-[11px] text-muted-foreground">
          {count ? `${count} item${count === 1 ? "" : "s"}` : added ? "Added" : "Tap to add"}
        </span>
      </span>
    </button>
  );
}

/** A field with its unit written inside its right edge. */
function Suffixed({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
        {unit}
      </span>
    </div>
  );
}

/**
 * The alternatives a customer may swap one bundle line for. Only the products listed here are
 * offered (curated, not "anything in the same category"). A product with variants is listed as one
 * of its variants.
 */
function SwapEditor({
  index,
  control,
  catalogue,
  itemProductId,
  itemVariantId,
  labelOf,
  disabled,
}: {
  index: number;
  control: Control<FormInput, unknown, FormOutput>;
  catalogue: ProductView[];
  itemProductId: string;
  itemVariantId: string;
  labelOf: (productId: string, variantId: string) => string;
  disabled: boolean;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: `components.${index}.swaps` });
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const picked = catalogue.find((product) => product.id === productId);

  const add = () => {
    if (!productId) {
      setError("Choose a product");
      return;
    }
    if (picked?.hasVariants && !variantId) {
      setError("Choose a variant");
      return;
    }
    if (productId === itemProductId && variantId === itemVariantId) {
      setError("A line cannot be its own alternative");
      return;
    }
    if (fields.some((swap) => swap.productId === productId && swap.variantId === variantId)) {
      setError("Already listed");
      return;
    }
    append({ productId, variantId });
    setProductId("");
    setVariantId("");
    setError(null);
  };

  return (
    <>
      <button
        type="button"
        className={cn(
          "flex h-7 w-full items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition-colors hover:bg-muted hover:text-primary",
          open || fields.length ? "text-primary" : "text-muted-foreground",
        )}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={`Swap options for ${labelOf(itemProductId, itemVariantId)} (${fields.length})`}
        title="Alternatives the customer may choose"
      >
        <ArrowLeftRight className="size-3.5" />
        Swap options{fields.length ? ` (${fields.length})` : ""}
      </button>
      {open ? (
        <div data-swap-open className="space-y-1.5 border-t border-border pt-2 text-xs">
          {fields.length ? (
            <div className="flex flex-wrap gap-1.5">
              {fields.map((swap, swapIndex) => (
                <Badge key={swap.id} variant="outline" className="gap-1">
                  {labelOf(swap.productId, swap.variantId)}
                  <button
                    type="button"
                    onClick={() => remove(swapIndex)}
                    disabled={disabled}
                    aria-label={`Remove swap option ${labelOf(swap.productId, swap.variantId)}`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}
            <div className="space-y-1.5">
              <Select
                value={productId}
                onChange={(event) => {
                  setProductId(event.target.value);
                  setVariantId("");
                  setError(null);
                }}
                disabled={disabled}
                aria-label={`Alternative product for ${labelOf(itemProductId, itemVariantId)}`}
                className="h-8 w-full text-xs"
              >
                <option value="">Alternative product…</option>
                {catalogue.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </Select>
              {picked?.hasVariants ? (
                <Select
                  value={variantId}
                  onChange={(event) => {
                    setVariantId(event.target.value);
                    setError(null);
                  }}
                  disabled={disabled}
                  aria-label="Alternative variant"
                  className="h-8 w-full text-xs"
                >
                  <option value="">Variant…</option>
                  {choosableVariants(picked).map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={add} disabled={disabled}>
                <Plus />
                Add alternative
              </Button>
            </div>
          {error ? <Alert tone="error" title={error} /> : null}
        </div>
      ) : null}
    </>
  );
}
