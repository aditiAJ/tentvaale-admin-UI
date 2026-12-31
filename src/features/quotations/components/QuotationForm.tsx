"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListPlus, Loader2, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { changeQuotationEventDate, createQuotation, quotationKeys, reviseOrder, updateQuotation } from "@/features/quotations/api";
import type { QuotationView } from "@/features/quotations/types";
import { listCategories, listCustomers, listProducts, masterDataKeys } from "@/features/master-data/api";
import { OneTimePhoto } from "@/features/quotations/components/OneTimePhoto";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import { paintMoney, repaintMessage } from "@/features/quotations/paint";
import { PaintPlanEditor, paintedIn, planEntries, planFromSources, shiftPlan } from "@/features/quotations/components/PaintPlanEditor";
import { useColourStock } from "@/features/quotations/colourStock";
import { ProductDialog } from "@/features/master-data/components/ProductDialog";
import { choosableVariants } from "@/features/master-data/variants";
import { useCan } from "@/features/auth";
import { listMiniBundles, miniBundleKeys } from "@/features/master-data/api/miniBundles";
import { NewSetCard, SavedSetHeader, newSetLines, newSetStockLines, swapsOf, type SetRate } from "@/features/quotations/components/MiniBundleSetRows";
import { bundleDiscountTotal, wholeNumber, type DiscountLine } from "@/features/quotations/miniSets";
import { BUNDLE_SECTION_PRESETS } from "@/features/master-data/bundles";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import type { ProductVariantView, ProductView } from "@/features/master-data/types";
import { dashboardKeys } from "@/features/dashboard/api";
import { ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { plannerRate, quotedMoney } from "@/lib/rate";
import { gstOn } from "@/lib/gst";
import { getCompany, settingsKeys } from "@/features/settings/api";
import { areaOf, bestFit } from "@/lib/area";
import { RATE_TYPES, RATE_TYPE_LABEL, ratePerDayLabel, unitLabel, type RateType } from "@/features/master-data/storefront";
import { amountField, isIsoDate, positiveIntegerField } from "@/lib/forms";
import { PageHeader } from "@/components/page-header";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { InventoryChip, SetStockBadge, StockSummary, type LineStock } from "@/features/quotations/components/InventoryChip";
import { calculationKeys, listCalculations, listCalculators } from "@/features/infra/api";
import { LineMaterials } from "@/features/infra/components/LineMaterials";
import { mandapSize, sharedLines } from "@/features/infra/calcs";
import { ProductPickerPanel, pictureOf, type ChosenProduct } from "@/features/quotations/components/ProductPickerPanel";
import { formatEventDate, formatTime } from "@/features/quotations/components/QuotationParts";
import { FunctionsCard, type FunctionValues } from "@/features/quotations/components/FunctionsCard";
import { useDateStock } from "@/features/quotations/useDateStock";

const schema = z.object({
  // The name is only what the dropdown shows; the customer is the id chosen there.
  customerName: z.string(),
  customerId: z.string().min(1, "Choose a customer"),
  eventDate: z
    .string()
    .refine((value) => value === "" || isIsoDate(value), "Enter a valid date")
    .transform((value) => (value === "" ? undefined : value)),
  // One amount for the whole booking: products no longer carry a deposit of
  // their own, so nothing on the lines can add up to one.
  securityDeposit: amountField("Security deposit"),
  // Entered by staff; blank means none. The total the customer sees is items + delivery + transportation + installation - discount.
  deliveryCharge: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 500 or 500.50")
    .transform((v) => (v === "" ? 0 : Number(v))),
  // The discount box holds either a rupee amount or a percentage, whichever `discountType` says (MOM-14).
  transportationCharge: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 500 or 500.50")
    .transform((v) => (v === "" ? 0 : Number(v))),
  installationCharge: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 500 or 500.50")
    .transform((v) => (v === "" ? 0 : Number(v))),
  discountType: z.enum(["FLAT", "PERCENT"]),
  discountAmount: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 500 or 500.50")
    .transform((v) => (v === "" ? 0 : Number(v))),
  // Last day the quotation can be offered. Blank: the backend applies its default (15 days).
  validUntil: z
    .string()
    .refine((value) => value === "" || isIsoDate(value), "Enter a valid date")
    .transform((value) => (value === "" ? undefined : value)),
  functions: z.array(
    z.object({
      key: z.string(),
      name: z.string().trim().min(1, "Give the function a name").max(200, "Maximum 200 characters"),
      date: z.string().refine((value) => value === "" || isIsoDate(value), "Enter a valid date"),
      startTime: z.string(),
      venue: z.string().trim().max(500, "Maximum 500 characters"),
    }),
  ),
  lines: z
    .array(
      z.object({
        // "" for a line added in this form. Set for a line the quotation
        // already has; staff can change that saved rate below.
        lineId: z.string(),
        // A catalogue product's id; empty for a one-time line (checked below).
        productId: z.string(),
        // Required, by the check on submit, for a product that has variants.
        variantId: z.string(),
        quantity: positiveIntegerField("Quantity"),
        rentalDays: positiveIntegerField("Rental days"),
        unitRatePerDay: amountField("Rate per day").refine(
          (value) => value <= 99999999.99,
          "Rate per day must not exceed 99999999.99",
        ),
        rateOverride: z.boolean(),
        // A one-time line is quoted by the name and rate typed here, not taken from the catalogue.
        oneTime: z.boolean(),
        // A one-time line's own category and picture; "" for none.
        category: z.string(),
        imageUrl: z.string(),
        oneTimeName: z.string().trim().max(200, "Maximum 200 characters"),
        oneTimeRateType: z.enum(RATE_TYPES),
        // The function the line is for ("" for none).
        functionKey: z.string(),
        // The part of the event the line is for ("Entry Gate", "Stage"); "" for none. Only grouping: prices stay.
        section: z.string().trim().max(100, "Maximum 100 characters"),
        // What the line is for; optional.
        remark: z.string().trim().max(300, "Maximum 300 characters"),
        // The colour of a paintable product; "" for none. Required by the check on submit.
        colourId: z.string(),
        // The colour plan: whether the line has one, and the units typed per colour to paint over.
        planOn: z.boolean(),
        plan: z.record(z.string(), z.string()),
      }).superRefine((line, context) => {
        if (line.oneTime) {
          if (!line.oneTimeName) context.addIssue({ code: "custom", path: ["oneTimeName"], message: "Give the product a name" });
        } else if (!line.productId) {
          context.addIssue({ code: "custom", path: ["productId"], message: "Choose a product" });
        }
      }),
    ),
  // Why an order is being changed (order edit only; required there).
  reason: z.string().trim().max(500, "Maximum 500 characters"),
  // Sets of a Mini Bundle being added; the server turns each into its lines.
  newSets: z.array(
    z.object({
      miniBundleId: z.string(),
      sets: positiveIntegerField("Sets"),
      rentalDays: positiveIntegerField("Days"),
      swaps: z.array(z.string()),
      functionKey: z.string().optional(),
    }),
  ),
}).superRefine((value, context) => {
  // The quotation document tells functions apart by name and date, so two alike would be shown as one.
  const seen = new Set<string>();
  value.functions.forEach((fn, index) => {
    const key = `${fn.name.toLowerCase()}|${fn.date}`;
    if (fn.name && seen.has(key)) {
      context.addIssue({ code: "custom", path: ["functions", index, "name"], message: "There is already a function with this name and date" });
    }
    seen.add(key);
  });
  if (value.lines.length + value.newSets.length === 0) {
    context.addIssue({ code: "custom", path: ["lines"], message: "A quotation needs at least one line" });
  }
  if (value.discountType === "PERCENT" && value.discountAmount > 100) {
    context.addIssue({ code: "custom", path: ["discountAmount"], message: "A percentage is between 0 and 100" });
  }
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

const emptyLine = () => ({
  lineId: "",
  productId: "",
  variantId: "",
  quantity: "1",
  rentalDays: "1",
  unitRatePerDay: "",
  rateOverride: false,
  oneTime: false,
  category: "",
  imageUrl: "",
  oneTimeName: "",
  oneTimeRateType: "Qty" as const,
  remark: "",
  colourId: "",
  planOn: false,
  plan: {} as Record<string, string>,
  functionKey: "",
  section: "",
});

/** A line's section as typed, trimmed; "" for none. */
const sectionName = (line: { section?: string } | undefined) => (line?.section ?? "").trim();

/** How lines already saved tell their functions apart; the same rule as the quotation document. */
const functionKeyOf = (line: { functionName?: string | null; functionDate?: string | null }) =>
  line.functionName ? `${line.functionName}|${line.functionDate ?? ""}` : "";

function functionsOf(lines: QuotationView["lines"]): FunctionValues[] {
  const found = new Map<string, FunctionValues>();
  for (const line of lines) {
    const key = functionKeyOf(line);
    if (key && !found.has(key)) {
      found.set(key, {
        key,
        name: line.functionName ?? "",
        date: line.functionDate ?? "",
        startTime: line.functionStartTime ?? "",
        venue: line.functionVenue ?? "",
      });
    }
  }
  return [...found.values()];
}

/** Today plus the backend's default validity, as yyyy-MM-dd, shown so staff can see and change it. */
const defaultValidUntil = () => {
  const date = new Date();
  date.setDate(date.getDate() + 15);
  return date.toISOString().slice(0, 10);
};

/** The one box holds a rupee amount or a percentage; the request says which, and carries only that one. */
const discountRequest = (values: { discountType: "FLAT" | "PERCENT"; discountAmount: number }) =>
  values.discountType === "PERCENT"
    ? { discountType: "PERCENT" as const, discountPercent: values.discountAmount }
    : { discountType: "FLAT" as const, discountAmount: values.discountAmount };


/** What an order's stage lets change, in a line; the server checks the same. Nothing to say while it is confirmed. */
function stageNote(stage: string | undefined): string | null {
  switch (stage) {
    case "DISPATCHED":
    case "INSTALLATION":
      return "Goods have gone out: an item on an open truck challan stays until the challan is changed. If fewer pieces really went than were recorded, enter what went: you are asked before the sent record and stock are corrected."
        + (stage === "INSTALLATION" ? " Paintable items cannot be added now." : "");
    case "RETURNED":
    case "COMPLETED":
      return "The goods have come back. Items that were never sent can be reduced or removed (painted items cannot), also when they were recorded as sent by mistake, but nothing can be added or increased. Rates, days, charges, the discount and one-time lines (for example a damage charge) can change.";
    default:
      return null;
  }
}

/** A small caption over one field of a line, so every line says what its boxes are. */
function LineField({ caption, className, children }: { caption: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1", className)}>
      <span className="block text-xs font-medium text-muted-foreground">{caption}</span>
      {children}
    </div>
  );
}

function EstimateRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-6">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular">{formatMoney({ amount, currency: "INR" })}</span>
    </div>
  );
}

/**
 * The order a converted quotation belongs to, when the form changes the order (ADR-022). The money figures are those of
 * the order's payments, for the warnings shown before saving; absent when the user may not see payments.
 */
export interface OrderRevisionContext {
  orderId: string;
  orderNumber: string;
  /** The order's status: what it lets change is told in a line on the form. */
  stage?: string;
  /** Verified rental money the order holds (less what already went onto a credit note). */
  held?: number;
  /** Credit notes applied to the order. */
  creditApplied?: number;
  /** What the agreed instalments add up to. */
  scheduleTotal?: number;
  /**
   * Painting beyond a colour plan that was charged at dispatch. It is on the order only, never on the quotation, and an
   * edit keeps it, so the form adds it to its estimate.
   */
  keptRepaint?: number;
}

/**
 * Raises a quotation, or edits one that has not been converted. With `revision`, changes a confirmed order through its
 * quotation instead: the customer, event date and deposit are fixed, a reason is required, and the order and quotation
 * change together.
 *
 * The line totals shown are an estimate: the server stores the final result,
 * using catalogue/trade pricing unless staff explicitly override a line rate.
 * Existing lines keep their saved rate unless staff changes it. Choosing a
 * different product for an existing line makes it a new line, priced afresh.
 */
export function QuotationForm({ existing, revision }: { existing?: QuotationView; revision?: OrderRevisionContext }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  // The length and width boxes of an area line, as typed; until one is typed they show the best whole-number fit of the area.
  const [sides, setSides] = useState<Record<string, { length: string; width: string }>>({});
  // Back or Cancel with unsaved changes asks first; this holds the step to take once the user says to discard them.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  // "Add new product" from a line: which line, and what had been typed in its box (the new product's name to start with).
  const [newProductFor, setNewProductFor] = useState<{ index: number; name: string } | null>(null);
  // Offered only to someone who may add a product, or a customer.
  const canCreateProducts = useCan("PRODUCT_ADD");
  const canAddCustomer = useCan("CUSTOMER_ADD");

  const products = useQuery({
    queryKey: masterDataKeys.products,
    queryFn: ({ signal }) => listProducts(signal),
  });
  const customers = useQuery({
    queryKey: masterDataKeys.customers,
    queryFn: ({ signal }) => listCustomers(signal),
  });

  // The company's GST rate and state, for the running GST in the estimate; the server works out the saved figure.
  const company = useQuery({ queryKey: settingsKeys.company, queryFn: ({ signal }) => getCompany(signal) });

  const productsById = useMemo(
    () => new Map((products.data ?? []).map((product) => [product.id, product])),
    [products.data],
  );

  const storedLines = useMemo(
    () => new Map((existing?.lines ?? []).map((line) => [line.id, line])),
    [existing],
  );

  const {
    control,
    register,
    handleSubmit,
    getValues,
    reset,
    setValue,
    setError,
    setFocus,
    formState: { errors, isDirty },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: existing
      ? {
          customerName: existing.customerName,
          customerId: existing.customerId ?? "",
          eventDate: existing.eventDate ?? "",
          validUntil: existing.validUntil ?? "",
          securityDeposit: String(Number(existing.totalSecurityDeposit.amount)),
          deliveryCharge: existing.deliveryCharge ? String(Number(existing.deliveryCharge.amount)) : "",
          transportationCharge: existing.transportationCharge ? String(Number(existing.transportationCharge.amount)) : "",
          installationCharge: existing.installationCharge ? String(Number(existing.installationCharge.amount)) : "",
          discountType: existing.discountType ?? "FLAT",
          // A percentage discount shows the percentage that was typed, not the rupees it came to.
          discountAmount:
            existing.discountType === "PERCENT" && existing.discountPercent != null
              ? String(Number(existing.discountPercent))
              : existing.discountAmount
                ? String(Number(existing.discountAmount.amount))
                : "",
          lines: existing.lines.map((line) => ({
            lineId: line.id,
            productId: line.productId,
            variantId: line.variantId ?? "",
            quantity: String(line.quantity),
            rentalDays: String(line.rentalDays),
            unitRatePerDay: String(Number(line.unitRatePerDay.amount)),
            rateOverride: false,
            oneTime: Boolean(line.oneTime),
            oneTimeName: line.oneTime ? line.productName : "",
            category: line.oneTime ? (line.categoryName ?? "") : "",
            imageUrl: line.oneTime ? (line.imageUrl ?? "") : "",
            oneTimeRateType: line.rateType ?? "Qty",
            remark: line.remark ?? "",
            colourId: line.paint ? String(line.paint.colourId) : "",
            planOn: line.paint?.sources != null,
            plan: planFromSources(line.paint?.sources),
            functionKey: functionKeyOf(line),
            section: line.bundleSection ?? "",
          })),
          functions: functionsOf(existing.lines),
          newSets: [],
          reason: "",
        }
      : {
          customerName: "",
          customerId: "",
          eventDate: "",
          validUntil: defaultValidUntil(),
          securityDeposit: "",
          deliveryCharge: "",
          transportationCharge: "",
          installationCharge: "",
          discountType: "FLAT",
          discountAmount: "",
          lines: [emptyLine()],
          functions: [],
          newSets: [],
          reason: "",
        },
  });

  const { fields, prepend, remove, replace } = useFieldArray({ control, name: "lines" });
  const newSets = useFieldArray({ control, name: "newSets" });
  const [pickingSet, setPickingSet] = useState(false);
  const miniBundles = useQuery({
    queryKey: miniBundleKeys.all,
    queryFn: ({ signal }) => listMiniBundles(signal),
  });
  const miniBundlesById = new Map((miniBundles.data ?? []).map((bundle) => [bundle.id, bundle]));
  // Only one that is switched on and whole can be quoted; the server checks this again.
  const quotableSets = (miniBundles.data ?? []).filter((bundle) => bundle.active && bundle.unavailableReasons.length === 0);

  const [picking, setPicking] = useState(false);
  // The function the product picker is adding to ("" for none).
  const [pickingFor, setPickingFor] = useState("");

  // Watched rather than read on submit, because the running estimate is the
  // only feedback there is while the quotation is being built. useWatch rather
  // than form.watch: watch() hands back a function the React Compiler cannot
  // memoize safely, so using it opts this whole component out of compilation.
  const watchedLines = useWatch({ control, name: "lines" });
  const watchedCustomerId = useWatch({ control, name: "customerId" });
  const watchedSets = useWatch({ control, name: "newSets" }) ?? [];
  const watchedEventDate = useWatch({ control, name: "eventDate" });
  const functions = useWatch({ control, name: "functions" }) ?? [];

  // A quotation belongs to a customer record by id (its order, deposit and credit notes all hang off it), so the customer is
  // chosen from the list by id. Editing starts on the quotation's own customer even if they have since been renamed.
  const selectedCustomer = (customers.data ?? []).find((customer) => customer.id === watchedCustomerId);
  const customerOptions: SearchSelectOption[] = (customers.data ?? []).map((customer) => ({
    value: customer.id,
    label: customer.fullName,
    hint: [customer.email, customer.phone].filter(Boolean).join(" · "),
    keywords: `${customer.email ?? ""} ${customer.phone ?? ""}`,
  }));

  // "Add customer" in the dropdown goes to the customer form and comes back here with the new customer chosen. What has been
  // filled in so far is kept for the trip (see the restore effect below), so the lines are not lost.
  const pathname = usePathname();
  const search = useSearchParams();
  const addCustomer = (typed: string) => {
    try {
      sessionStorage.setItem("quotation-draft", JSON.stringify({ path: pathname, values: getValues() }));
    } catch {
      // Private window or blocked storage: the customer is still added and chosen, only the lines are not kept.
    }
    // The edit page names its quotation in the query (`?id=`), which has to come back too.
    const params = new URLSearchParams({ new: "1", returnTo: existing ? `${pathname}?id=${existing.id}` : pathname });
    if (typed) params.set("name", typed);
    router.push(`/master-data/customers?${params.toString()}`);
  };
  useEffect(() => {
    const params = new URLSearchParams(search.toString());
    if (params.get("restore") !== "1") return;
    try {
      const draft = JSON.parse(sessionStorage.getItem("quotation-draft") ?? "null") as { path: string; values: FormInput } | null;
      sessionStorage.removeItem("quotation-draft");
      if (draft?.path === pathname) reset({ ...draft.values, customerId: params.get("customerId") ?? draft.values.customerId });
      else if (params.get("customerId")) setValue("customerId", params.get("customerId") as string);
    } catch {
      if (params.get("customerId")) setValue("customerId", params.get("customerId") as string);
    }
  }, [pathname, search, reset, setValue]);

  // An event planner is quoted the product's wholesale rate, moved by their own discount (20 unless staff set another, and 20
  // is the wholesale rate itself); anyone else, retail.
  const plannerPercent =
    selectedCustomer?.accountType === "EVENT_PLANNER" ? (selectedCustomer.plannerDiscountPercent ?? 20) : 0;
  const customerPercent =
    selectedCustomer && selectedCustomer.accountType !== "EVENT_PLANNER" ? (selectedCustomer.customerDiscountPercent ?? 0) : 0;

  /** What this customer is quoted for a product (or one of its variants): retail, or an event planner's wholesale-based rate. */
  const quotedFor = (product: ProductView, variant?: ProductVariantView): number => {
    const source = variant ?? product;
    const retail = Number(source.retailRate.amount);
    if (plannerPercent) return plannerRate(retail, Number(source.wholesaleRate.amount), plannerPercent);
    // A regular customer's own percentage off retail (same rounding as the backend: two decimals).
    return customerPercent ? Math.round(retail * (100 - customerPercent)) / 100 : retail;
  };

  /** The per-day rate a line is priced at, or null until it has a product. */
  const rateFor = (
    line: { lineId: string; productId: string; variantId?: string; unitRatePerDay?: string; oneTime?: boolean } | undefined,
  ) => {
    // A one-time line is priced at exactly what was typed, and has no catalogue rate to fall back on.
    if (line?.oneTime) {
      const typedRate = Number(line.unitRatePerDay);
      return line.unitRatePerDay?.trim() && Number.isFinite(typedRate) ? typedRate : null;
    }
    if (!line?.productId) return null;
    if (line.unitRatePerDay?.trim()) {
      const enteredRate = Number(line.unitRatePerDay);
      return Number.isFinite(enteredRate) ? enteredRate : null;
    }
    const stored = line.lineId ? storedLines.get(line.lineId) : undefined;
    if (stored && stored.productId === line.productId) return Number(stored.unitRatePerDay.amount);
    const product = productsById.get(line.productId);
    if (!product) return null;
    // An estimate: the server prices the line (a variant's own rate, less an event planner's discount) and the
    // saved quotation shows the final figure.
    const variant = line.variantId ? product.variants?.find((v) => v.id === line.variantId) : undefined;
    return quotedFor(product, variant);
  };

  /** How a line is charged: what it was priced at when saved, else the chosen product's own setting. */
  const rateTypeFor = (
    line: { lineId: string; productId: string; oneTime?: boolean; oneTimeRateType?: RateType } | undefined,
  ) => {
    if (line?.oneTime) return line.oneTimeRateType ?? "Qty";
    if (!line?.productId) return null;
    const stored = line.lineId ? storedLines.get(line.lineId) : undefined;
    if (stored && stored.productId === line.productId && stored.rateType) return stored.rateType;
    return productsById.get(line.productId)?.rateType ?? null;
  };

  /** The sides a saved area line was typed with, for as long as it still has the area they were saved with. */
  const savedSides = (line: { lineId?: string; quantity?: string | number } | undefined) => {
    const saved = line?.lineId ? storedLines.get(line.lineId) : undefined;
    if (!saved || saved.lengthFt == null || saved.widthFt == null || String(saved.quantity) !== String(line?.quantity)) return null;
    return { length: String(saved.lengthFt), width: String(saved.widthFt) };
  };

  const priceLine = (line: FormInput["lines"][number] | undefined) => {
    const rate = rateFor(line);
    if (rate === null || !line) return null;
    const count = Number(line.quantity);
    const days = Number(line.rentalDays);
    if (!Number.isInteger(count) || !Number.isInteger(days) || count < 1 || days < 1) return null;
    return rate * count * days;
  };

  // A paintable product's palette and rate (ADR-019), read once for each product on the quotation.
  const lineProducts = [...new Set(watchedLines.flatMap((line) => (!line.oneTime && line.productId ? [line.productId] : [])))];
  const finishes = useQueries({
    queries: lineProducts.map((productId) => ({
      queryKey: finishKey(productId),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProductFinish(productId, signal),
      enabled: !IS_MOCK,
    })),
  });
  const finishOf = (productId: string | undefined) => (productId ? finishes[lineProducts.indexOf(productId)]?.data : undefined);

  /** The saved paint of a line that is still the saved line of its product. */
  const heldPaint = (line: { lineId?: string; productId?: string } | undefined) => {
    const saved = line?.lineId ? storedLines.get(line.lineId) : undefined;
    return saved && saved.productId === line?.productId ? (saved.paint ?? null) : null;
  };

  /**
   * What a line can be painted: the product's colours (and the saved one, if it has since left the palette), the charge
   * per unit of the one chosen, and whether one must be chosen. Null for a line that has no colour at all.
   */
  const paintFor = (line: FormInput["lines"][number] | undefined) => {
    if (!line || line.oneTime || !line.productId) return null;
    const finish = finishOf(line.productId);
    const held = heldPaint(line);
    const paintable = finish?.finishMode === "PAINTABLE";
    if (!paintable && !held) return null;
    const colours = (paintable ? finish.colours : []).map((c) => ({ id: String(c.colourId), name: c.name, rate: Number(c.repaintRate ?? finish?.repaintRate ?? 0) }));
    if (held && !colours.some((c) => c.id === String(held.colourId))) colours.push({ id: String(held.colourId), name: held.colour, rate: Number(held.rate) });
    // The saved colour keeps the rate it was quoted at; another colour is priced at today's.
    const rate = held && line.colourId === String(held.colourId) ? Number(held.rate) : (colours.find((c) => c.id === line.colourId)?.rate ?? null);
    // A line saved without a colour (quoted before the product became paintable) may stay as it is.
    const required = paintable && !(line.lineId && !held && storedLines.get(line.lineId)?.productId === line.productId);
    return { colours, rate, required };
  };

  const repaintCharge = (line: FormInput["lines"][number] | undefined) => {
    const rate = paintFor(line)?.rate ?? null;
    const count = Number(line?.quantity);
    if (rate === null || !Number.isInteger(count) || count < 1) return 0;
    // With a plan only the units painted over are charged; without one, every unit.
    const units = line?.planOn ? paintedIn(line.plan ?? {}, line.colourId) : count;
    return Math.round(rate * units * 100) / 100;
  };

  /** What a line sends as its plan: the plan when it has one; nothing otherwise, which keeps a saved line's. */
  const planOf = (line: { planOn: boolean; plan: Record<string, string>; colourId: string; oneTime: boolean }) =>
    !line.oneTime && line.colourId && line.planOn ? planEntries(line.plan ?? {}, line.colourId) : undefined;

  /** A side typed: both sides known gives the area, which goes into the line. */
  const changeSide = (
    id: string,
    index: number,
    current: { length: string; width: string },
    which: "length" | "width",
    value: string,
  ) => {
    const next = { ...current, [which]: value };
    setSides((previous) => ({ ...previous, [id]: next }));
    const area = areaOf(next.length, next.width);
    if (area !== null) setValue(`lines.${index}.quantity`, String(area), { shouldValidate: true, shouldDirty: true });
  };

  /** An area typed: the sides show the whole-number fit nearest a square, or empty when there is none. */
  const followArea = (id: string, value: string) => {
    const fit = /^\d+$/.test(value) ? bestFit(Number(value)) : null;
    setSides((previous) => ({ ...previous, [id]: { length: fit ? String(fit[0]) : "", width: fit ? String(fit[1]) : "" } }));
  };

  const watchedDelivery = Number(useWatch({ control, name: "deliveryCharge" })) || 0;
  const watchedTransportation = Number(useWatch({ control, name: "transportationCharge" })) || 0;
  const watchedInstallation = Number(useWatch({ control, name: "installationCharge" })) || 0;
  const watchedDiscount = Number(useWatch({ control, name: "discountAmount" })) || 0;
  const watchedDiscountType = useWatch({ control, name: "discountType" });
  /** What a new set's item is quoted at per day for this customer. */
  const setRate: SetRate = (choice) => {
    const product = productsById.get(choice.productId);
    if (!product) return choice.dailyRate;
    return quotedFor(product, product.hasVariants ? product.variants?.find((v) => v.id === choice.variantId) : undefined);
  };

  /** A saved line that paints units over keeps its plan in step with a new quantity; the numbers stay editable. */
  const followPlan = (index: number, typed: string) => {
    const line = getValues(`lines.${index}`);
    const saved = line.lineId ? storedLines.get(line.lineId) : undefined;
    const quantity = Number(typed);
    if (!saved?.paint || String(saved.paint.colourId) !== line.colourId || !Number.isInteger(quantity) || quantity < 1) return;
    const plan = shiftPlan(saved.paint.sources, quantity - saved.quantity, quantity);
    if (plan) setValue(`lines.${index}.plan`, plan, { shouldDirty: true });
  };

  /** The saved line a form line still is, when it belongs to a Mini Bundle's sets. */
  const setLineOf = (line: { lineId?: string; productId?: string } | undefined) => {
    const saved = line?.lineId ? storedLines.get(line.lineId) : undefined;
    return saved?.miniBundle && saved.productId === line?.productId ? saved : undefined;
  };

  const newLines = watchedSets.flatMap((set, index) =>
    newSetLines(miniBundlesById.get(set.miniBundleId), set, setRate, `new-${index}`),
  );
  const itemsEstimate =
    watchedLines.reduce((running, line) => running + (priceLine(line) ?? 0), 0) +
    newLines.reduce((running, line) => running + line.amount, 0);
  // A percentage comes off the items after the bundle discounts, as the backend works it out. A line keeps its bundle
  // only while it is still the saved line of that product.
  const bundleDiscounts = bundleDiscountTotal([
    ...watchedLines.map((line): DiscountLine => {
      const saved = line.lineId ? storedLines.get(line.lineId) : undefined;
      const kept = saved && saved.productId === line.productId ? saved : undefined;
      return { groupId: kept?.bundleGroupId, percent: kept?.bundleDiscountPercent, amount: priceLine(line) ?? 0 };
    }),
    ...newLines,
  ]);
  const discountEstimate =
    watchedDiscountType === "PERCENT"
      ? Math.round(Math.max(itemsEstimate - bundleDiscounts, 0) * Math.min(watchedDiscount, 100)) / 100
      : watchedDiscount;
  // GST is charged on the items after discounts and also on the repaint, delivery, transportation and installation charges.
  // Repaint charges are never discounted.
  const repaintEstimate = watchedLines.reduce((running, line) => running + repaintCharge(line), 0);
  const taxable = Math.max(itemsEstimate - bundleDiscounts - discountEstimate, 0);
  // An order keeps the GST rate and split it was confirmed with; anything else is quoted at the company's rate today.
  const orderTax = revision ? existing?.tax : undefined;
  const gstRate = orderTax?.rate != null ? orderTax.rate : company.data?.gstRate;
  // Painting charged at dispatch beyond a colour plan stays on the order when it is edited (no discount, GST like the rest).
  const keptRepaint = revision?.keptRepaint ?? 0;
  const chargesEstimate = repaintEstimate + keptRepaint + watchedDelivery + watchedTransportation + watchedInstallation;
  const taxableAll = taxable + chargesEstimate;
  const gst =
    orderTax?.rate != null
      ? gstOn(taxableAll, orderTax.rate, "same", orderTax.intraState ? "same" : "other")
      : gstOn(taxableAll, company.data?.gstRate, company.data?.state, selectedCustomer?.state);
  const calculatedPaise = Math.round((taxableAll + (gst?.total ?? 0)) * 100);
  const estimate = Math.round(calculatedPaise / 100);
  const roundOffEstimate = (estimate * 100 - calculatedPaise) / 100;

  // The Inventory column: each line's stock on the event date, asked for once typing has paused. A one-time line has no
  // stock and is always available; a line with no product yet, or a product with variants and none chosen, waits.
  const stockLines = fields.flatMap((field, index) => {
    const line = watchedLines[index];
    const count = Number(line?.quantity);
    const days = Number(line?.rentalDays);
    if (!line?.productId || line.oneTime || !Number.isInteger(count) || count < 1 || !Number.isInteger(days) || days < 1) return [];
    if (productsById.get(line.productId)?.hasVariants && !line.variantId) return [];
    const functionDate = functions.find((fn) => fn.key === line.functionKey)?.date || undefined;
    return [{ key: field.id, productId: line.productId, variantId: line.variantId || undefined, quantity: count, rentalDays: days, functionDate }];
  });
  // The items of sets being added are checked after the lines, so they see what the lines leave free.
  const newSetStocks = newSets.fields.map((field, index) => {
    const values = watchedSets[index];
    return (values ? newSetStockLines(miniBundlesById.get(values.miniBundleId), values) : []).map((part, position) => ({
      ...part,
      key: `${field.id}:${position}`,
    }));
  });
  // Free units per colour on each paintable line's days, for its colour plan (repaint refinement).
  const colourStock = useColourStock({
    eventDate: watchedEventDate || undefined,
    excludeQuotationId: existing?.id,
    lines: fields.flatMap((field, index) => {
      const line = watchedLines[index];
      const count = Number(line?.quantity);
      const days = Number(line?.rentalDays);
      if (!line?.colourId || line.oneTime || !line.productId || !Number.isInteger(count) || count < 1 || !Number.isInteger(days) || days < 1) return [];
      if (finishOf(line.productId)?.finishMode !== "PAINTABLE") return [];
      const functionDate = functions.find((fn) => fn.key === line.functionKey)?.date || undefined;
      return [{
        key: field.id,
        productId: line.productId,
        colourId: line.colourId,
        quantity: count,
        rentalDays: days,
        functionDate,
        plan: line.planOn ? planEntries(line.plan ?? {}, line.colourId) : undefined,
      }];
    }),
  });

  // Materials for a mandap, stage, panelling, truss or barricade line (ADR-024): worked out for the saved quotation, or
  // for the order while an order is being edited (its calculations moved to it when it was made).
  const seesInfra = useCan("INFRA_VIEW");
  const infraLink = revision ? { orderId: revision.orderId } : existing ? { quotationId: existing.id } : null;
  const calculators = useQuery({
    queryKey: ["infra", "calculators"],
    queryFn: ({ signal }) => listCalculators(signal),
    enabled: seesInfra,
  });
  const lineCalculations = useQuery({
    queryKey: calculationKeys.of(infraLink ?? {}),
    queryFn: ({ signal }) => listCalculations(signal, infraLink ?? undefined),
    enabled: seesInfra && Boolean(infraLink),
  });
  /** The size a line's mandap is worked out from, as saved: the materials are for the saved line. */
  const mandapSizeOf = (line: (typeof watchedLines)[number]) => {
    const stored = line.lineId ? storedLines.get(line.lineId) : undefined;
    const saved = stored?.productId === line.productId ? stored : undefined;
    return mandapSize(calculators.data, {
      productId: line.productId,
      variantId: line.variantId,
      rateType: rateTypeFor(line),
      quantity: saved?.quantity ?? line.quantity,
      lengthFt: saved?.lengthFt,
      widthFt: saved?.widthFt,
    });
  };
  // What a line's materials are worked out for: lines of the same product, variant and function share one calculation.
  // A line priced by the piece is that many structures; one priced by area or length is one, and each size of a mandap
  // priced by area is worked out on its own.
  const materialsLine = (line: (typeof watchedLines)[number], rateType: string | null, fn?: { name: string; date: string }) => {
    const size = mandapSizeOf(line);
    const shared = sharedLines(
      watchedLines
        .filter((other) => other?.productId && !other.oneTime && !setLineOf(other))
        .map((other) => ({
          productId: other.productId,
          variantId: other.variantId,
          functionName: functions.find((candidate) => candidate.key === other.functionKey)?.name,
          quantity: other.quantity,
          rentalDays: other.rentalDays,
          size: size ? mandapSizeOf(other) : undefined,
        })),
      { productId: line.productId!, variantId: line.variantId, functionName: fn?.name, size },
      !rateType || rateType === "Qty",
    );
    return {
      productId: line.productId!,
      variantId: line.variantId || undefined,
      productName: productsById.get(line.productId!)?.name ?? "this line",
      units: shared.units,
      feet: rateType === "RFt" ? shared.total : undefined,
      size,
      shared: shared.count,
      rentalDays: shared.rentalDays,
      functionName: fn?.name || undefined,
      functionDate: fn?.date || undefined,
    };
  };
  // A calculation whose line was removed (or whose product or function changed) has no line to sit under.
  const goneMaterials = (lineCalculations.data ?? []).filter((c) => c.status !== "RELEASED" && c.lineChange?.gone);

  const stock = useDateStock({
    eventDate: watchedEventDate || undefined,
    excludeQuotationId: existing?.id,
    lines: [
      ...stockLines,
      ...newSetStocks.flat().map(({ key, productId, variantId, quantity, rentalDays }) => ({
        key,
        productId,
        variantId,
        quantity,
        rentalDays,
      })),
    ],
  });
  const stockOf = (key: string): LineStock => ({
    checkable: true,
    result: stock.results.get(key),
    needsDate: !watchedEventDate,
    pending: stock.pending,
    failed: stock.failed,
  });
  const lineStocks: LineStock[] = fields.map((field, index) => ({
    oneTime: Boolean(watchedLines[index]?.oneTime),
    checkable: stockLines.some((candidate) => candidate.key === field.id),
    result: stock.results.get(field.id),
    needsDate: !watchedEventDate,
    pending: stock.pending,
    failed: stock.failed,
  }));

  // Match the Admin Products search fields so staff can find products by SKU,
  // generic name, category, sub-category or storefront facets.
  // Left to the React Compiler to memoize: the hint follows the chosen customer, which is not a stable dependency.
  const productOptions: SearchSelectOption[] = (products.data ?? []).map((product) => ({
      value: product.id,
      label: product.name,
      hint: `${formatMoney(quotedMoney(product.retailRate, product.wholesaleRate, plannerPercent))} ${ratePerDayLabel(product.rateType)}`,
      // The small picture where there is one: a list of fifty full-size photos would be slow to open.
      image: pictureOf(product.media),
      keywords: [
        product.sku,
        product.skuOwner,
        product.genericName,
        product.categoryName ?? "",
        product.subCategoryName ?? "",
        ...(product.colours ?? []),
        ...(product.materials ?? []),
        ...(product.fabrics ?? []),
        ...(product.moods ?? []),
        ...(product.themes ?? []),
      ].join(" "),
  }));
  /**
   * Products chosen in the picker become lines, each priced afresh as the dropdown does. A line still empty (nothing
   * chosen on it yet) makes way for them, so picking into a new quotation does not leave a blank first row.
   */
  const addChosen = (chosen: ChosenProduct[]) => {
    const all = getValues("lines");
    const kept = all.filter((line) => line.productId || line.oneTime);
    // With no function chosen, they join the group now on top so they show there rather than after the other groups.
    const top = kept[byFunction(kept, getValues("functions"))[0]];
    const where = pickingFor ? { functionKey: pickingFor, section: "" } : { functionKey: top?.functionKey ?? "", section: top?.section ?? "" };
    const added = chosen.map(({ productId, variantId, quantity }) => {
      const product = productsById.get(productId);
      const variant = variantId ? product?.variants?.find((candidate) => candidate.id === variantId) : undefined;
      return {
        ...emptyLine(),
        productId,
        variantId: variantId ?? "",
        quantity: String(quantity),
        unitRatePerDay: product ? String(quotedFor(product, variant)) : "0",
        ...where,
      };
    });
    replace([...added, ...kept]);
  };

  /**
   * A new line goes on top, where staff are looking, not at the bottom of a long list. Lines are shown by function then
   * section, so it joins the group of the line now at the top; otherwise it would be placed after the other groups.
   */
  const addLine = () => {
    const current = getValues("lines");
    const top = current[byFunction(current, getValues("functions"))[0]];
    prepend({ ...emptyLine(), functionKey: top?.functionKey ?? "", section: top?.section ?? "" });
  };

  /** Adds one set; a line nothing has been chosen on makes way, as when picking products. */
  const addSet = (miniBundleId: string) => {
    const bundle = miniBundlesById.get(miniBundleId);
    if (!bundle) return;
    const lines = getValues("lines");
    const kept = lines.filter((line) => line.productId || line.oneTime);
    if (kept.length !== lines.length) replace(kept);
    newSets.prepend({ miniBundleId, sets: "1", rentalDays: "1", swaps: bundle.items.map(() => ""), functionKey: "" });
    setPickingSet(false);
  };

  const setFunctions = (next: FunctionValues[]) => setValue("functions", next, { shouldDirty: true });
  const addFunction = (name: string) =>
    setFunctions([...getValues("functions"), { key: crypto.randomUUID(), name, date: getValues("eventDate") ?? "", startTime: "", venue: "" }]);
  const removeFunction = (index: number) => {
    const { key } = getValues("functions")[index];
    getValues("lines").forEach((line, position) => {
      if (line.functionKey === key) setValue(`lines.${position}.functionKey`, "", { shouldDirty: true });
    });
    getValues("newSets").forEach((set, position) => {
      if (set.functionKey === key) setValue(`newSets.${position}.functionKey`, "", { shouldDirty: true });
    });
    if (pickingFor === key) setPickingFor("");
    setFunctions(getValues("functions").filter((_, position) => position !== index));
  };
  /** What a line or set sends: its function's fields, with "" as the name for none so an edit takes the old one off. */
  const functionFields = (key: string | undefined, list: FunctionValues[]) => {
    const fn = list.find((candidate) => candidate.key === key);
    return fn
      ? { functionName: fn.name, functionDate: fn.date || undefined, functionStartTime: fn.startTime || undefined, functionVenue: fn.venue || undefined }
      : { functionName: "" };
  };
  /**
   * Form lines in the order shown: by function, then those on none; within a function by section, in the order the
   * sections first appear, then the lines in no section. The quotation keeps this order.
   */
  const byFunction = (lines: { functionKey: string; section?: string }[], list: { key: string }[]) => {
    const rank = (index: number) => {
      const found = list.findIndex((fn) => fn.key === lines[index]?.functionKey);
      return found < 0 ? list.length : found;
    };
    const sectionKey = (index: number) => `${lines[index]?.functionKey ?? ""}|${sectionName(lines[index]).toLowerCase()}`;
    const firstSeen = new Map<string, number>();
    lines.forEach((_, index) => {
      if (!firstSeen.has(sectionKey(index))) firstSeen.set(sectionKey(index), index);
    });
    const sectionRank = (index: number) =>
      sectionName(lines[index]) ? (firstSeen.get(sectionKey(index)) ?? index) : Number.MAX_SAFE_INTEGER;
    return lines.map((_, index) => index).sort((a, b) => rank(a) - rank(b) || sectionRank(a) - sectionRank(b) || a - b);
  };
  // The sections offered while typing: the ready-made ones, then those already on this quotation.
  const sectionChoices = [...watchedLines.map((line) => sectionName(line)).filter(Boolean), ...BUNDLE_SECTION_PRESETS].filter(
    (name, position, all) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === position,
  );

  const sectionOptions: ComboboxOption[] = sectionChoices.map((name) => ({
    value: name,
    hint: BUNDLE_SECTION_PRESETS.includes(name) ? undefined : "on this quotation",
  }));

  /** The positions in the form of one saved set's lines. */
  const membersOf = (groupId: string) =>
    getValues("lines").flatMap((line, index) => (setLineOf(line)?.bundleGroupId === groupId ? [index] : []));

  // A new line is prefilled with the rate it will be priced at, so choosing a different customer (a planner, or back to a
  // plain customer) re-prefills the lines nobody has typed a rate on. Lines already saved keep their saved rate.
  useEffect(() => {
    getValues("lines").forEach((line, index) => {
      if (line.oneTime || line.rateOverride || line.lineId || !line.productId) return;
      const product = productsById.get(line.productId);
      if (!product) return;
      const variant = line.variantId ? product.variants?.find((candidate) => candidate.id === line.variantId) : undefined;
      const source = variant ?? product;
      const retail = Number(source.retailRate.amount);
      const rate = plannerPercent ? plannerRate(retail, Number(source.wholesaleRate.amount), plannerPercent) : retail;
      setValue(`lines.${index}.unitRatePerDay`, String(rate));
    });
  }, [plannerPercent, productsById, getValues, setValue]);


  /**
   * The sides to save with an area line: the ones typed, or the ones it was saved with, but only while they still make the
   * area on the line. The nearest-to-square sides shown for an area typed on its own are a suggestion and are not saved.
   */
  const sidesFor = (line: FormOutput["lines"][number], index: number): { lengthFt?: number; widthFt?: number } => {
    if (rateTypeFor(line) !== "SqFt") return {};
    const boxes = sides[fields[index]?.id ?? ""] ?? savedSides(line);
    if (!boxes) return {};
    const area = areaOf(boxes.length, boxes.width);
    return area !== null && area === Number(line.quantity) ? { lengthFt: Number(boxes.length), widthFt: Number(boxes.width) } : {};
  };

  const setsToSend = (values: FormOutput, list: FunctionValues[]) =>
    values.newSets.map((set) => {
      const bundle = miniBundlesById.get(set.miniBundleId);
      return {
        ...functionFields(set.functionKey, list),
        miniBundleId: set.miniBundleId,
        sets: set.sets,
        rentalDays: set.rentalDays,
        swaps: bundle ? swapsOf(bundle, set) : [],
      };
    });

  /** The lines an edit sends, in the order shown: by function, then those on none. */
  const editedLines = (values: FormOutput, list: FunctionValues[]) =>
    byFunction(values.lines, list).map((index) => [values.lines[index], index] as const).map(([line, index]) => ({
      ...sidesFor(line, index),
      ...functionFields(line.functionKey, list),
      lineId: line.lineId || undefined,
      productId: line.oneTime ? "" : line.productId,
      variantId: line.oneTime ? undefined : line.variantId || undefined,
      quantity: line.quantity,
      rentalDays: line.rentalDays,
      // A one-time line has no catalogue rate, so its rate and name always go.
      unitRatePerDay: line.oneTime || line.rateOverride ? line.unitRatePerDay : undefined,
      oneTimeName: line.oneTime ? line.oneTimeName : undefined,
      oneTimeRateType: line.oneTime ? line.oneTimeRateType : undefined,
      // "" takes a saved one off.
      categoryName: line.oneTime ? line.category : undefined,
      imageUrl: line.oneTime ? line.imageUrl : undefined,
      remark: line.remark,
      colourId: !line.oneTime && line.colourId ? Number(line.colourId) : undefined,
      paintPlan: planOf(line),
      bundleSection: line.section,
    }));

  // An order edit that keeps less than is recorded as sent, waiting for "they never went".
  const [sentAbove, setSentAbove] = useState<{ values: FormOutput; detail: string } | null>(null);
  const revisionSave = useMutation({
    mutationFn: ({ values, sentWasWrong }: { values: FormOutput; sentWasWrong?: boolean }) =>
      reviseOrder(revision?.orderId ?? "", {
        sentWasWrong,
        reason: values.reason,
        miniBundles: setsToSend(values, values.functions),
        deliveryCharge: values.deliveryCharge,
        transportationCharge: values.transportationCharge,
        installationCharge: values.installationCharge,
        ...discountRequest(values),
        lines: editedLines(values, values.functions),
      }),
    onSuccess: (result) => {
      // The order, its payments and its quotation all changed together.
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["billing"] });
      queryClient.invalidateQueries({ queryKey: ["quotations"] });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      const credited = Number(result.credited.amount);
      toast.success(`${revision?.orderNumber ?? "The order"} changed`, {
        description:
          credited > 0
            ? `${formatMoney(result.credited)} paid beyond the new total went back to the customer as credit.`
            : `Quotation ${result.quotationNumber} was revised with it.`,
      });
      router.push(`/orders?id=${revision?.orderId ?? ""}`);
    },
    onError: (error, { values }) => {
      if (error instanceof ApiError && error.body.sentAboveOrder === true) setSentAbove({ values, detail: error.message });
      else setFormError(error instanceof ApiError ? error.message : "Could not save the order.");
    },
  });

  const categories = useQuery({ queryKey: masterDataKeys.categories, queryFn: ({ signal }) => listCategories(signal) });
  // Pictures of one-time lines still being uploaded.
  const [uploading, setUploading] = useState(0);

  const mutation = useMutation({
    mutationFn: async ({ values, customerId }: { values: FormOutput; customerId: string }) => {
      if (existing) {
        // Blank keeps the date it has. A moved date goes through the same call as the pencil on the quotation page, so the
        // functions' days and the customer's plan follow it; the lines are then saved with the new date.
        const eventDate = values.eventDate ?? existing.eventDate ?? undefined;
        let list: FunctionValues[] = values.functions;
        if (!IS_MOCK && eventDate && eventDate !== existing.eventDate) {
          await changeQuotationEventDate(existing.id, eventDate);
          // The server has just moved the saved functions' days with the event. The save below must not put them back,
          // so a function whose date staff did not touch moves by the same number of days.
          const saved = new Map(functionsOf(existing.lines).map((fn) => [fn.key, fn.date]));
          const from = existing.eventDate ?? [...saved.values()].filter(Boolean).sort()[0];
          if (from) {
            const moved = Date.parse(eventDate) - Date.parse(from);
            list = list.map((fn) =>
              fn.date && saved.get(fn.key) === fn.date
                ? { ...fn, date: new Date(Date.parse(fn.date) + moved).toISOString().slice(0, 10) }
                : fn,
            );
          }
        }
        return updateQuotation(existing.id, {
          miniBundles: setsToSend(values, list),
          customerId,
          eventDate,
          securityDeposit: values.securityDeposit,
          deliveryCharge: values.deliveryCharge,
          transportationCharge: values.transportationCharge,
          installationCharge: values.installationCharge,
          ...discountRequest(values),
          lines: editedLines(values, list),
        });
      }
      const customer = customers.data?.find((candidate) => candidate.id === customerId);
      return createQuotation({
        miniBundles: setsToSend(values, values.functions),
        customerId,
        // The controller takes a name and email too; the mock copies them from
        // the customer record, and these are the same values.
        customerName: customer?.fullName ?? "",
        customerEmail: customer?.email ?? undefined,
        eventDate: values.eventDate,
        securityDeposit: values.securityDeposit,
        deliveryCharge: values.deliveryCharge,
        transportationCharge: values.transportationCharge,
        installationCharge: values.installationCharge,
        ...discountRequest(values),
        validUntil: values.validUntil,
        lines: byFunction(values.lines, values.functions).map((index) => [values.lines[index], index] as const).map(([{ productId, variantId, quantity, rentalDays, unitRatePerDay, rateOverride, oneTime, oneTimeName, oneTimeRateType, category, imageUrl, remark, colourId, functionKey, section }, index]) => ({
          ...sidesFor(values.lines[index], index),
          ...functionFields(functionKey, values.functions),
          productId: oneTime ? "" : productId,
          variantId: oneTime ? undefined : variantId || undefined,
          quantity,
          rentalDays,
          unitRatePerDay: oneTime || rateOverride ? unitRatePerDay : undefined,
          oneTimeName: oneTime ? oneTimeName : undefined,
          oneTimeRateType: oneTime ? oneTimeRateType : undefined,
          categoryName: oneTime && category ? category : undefined,
          imageUrl: oneTime && imageUrl ? imageUrl : undefined,
          remark,
          colourId: !oneTime && colourId ? Number(colourId) : undefined,
          paintPlan: planOf(values.lines[index]),
          bundleSection: section || undefined,
        })),
      });
    },
    onSuccess: (quotation) => {
      // The response is the whole priced record, so the lookup screen can be
      // handed it rather than re-fetching what was just returned.
      queryClient.setQueryData(quotationKeys.byId(quotation.id), quotation);
      // A changed rate or quantity changes this quotation's totals wherever they are shown: the list, the plan panel
      // and the dashboard's figures, not only the detail that was just handed the new record.
      queryClient.invalidateQueries({ queryKey: quotationKeys.list });
      queryClient.invalidateQueries({ queryKey: quotationKeys.plan(quotation.id) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      // What moved on a line since its materials were worked out is shown under it from the saved quotation.
      queryClient.invalidateQueries({ queryKey: calculationKeys.list });
      toast.success(
        existing ? `${quotation.quotationNumber} updated` : `${quotation.quotationNumber} raised`,
        { description: `${quotation.customerName} — ${formatMoney(quotation.totalAmount)}` },
      );
      router.push(`/quotations?id=${quotation.id}`);
    },
    onError: (error) => {
      // A 422 here is a business rule — no customer, an empty line list, a
      // count below 1, a converted quotation — and its detail is written for
      // the user, so it is shown verbatim.
      setFormError(
        error instanceof ApiError
          ? error.message
          : existing
            ? "Could not save the quotation."
            : "Could not raise the quotation.",
      );
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // A product with variants is rented as one of its variants.
    let missingVariant = false;
    values.lines.forEach((line, index) => {
      if (productsById.get(line.productId)?.hasVariants && !line.variantId) {
        setError(`lines.${index}.variantId`, { message: "Choose a variant" });
        missingVariant = true;
      }
    });
    // A paintable product is rented in one of its colours.
    let missingColour = false;
    getValues("lines").forEach((line, index) => {
      const paint = paintFor(line);
      if (paint?.required && !line.colourId) {
        setError(`lines.${index}.colourId`, { message: "Choose a colour" });
        missingColour = true;
      }
    });
    if (missingVariant || missingColour) return;
    if (finishes.some((finish) => finish.isLoading)) {
      setFormError("Paint colours are still loading; try again");
      return;
    }
    if (!customers.data) {
      setError("customerId", { message: "Customers are still loading; try again" });
      return;
    }
    if (revision) {
      if (!values.reason) {
        setError("reason", { message: "Write why the order is being changed" });
        setFocus("reason");
        return;
      }
      revisionSave.mutate({ values });
      return;
    }
    if (!selectedCustomer) {
      setError("customerId", { message: "Choose a customer" });
      return;
    }
    mutation.mutate({ values, customerId: selectedCustomer.id });
  });

  const linesError = errors.lines?.root?.message ?? errors.lines?.message;
  const loadError = products.error ?? customers.error;

  /** Puts a product just added to the catalogue on the line it was added from, priced as a catalogue product is. */
  const fillWithNewProduct = (index: number, product: ProductView) => {
    setValue(`lines.${index}.oneTime`, false);
    setValue(`lines.${index}.productId`, product.id, { shouldDirty: true, shouldValidate: true });
    setValue(`lines.${index}.lineId`, "");
    setValue(`lines.${index}.variantId`, "");
    setValue(`lines.${index}.colourId`, "");
    setValue(`lines.${index}.planOn`, false);
    setValue(`lines.${index}.plan`, {});
    setValue(`lines.${index}.unitRatePerDay`, String(quotedFor(product)), { shouldValidate: true });
    setValue(`lines.${index}.rateOverride`, false);
    // On to the line's quantity, the next thing to fill, once the dialog has gone.
    setTimeout(() => setFocus(`lines.${index}.quantity`), 0);
  };

  /** Leaves at once when nothing has changed; otherwise asks before throwing the changes away. */
  const leaveGuard = (leave: () => void) => (isDirty ? setLeaving(() => leave) : leave());
  const parentHref = revision ? `/orders?id=${revision.orderId}` : existing ? `/quotations?id=${existing.id}` : "/quotations";
  const saving = mutation.isPending || revisionSave.isPending;
  // What the order will hold beyond its new total, by this estimate; the server works out the real figure on saving.
  const beyondTotal =
    revision?.held != null ? Math.round((revision.held - (estimate - (revision.creditApplied ?? 0))) * 100) / 100 : 0;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <BackButton fallback={parentHref} guard={saving ? () => undefined : leaveGuard} />
      {leaving ? (
        <ConfirmDialog
          title="Discard your changes?"
          description={
            existing
              ? `Your changes to ${existing.quotationNumber} have not been saved.`
              : "This quotation has not been created yet. What you entered will be lost."
          }
          confirmLabel="Discard changes"
          fallbackError="Could not leave this page."
          action={() => Promise.resolve()}
          onDone={() => {
            const leave = leaving;
            setLeaving(null);
            leave();
          }}
          onClose={() => setLeaving(null)}
        />
      ) : null}
      {/* The Products module's own dialog, over this page, so nothing typed into the quotation is lost. It is put on
          the page body because it has a form of its own, which must not sit inside this one; and its submit is
          stopped at its edge, because React passes events up through a portal to this form too. */}
      {newProductFor
        ? createPortal(
            <div onSubmit={(event) => event.stopPropagation()}>
              <ProductDialog
                initialName={newProductFor.name || undefined}
                onClose={() => setNewProductFor(null)}
                onClosedAfterSave={(product) => fillWithNewProduct(newProductFor.index, product)}
              />
            </div>,
            document.body,
          )
        : null}
      <PageHeader
        title={revision ? `Edit order ${revision.orderNumber}` : existing ? `Edit ${existing.quotationNumber}` : "New quotation"}
        description={
          revision
            ? `Lines you keep stay at their confirmed rates; new ones are priced at today's rates. Quotation ${existing?.quotationNumber ?? ""} is revised with the order. Nothing is sent to the customer.`
            : existing
              ? "Saved rates stay in place unless you change them."
              : "Catalogue pricing applies unless you change a line's rate."
        }
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => leaveGuard(() => router.push(parentHref))}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || uploading > 0}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {revision ? "Save changes to the order" : existing ? "Save changes" : "Create quotation"}
            </Button>
          </>
        }
      />

      {formError ? <Alert tone="error" title={formError} /> : null}

      {revision && stageNote(revision.stage) ? <Alert tone="info" title={stageNote(revision.stage) as string} /> : null}

      {revision ? (
        <Card>
          <CardHeader>
            <CardTitle>Why is the order changing?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field label="Reason" required error={errors.reason?.message} hint="Kept with the revision of the quotation. The customer does not see it.">
              {(props) => (
                <Textarea {...props} {...register("reason")} rows={2} maxLength={500} disabled={saving} />
              )}
            </Field>
            {beyondTotal > 0 ? (
              <Alert tone="warning" title={`About ${formatMoney({ amount: beyondTotal, currency: "INR" })} more has been paid than the new total.`}>
                When you save, it becomes credit the customer can use on another order and no longer counts as paid on this
                order. Money paid in cash goes onto a new credit note; credit already applied here goes back onto its own note.
              </Alert>
            ) : null}
            {revision.scheduleTotal != null && revision.scheduleTotal > estimate ? (
              <Alert tone="warning" title={`The agreed instalments add up to ${formatMoney({ amount: revision.scheduleTotal, currency: "INR" })}, more than the new total.`}>
                They are not changed with the order. Change them in the order&apos;s Payments after saving.
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {loadError ? (
        <Alert
          tone="error"
          title={loadError instanceof Error ? loadError.message : "The form data could not be loaded"}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              products.refetch();
              customers.refetch();
            }}
          >
            Try again
          </Button>
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Customer</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Customer" required error={errors.customerId?.message} className="sm:col-span-2">
            {(props) => (
              <SearchSelect
                id={props.id}
                value={watchedCustomerId}
                options={customerOptions}
                placeholder={customers.isPending ? "Loading customers…" : "Search a customer by name, email or phone"}
                disabled={saving || customers.isPending || Boolean(revision)}
                aria-invalid={Boolean(errors.customerId)}
                onChange={(id) => {
                  setValue("customerId", id, { shouldValidate: true, shouldDirty: true });
                  setValue("customerName", customers.data?.find((customer) => customer.id === id)?.fullName ?? "");
                }}
                actions={canAddCustomer ? [{ label: "Add customer", onSelect: addCustomer }] : []}
              />
            )}
          </Field>

          <Field
            label="Event date"
            hint={
              revision
                ? "Change the date from the order page."
                : existing
                  ? "Moving it also moves the functions' days and the customer's plan."
                  : undefined
            }
            error={errors.eventDate?.message}
          >
            {(props) => (
              <Input
                {...props}
                {...register("eventDate")}
                type="date"
                disabled={saving}
                // Read-only rather than disabled, so the value still goes through the form.
                readOnly={Boolean(revision)}
                className={revision ? "cursor-not-allowed bg-muted" : undefined}
              />
            )}
          </Field>

          {!existing ? (
            <Field
              label="Valid until"
              hint="Default is 15 days. After this date the quotation expires."
              error={errors.validUntil?.message}
            >
              {(props) => (
                <Input
                  {...props}
                  {...register("validUntil")}
                  type="date"
                  disabled={saving}
                />
              )}
            </Field>
          ) : null}

          {selectedCustomer ? (
            <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
              {selectedCustomer.email ? `${selectedCustomer.email} · ` : ""}
              {selectedCustomer.accountType === "EVENT_PLANNER" ? "Event planner" : "Customer"}
              {selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}
              {plannerPercent ? (
                <span className="ml-1 font-medium text-foreground"> · quoted at the wholesale rate ({plannerPercent}% planner discount)</span>
              ) : null}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <FunctionsCard
        functions={functions}
        counts={[...watchedLines.filter((line) => line.productId || line.oneTime), ...watchedSets].reduce(
          (counts, line) => (line.functionKey ? counts.set(line.functionKey, (counts.get(line.functionKey) ?? 0) + 1) : counts),
          new Map<string, number>(),
        )}
        errors={functions.map((_, index) => errors.functions?.[index]?.name?.message ?? errors.functions?.[index]?.venue?.message ?? errors.functions?.[index]?.date?.message)}
        disabled={saving}
        onAdd={addFunction}
        onChange={(index, patch) => setFunctions(getValues("functions").map((fn, position) => (position === index ? { ...fn, ...patch } : fn)))}
        onRemove={removeFunction}
        onChooseProducts={(key) => {
          setPickingFor(key);
          setPicking(true);
          // The picker opens in the Lines card, which may be below the screen.
          setTimeout(() => document.getElementById("adding-products-to")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
        }}
      />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <CardTitle>
            Lines
            <span className="ml-2 font-normal text-muted-foreground">
              {fields.length + newSets.fields.length}
            </span>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPickingFor("");
                setPicking(true);
              }}
              disabled={saving || products.isPending}
            >
              <ListPlus />
              Choose products
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPickingSet((open) => !open)}
              aria-expanded={pickingSet}
              disabled={saving}
            >
              <Package />
              Add Mini Bundle
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLine}
              disabled={saving}
            >
              <Plus />
              Add line
            </Button>
          </div>
        </CardHeader>

        {pickingSet ? (
          <CardContent className="border-t border-border">
            {miniBundles.error ? (
              <Alert tone="error" title="The Mini Bundles could not be loaded" />
            ) : !miniBundles.isPending && quotableSets.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Mini Bundle can be quoted now.</p>
            ) : (
              <SearchSelect
                value=""
                options={quotableSets.map((bundle) => ({
                  value: bundle.id,
                  label: bundle.name,
                  hint: bundle.items.map((item) => `${item.quantity} × ${item.productName}`).join(", "),
                  keywords: bundle.sku,
                }))}
                placeholder={miniBundles.isPending ? "Loading Mini Bundles…" : "Choose a Mini Bundle — type to search"}
                aria-label="Mini Bundle to add"
                disabled={miniBundles.isPending}
                onChange={addSet}
                className="max-w-md"
              />
            )}
          </CardContent>
        ) : null}

        {picking && pickingFor ? (
          <CardContent id="adding-products-to" className="border-t border-border py-2 text-sm">
            Adding products to <strong>{functions.find((fn) => fn.key === pickingFor)?.name || "this function"}</strong>
          </CardContent>
        ) : null}

        {picking ? (
          <ProductPickerPanel
            products={products.data ?? []}
            loading={products.isPending}
            onAdd={addChosen}
            shownRate={(retail, wholesale) => quotedMoney(retail, wholesale, plannerPercent)}
            onClose={() => setPicking(false)}
            onQuotation={new Set(watchedLines.map((line) => line.productId).filter(Boolean))}
          />
        ) : null}

        {goneMaterials.length ? (
          <CardContent className="border-t border-border py-3">
            <Alert tone="warning" title="Materials worked out for lines no longer on this quotation">
              {goneMaterials.map((calc) => (
                <a key={calc.id} href={`/infra/calculations?id=${calc.id}`} target="_blank" rel="noreferrer" className="mr-3 text-primary hover:underline">
                  #{calc.id} {calc.title}
                </a>
              ))}
              <span className="block">Open them to release their stock or delete them.</span>
            </Alert>
          </CardContent>
        ) : null}

        {newSets.fields.length > 0 ? (
          <CardContent className="space-y-3 border-t border-border">
            {newSets.fields.map((field, index) => {
              const values = watchedSets[index];
              if (!values) return null;
              return (
                <div key={field.id} className="space-y-1.5">
                {functions.length > 0 ? (
                  <Select
                    value={values.functionKey ?? ""}
                    onChange={(event) => setValue(`newSets.${index}.functionKey`, event.target.value, { shouldDirty: true })}
                    aria-label={`Function for new set ${index + 1}`}
                    disabled={saving}
                    className="h-8 w-auto text-xs"
                  >
                    <option value="">No function</option>
                    {functions.map((option) => (
                      <option key={option.key} value={option.key}>
                        For {option.name || "unnamed function"}
                      </option>
                    ))}
                  </Select>
                ) : null}
                <NewSetCard
                  bundle={miniBundlesById.get(values.miniBundleId)}
                  values={values}
                  rate={setRate}
                  disabled={saving}
                  errors={{
                    sets: errors.newSets?.[index]?.sets?.message,
                    rentalDays: errors.newSets?.[index]?.rentalDays?.message,
                  }}
                  onChange={(next) => {
                    setValue(`newSets.${index}`, next, { shouldDirty: true });
                  }}
                  onRemove={() => newSets.remove(index)}
                  removable={fields.length + newSets.fields.length > 1}
                  stock={<SetStockBadge parts={newSetStocks[index].map((part) => ({ name: part.name, stock: stockOf(part.key) }))} />}
                />
                </div>
              );
            })}
          </CardContent>
        ) : null}

        {fields.length > 0 ? (
          <div className="divide-y divide-border border-t border-border">
              {byFunction(watchedLines, functions).map((index, position, order) => {
                const field = fields[index];
                if (!field) return null;
                const line = watchedLines[index];
                const fn = functions.find((candidate) => candidate.key === line?.functionKey);
                // A heading wherever the function changes, once there are functions at all.
                const startsFunction =
                  functions.length > 0 && (position === 0 || (watchedLines[order[position - 1]]?.functionKey ?? "") !== (line?.functionKey ?? ""));
                // A heading wherever the section changes within a function; "Other items" after a function's sections.
                const previous = position > 0 ? watchedLines[order[position - 1]] : undefined;
                const section = sectionName(line);
                const previousSection =
                  previous && (previous.functionKey ?? "") === (line?.functionKey ?? "") ? sectionName(previous) : "";
                const startsSection =
                  section.toLowerCase() !== previousSection.toLowerCase() && (section !== "" || previousSection !== "");
                const rate = rateFor(line);
                const rateType = rateTypeFor(line);
                const priced = priceLine(line);
                const paint = paintFor(line);
                const repaint = repaintCharge(line);
                // An area product is entered as length x width or as the area: each fills in the other.
                const areaLine = rateType === "SqFt";
                const fit = areaLine && line ? bestFit(Number(line.quantity)) : null;
                const boxes = sides[field.id] ?? savedSides(line) ?? { length: fit ? String(fit[0]) : "", width: fit ? String(fit[1]) : "" };
                const rowErrors = errors.lines?.[index];
                const stored = line?.lineId ? storedLines.get(line.lineId) : undefined;
                // A line of a Mini Bundle's sets: only its rate and remark are changed here.
                const setLine = setLineOf(line);
                const groupId = setLine?.bundleGroupId ?? null;
                const startsSet =
                  groupId !== null && (position === 0 || setLineOf(watchedLines[order[position - 1]])?.bundleGroupId !== groupId);
                const members = startsSet
                  ? watchedLines.flatMap((other, position) => (setLineOf(other)?.bundleGroupId === groupId ? [position] : []))
                  : [];

                return (
                  <Fragment key={field.id}>
                  {startsFunction ? (
                    <div className="bg-primary/5 px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-sm font-semibold">{fn ? fn.name || "Unnamed function" : "No function"}</span>
                          {fn ? (
                            <span className="text-xs text-muted-foreground">
                              {[fn.date ? formatEventDate(fn.date) : null, formatTime(fn.startTime), fn.venue].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </div>
                    </div>
                  ) : null}
                  {startsSection ? (
                    <div className="px-4 pt-3 pb-1 text-xs font-semibold text-primary">
                      {section || "Other items"}
                    </div>
                  ) : null}
                  {startsSet && setLine?.miniBundle ? (
                    <SavedSetHeader
                      name={setLine.bundleName ?? "Mini Bundle"}
                      discountPercent={setLine.bundleDiscountPercent ?? 0}
                      sets={Math.max(1, Math.round(Number(line?.quantity) / setLine.miniBundle.quantityPerSet))}
                      days={wholeNumber(String(line?.rentalDays)) ?? 1}
                      disabled={saving}
                      removable={fields.length > members.length || newSets.fields.length > 0}
                      onSets={(sets) =>
                        membersOf(groupId).forEach((position) => {
                          const perSet = setLineOf(getValues(`lines.${position}`))?.miniBundle?.quantityPerSet ?? 1;
                          setValue(`lines.${position}.quantity`, String(perSet * sets), { shouldDirty: true, shouldValidate: true });
                        })
                      }
                      onDays={(days) =>
                        membersOf(groupId).forEach((position) =>
                          setValue(`lines.${position}.rentalDays`, String(days), { shouldDirty: true, shouldValidate: true }),
                        )
                      }
                      onRemove={() => remove(membersOf(groupId))}
                      stock={
                        <SetStockBadge
                          parts={members.map((position) => ({
                            name: setLineOf(watchedLines[position])?.productName ?? "Item",
                            stock: lineStocks[position],
                          }))}
                        />
                      }
                    />
                  ) : null}
                  <div className="px-4 py-4">
                    <div className="flex items-start gap-3">
                      <span className="tabular mt-[1.625rem] flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                        {position + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex items-start gap-2">
                          <LineField caption="Product" className="min-w-0 flex-1">

                      {setLine ? (
                        <p className="min-w-52 pt-1.5 text-sm">{setLine.productName}</p>
                      ) : line?.oneTime ? (
                        <div className="min-w-52 space-y-1.5">
                          <Select
                            value={line.category}
                            onChange={(event) => setValue(`lines.${index}.category`, event.target.value, { shouldDirty: true })}
                            aria-label={`Category of one-time product ${index + 1}`}
                            disabled={saving || categories.isPending}
                            className="h-8 text-xs"
                          >
                            <option value="">{categories.isPending ? "Loading categories" : "Choose a category"}</option>
                            {/* One saved earlier stays choosable after its category is renamed or switched off. */}
                            {line.category && !categories.data?.some((c) => c.active && c.name === line.category) ? (
                              <option value={line.category}>{line.category}</option>
                            ) : null}
                            {(categories.data ?? [])
                              .filter((category) => category.active)
                              .map((category) => (
                                <option key={category.id} value={category.name}>
                                  {category.name}
                                </option>
                              ))}
                          </Select>
                          <Input
                            {...register(`lines.${index}.oneTimeName`)}
                            placeholder="One-time product name"
                            aria-label={`One-time product name for line ${index + 1}`}
                            aria-invalid={Boolean(rowErrors?.oneTimeName)}
                            disabled={saving}
                            maxLength={200}
                          />
                          {rowErrors?.oneTimeName ? (
                            <p className="text-xs text-destructive">{rowErrors.oneTimeName.message}</p>
                          ) : null}
                          <OneTimePhoto
                            url={line.imageUrl}
                            label={`Photo of one-time product ${index + 1}`}
                            disabled={saving}
                            onChange={(url) => setValue(`lines.${index}.imageUrl`, url, { shouldDirty: true })}
                            onBusy={(busy) => setUploading((count) => count + (busy ? 1 : -1))}
                          />
                          <div className="flex items-center gap-2">
                            <Select
                              {...register(`lines.${index}.oneTimeRateType`)}
                              aria-label={`How one-time product ${index + 1} is charged`}
                              disabled={saving}
                              className="h-8 w-auto text-xs"
                            >
                              {RATE_TYPES.map((type) => (
                                <option key={type} value={type}>
                                  Charged {RATE_TYPE_LABEL[type]}
                                </option>
                              ))}
                            </Select>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setValue(`lines.${index}.oneTime`, false);
                                setValue(`lines.${index}.oneTimeName`, "");
                                setValue(`lines.${index}.category`, "");
                                setValue(`lines.${index}.imageUrl`, "");
                                setValue(`lines.${index}.lineId`, "");
                                setValue(`lines.${index}.unitRatePerDay`, "");
                                setValue(`lines.${index}.rateOverride`, false);
                              }}
                              className="text-xs text-primary hover:underline"
                            >
                              Choose from catalogue
                            </button>
                          </div>
                        </div>
                      ) : (
                      <Controller
                        control={control}
                        name={`lines.${index}.productId`}
                        render={({ field: productField }) => (
                          <SearchSelect
                            value={productField.value}
                            // Something that is not in the catalogue is typed in by name and rate instead.
                            // Something missing from the catalogue can also be added to it from here, for anyone
                            // allowed to create products; the line takes it once the product dialog is closed.
                            actions={[
                              {
                                label: "Add one-time product",
                                onSelect: (typed) => {
                                  setValue(`lines.${index}.oneTime`, true);
                                  setValue(`lines.${index}.colourId`, "");
                                  setValue(`lines.${index}.planOn`, false);
                                  setValue(`lines.${index}.plan`, {});
                                  setValue(`lines.${index}.oneTimeName`, typed);
                                  setValue(`lines.${index}.category`, "");
                                  setValue(`lines.${index}.imageUrl`, "");
                                  setValue(`lines.${index}.productId`, "");
                                  setValue(`lines.${index}.variantId`, "");
                                  setValue(`lines.${index}.lineId`, "");
                                  setValue(`lines.${index}.unitRatePerDay`, "");
                                  setValue(`lines.${index}.rateOverride`, false);
                                },
                              },
                              ...(canCreateProducts
                                ? [
                                    {
                                      label: "Add new product",
                                      onSelect: (typed: string) => {
                                        // Let go of the box first: the dialog hands focus back to what had it when it
                                        // closes, and focusing this box opens its list over the product just chosen.
                                        (document.activeElement as HTMLElement | null)?.blur();
                                        setNewProductFor({ index, name: typed });
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                            // A different product is a different line: it is priced afresh rather than
                            // inheriting this line's stored rate.
                            onChange={(productId) => {
                              productField.onChange(productId);
                              setValue(`lines.${index}.lineId`, "");
                              setValue(`lines.${index}.variantId`, "");
                              setValue(`lines.${index}.colourId`, "");
                              setValue(`lines.${index}.planOn`, false);
                              setValue(`lines.${index}.plan`, {});
                              setValue(
                                `lines.${index}.unitRatePerDay`,
                                productsById.get(productId)
                                  ? String(quotedFor(productsById.get(productId)!))
                                  : "",
                                { shouldValidate: true },
                              );
                              setValue(`lines.${index}.rateOverride`, false);
                            }}
                            // A line can name a product that has since been deactivated, which the catalogue no
                            // longer lists; keeping it as an option stops the box silently resetting the line.
                            options={
                              stored && !productsById.has(stored.productId)
                                ? [...productOptions, { value: stored.productId, label: stored.productName }]
                                : productOptions
                            }
                            placeholder={products.isPending ? "Loading catalogue" : "Choose a product — type to search"}
                            aria-label={`Product for line ${index + 1}`}
                            aria-invalid={Boolean(rowErrors?.productId)}
                            disabled={products.isPending || saving}
                            className="min-w-52"
                          />
                        )}
                      />
                      )}
                      {rowErrors?.productId ? (
                        <p className="mt-1 text-xs text-destructive">
                          {rowErrors.productId.message}
                        </p>
                      ) : null}
                      {rateType && !line?.oneTime ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Charged {RATE_TYPE_LABEL[rateType]}
                        </p>
                      ) : null}
                          </LineField>
{setLine ? null : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="mt-5"
                          // The last line is not removable: a quotation with none
                          // is refused, so the form never offers that state.
                          disabled={(fields.length === 1 && newSets.fields.length === 0) || saving}
                          onClick={() => remove(index)}
                          aria-label={`Remove line ${index + 1}`}
                          title={
                            fields.length === 1 && newSets.fields.length === 0
                              ? "A quotation needs at least one line"
                              : "Remove"
                          }
                        >
                          <Trash2 />
                        </Button>
                      )}
                        </div>
                        <div className="flex flex-wrap items-start gap-x-3 gap-y-3">
                          <LineField caption={areaLine ? "Area" : "Quantity"} className="w-44">

                      {setLine ? (
                        <p className="tabular pt-2 text-sm">
                          {line?.quantity} {rateType ? <span className="text-xs text-muted-foreground">{unitLabel(rateType)}</span> : null}
                          <span className="block text-xs text-muted-foreground">{setLine.miniBundle?.quantityPerSet} per set</span>
                        </p>
                      ) : (
                      <div className="flex w-full flex-col gap-1.5">
                        {areaLine ? (
                          // Two sides for the floor; the area below follows them, and they follow a typed area.
                          <div className="flex w-full items-center gap-1.5">
                            <Input
                              value={boxes.length}
                              onChange={(event) => changeSide(field.id, index, boxes, "length", event.target.value)}
                              aria-label={`Length in feet for line ${index + 1}`}
                              placeholder="Length"
                              inputMode="decimal"
                              disabled={saving}
                              className="tabular min-w-0 text-right"
                            />
                            <span aria-hidden="true" className="text-muted-foreground">×</span>
                            <Input
                              value={boxes.width}
                              onChange={(event) => changeSide(field.id, index, boxes, "width", event.target.value)}
                              aria-label={`Width in feet for line ${index + 1}`}
                              placeholder="Width"
                              inputMode="decimal"
                              disabled={saving}
                              className="tabular min-w-0 text-right"
                            />
                          </div>
                        ) : null}
                        <div className="relative w-full">
                          <Input
                            {...register(`lines.${index}.quantity`, {
                              onChange: (event) => {
                                if (areaLine) followArea(field.id, event.target.value);
                                followPlan(index, event.target.value);
                              },
                            })}
                            aria-label={areaLine ? `Area for line ${index + 1}` : `Quantity for line ${index + 1}`}
                            aria-invalid={Boolean(rowErrors?.quantity)}
                            inputMode="numeric"
                            disabled={saving}
                            className={cn("tabular w-full text-right", rateType && "pr-10")}
                          />
                          {rateType ? (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground opacity-50"
                            >
                              {unitLabel(rateType)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      )}
                      {rowErrors?.quantity ? (
                        <p className="mt-1 text-xs text-destructive">{rowErrors.quantity.message}</p>
                      ) : null}
                          </LineField>
                          <LineField caption="Days" className="w-20">

                      {setLine ? (
                        <p className="tabular pt-2 text-sm">{line?.rentalDays}</p>
                      ) : (
                        <Input
                          {...register(`lines.${index}.rentalDays`)}
                          aria-label={`Rental days for line ${index + 1}`}
                          aria-invalid={Boolean(rowErrors?.rentalDays)}
                          inputMode="numeric"
                          disabled={saving}
                          className="tabular w-full text-right"
                        />
                      )}
                      {rowErrors?.rentalDays ? (
                        <p className="mt-1 text-xs text-destructive">
                          {rowErrors.rentalDays.message}
                        </p>
                      ) : null}
                          </LineField>
                          <LineField caption="Rate" className="w-28">

                      <Input
                        {...register(`lines.${index}.unitRatePerDay`, {
                          onChange: () => setValue(`lines.${index}.rateOverride`, true),
                        })}
                        aria-label={`Rate per day for line ${index + 1}`}
                        aria-invalid={Boolean(rowErrors?.unitRatePerDay)}
                        inputMode="decimal"
                        placeholder="0.00"
                        disabled={saving || !(line?.productId || line?.oneTime)}
                        className="tabular w-full text-right"
                      />
                      {rowErrors?.unitRatePerDay ? (
                        <p className="mt-1 text-xs text-destructive">{rowErrors.unitRatePerDay.message}</p>
                      ) : null}
                      {rate !== null && rateType ? (
                        <span className="block text-xs text-muted-foreground">{ratePerDayLabel(rateType)}</span>
                      ) : null}
                          </LineField>
                          <LineField caption="Line total" className="min-w-28">
                            <div className="tabular pt-1.5 text-sm font-medium">
{priced !== null ? formatMoney({ amount: priced, currency: "INR" }) : "—"}
                      {repaint > 0 ? <span className="block text-xs whitespace-nowrap text-muted-foreground">+ {paintMoney(repaint)} repaint</span> : null}
                            </div>
                          </LineField>
                          {lineStocks[index].checkable || lineStocks[index].oneTime ? (
                            <div className="ml-auto max-w-xs pt-5">
                              <InventoryChip stock={lineStocks[index]} />
                            </div>
                          ) : null}
                        </div>
                        <div className="space-y-2">
                      {!setLine && line?.productId && productsById.get(line.productId)?.hasVariants ? (
                        <>
                          <Select
                            {...register(`lines.${index}.variantId`, {
                              onChange: (event) => {
                                setValue(`lines.${index}.lineId`, "");
                                setValue(`lines.${index}.unitRatePerDay`, String(quotedFor(
                                  productsById.get(line.productId)!,
                                  productsById.get(line.productId)?.variants?.find((variant) => variant.id === event.target.value),
                                )), { shouldValidate: true });
                                setValue(`lines.${index}.rateOverride`, false);
                              },
                            })}
                            aria-label={`Variant for line ${index + 1}`}
                            aria-invalid={Boolean(rowErrors?.variantId)}
                            disabled={saving}
                            className="w-full md:max-w-sm"
                          >
                            <option value="">Choose a variant</option>
                            {/* An inactive variant cannot be priced, and a "Standard" with no stock beside real variants is
                                not a choice, so neither is offered; one already on the line stays so it still shows. */}
                            {(productsById.get(line.productId)
                              ? choosableVariants(productsById.get(line.productId)!, line.variantId || undefined)
                              : [])
                              .map((variant) => (
                              <option key={variant.id} value={variant.id}>
                                {variant.name} — {formatMoney(quotedMoney(variant.retailRate, variant.wholesaleRate, plannerPercent))} {ratePerDayLabel(productsById.get(line.productId)?.rateType)}
                              </option>
                            ))}
                          </Select>
                          {rowErrors?.variantId ? (
                            <p className="mt-1 text-xs text-destructive">
                              {rowErrors.variantId.message}
                            </p>
                          ) : null}
                        </>
                      ) : null}
                      {paint ? (
                        <>
                          <Controller
                            control={control}
                            name={`lines.${index}.colourId`}
                            render={({ field: colourField }) => (
                              <Select
                                value={colourField.value}
                                onChange={(event) => colourField.onChange(event.target.value)}
                                aria-label={`Colour for line ${index + 1}`}
                                aria-invalid={Boolean(rowErrors?.colourId)}
                                disabled={saving}
                                className="w-full md:max-w-sm"
                              >
                                <option value="">{paint.required ? "Choose a colour" : "No repaint (as quoted)"}</option>
                                {paint.colours.map((colour) => (
                                  <option key={colour.id} value={colour.id}>
                                    {colour.name}
                                  </option>
                                ))}
                              </Select>
                            )}
                          />
                          {rowErrors?.colourId ? <p className="mt-1 text-xs text-destructive">{rowErrors.colourId.message}</p> : null}
                          {paint.rate !== null ? <p className="max-w-prose text-xs text-muted-foreground">{repaintMessage(paint.rate)}</p> : null}
                          {line?.colourId ? (
                            <PaintPlanEditor
                              label={`line ${position + 1}`}
                              colours={paint.colours}
                              colourId={line.colourId}
                              quantity={Number(line.quantity) || 0}
                              rate={paint.rate}
                              on={line.planOn}
                              locked={Boolean(heldPaint(line)?.sources != null && heldPaint(line)?.colourId === Number(line.colourId))}
                              plan={line.plan ?? {}}
                              stock={colourStock.get(field.id)}
                              disabled={saving}
                              onToggle={(on) => setValue(`lines.${index}.planOn`, on, { shouldDirty: true })}
                              onChange={(plan) => setValue(`lines.${index}.plan`, plan, { shouldDirty: true })}
                            />
                          ) : null}
                        </>
                      ) : null}
                      <div className={cn("grid gap-2 sm:grid-cols-2", functions.length > 0 && "lg:grid-cols-3")}>
                        <Input
                          {...register(`lines.${index}.remark`)}
                          placeholder="Remark (optional)"
                          aria-label={`Purpose or remark for line ${index + 1}`}
                          aria-invalid={Boolean(rowErrors?.remark)}
                          maxLength={300}
                          disabled={saving}
                        />
                        {functions.length > 0 ? (
                          <Select
                            value={line?.functionKey ?? ""}
                            onChange={(event) =>
                              // A Mini Bundle's sets stay together, so they move to a function together.
                              (groupId !== null ? membersOf(groupId) : [index]).forEach((member) =>
                                setValue(`lines.${member}.functionKey`, event.target.value, { shouldDirty: true }),
                              )
                            }
                            aria-label={`Function for line ${position + 1}`}
                            disabled={saving}
                          >
                            <option value="">No function</option>
                            {functions.map((option) => (
                              <option key={option.key} value={option.key}>
                                For {option.name || "unnamed function"}
                                {option.date ? ` (${formatEventDate(option.date)})` : ""}
                              </option>
                            ))}
                          </Select>
                        ) : null}
                        {/* Picked from the list, or typed as a new name; a pick is what moves the line to its group. */}
                        <div>
                          <Combobox
                            value={line?.section ?? ""}
                            options={sectionOptions}
                            placeholder="Section (optional)"
                            aria-label={`Section for line ${position + 1}`}
                            aria-invalid={Boolean(rowErrors?.section)}
                            disabled={saving}
                            onChange={(next) => {
                              const name = next.trim();
                              if (name === (line?.section ?? "")) return;
                              // A Mini Bundle's sets stay together, so they move to a section together.
                              (groupId !== null ? membersOf(groupId) : [index]).forEach((member) =>
                                setValue(`lines.${member}.section`, name, { shouldDirty: true, shouldValidate: true }),
                              );
                            }}
                          />
                        </div>
                      </div>
                      {rowErrors?.section ? <p className="mt-1 text-xs text-destructive">{rowErrors.section.message}</p> : null}
                      {rowErrors?.remark ? <p className="mt-1 text-xs text-destructive">{rowErrors.remark.message}</p> : null}
                        </div>
                        {seesInfra && line?.productId && !line.oneTime && !setLine ? (
                          <LineMaterials
                            link={infraLink}
                            unsaved={isDirty}
                            line={materialsLine(line, rateType, fn)}
                            eventDate={watchedEventDate || undefined}
                            calculators={calculators.data}
                            calculations={lineCalculations.data}
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                  </Fragment>
                );
              })}
          </div>
        ) : null}

        <StockSummary stocks={[...lineStocks, ...newSetStocks.flat().map((part) => stockOf(part.key))]} dateLabel={watchedEventDate ? formatEventDate(watchedEventDate) : undefined} />

        {linesError ? (
          <CardContent className="border-t border-border">
            <Alert tone="error" title={linesError} />
          </CardContent>
        ) : null}
      </Card>
        </div>
        <aside className="space-y-4 xl:self-stretch">
          <Card>
            <CardHeader>
              <CardTitle>Charges &amp; discount</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
          <Field
            label="Security deposit"
            className="col-span-2"
            required
            error={errors.securityDeposit?.message}
            hint={revision ? "Stays as confirmed." : "INR. 0 if none."}
          >
            {(props) => (
              <Input
                {...props}
                {...register("securityDeposit")}
                inputMode="decimal"
                placeholder="5000.00"
                disabled={saving}
                readOnly={Boolean(revision)}
                className={cn("tabular text-right", revision && "cursor-not-allowed bg-muted")}
              />
            )}
          </Field>
          <Field
            label="Delivery charge"
            error={errors.deliveryCharge?.message}
          >
            {(props) => (
              <Input
                {...props}
                {...register("deliveryCharge")}
                inputMode="decimal"
                placeholder="0.00"
                disabled={saving}
                className="tabular text-right"
              />
            )}
          </Field>
          <Field
            label="Transportation charge"
            error={errors.transportationCharge?.message}
          >
            {(props) => (
              <Input
                {...props}
                {...register("transportationCharge")}
                inputMode="decimal"
                placeholder="0.00"
                disabled={saving}
                className="tabular text-right"
              />
            )}
          </Field>
          <Field
            label="Installation charge"
            className="col-span-2"
            error={errors.installationCharge?.message}
          >
            {(props) => (
              <Input
                {...props}
                {...register("installationCharge")}
                inputMode="decimal"
                placeholder="0.00"
                disabled={saving}
                className="tabular text-right"
              />
            )}
          </Field>
          <Field
            label="Discount"
            error={errors.discountAmount?.message}
            hint={
              watchedDiscountType === "PERCENT"
                ? "% off items after bundle discounts. Blank if none."
                : "Flat amount off, INR. Blank if none."
            }
            className="col-span-2"
          >
            {(props) => (
              <div className="flex gap-2">
                <Input
                  {...props}
                  {...register("discountAmount")}
                  inputMode="decimal"
                  placeholder={watchedDiscountType === "PERCENT" ? "10" : "0.00"}
                  disabled={saving}
                  className="tabular text-right"
                />
                <input type="hidden" {...register("discountType")} />
                <div role="group" aria-label="Discount type" className="inline-flex shrink-0 overflow-hidden rounded-md border border-input">
                  {(["FLAT", "PERCENT"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={watchedDiscountType === type}
                      aria-label={type === "FLAT" ? "Flat amount in rupees" : "Percentage"}
                      disabled={saving}
                      onClick={() => setValue("discountType", type, { shouldDirty: true, shouldValidate: true })}
                      className={cn(
                        "w-9 text-sm font-medium transition-colors",
                        watchedDiscountType === type
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {type === "FLAT" ? "₹" : "%"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Field>
            </CardContent>
          </Card>
          <Card className="xl:sticky xl:top-4">
            <CardHeader>
              <CardTitle>Estimate</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
            <EstimateRow label="Items after discounts" amount={taxable} />
            {repaintEstimate > 0 ? <EstimateRow label="Repaint charges (no discount)" amount={repaintEstimate} /> : null}
            {keptRepaint > 0 ? <EstimateRow label="Extra painting already charged" amount={keptRepaint} /> : null}
            {watchedDelivery + watchedTransportation + watchedInstallation > 0 ? (
              <EstimateRow label="Delivery, transportation & installation" amount={watchedDelivery + watchedTransportation + watchedInstallation} />
            ) : null}
            <EstimateRow label="Taxable amount" amount={taxableAll} />
            {gst ? (
              gst.intraState ? (
                <>
                  <EstimateRow label={`CGST (${(gstRate ?? 0) / 2}%)`} amount={gst.cgst} />
                  <EstimateRow label={`SGST (${(gstRate ?? 0) / 2}%)`} amount={gst.sgst} />
                </>
              ) : (
                <EstimateRow label={`IGST (${gstRate ?? 0}%)`} amount={gst.igst} />
              )
            ) : (
              <p className="text-muted-foreground">
                {company.data?.gstRate == null
                  ? "GST not set in company settings"
                  : !company.data.state?.trim()
                    ? "Set your state in company settings for GST"
                    : selectedCustomer
                      ? "Set this customer's state for GST"
                      : "Choose a customer for GST"}
              </p>
            )}
            {roundOffEstimate !== 0 ? <EstimateRow label="Round off" amount={roundOffEstimate} /> : null}
            <div className="flex items-baseline justify-between gap-6 border-t border-border pt-2">
              <span className="text-muted-foreground">Estimated total</span>
              <span className="tabular text-xl font-semibold">{formatMoney({ amount: estimate, currency: "INR" })}</span>
            </div>
              <Button type="submit" className="mt-3 w-full" disabled={saving || uploading > 0}>
                {saving ? <Loader2 className="animate-spin" /> : null}
                {revision ? "Save changes to the order" : existing ? "Save changes" : "Create quotation"}
              </Button>
            </CardContent>
          </Card>
        </aside>
      </div>
      {sentAbove ? (
        <ConfirmDialog
          title="Were these pieces never sent?"
          description={`${sentAbove.detail}. If the extra pieces never went out, the sent record is corrected, they count as in stock again and the customer is not charged for them. If they did go out, cancel and give a discount instead.`}
          confirmLabel="They were never sent, save"
          fallbackError="Could not save the order."
          action={() => revisionSave.mutateAsync({ values: sentAbove.values, sentWasWrong: true })}
          onDone={() => setSentAbove(null)}
          onClose={() => setSentAbove(null)}
        />
      ) : null}
    </form>
  );
}
