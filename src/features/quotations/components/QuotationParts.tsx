"use client";

import { taxableTotal } from "@/lib/gst";
import { Check, CalendarDays, Clock, ExternalLink, MapPin, Users, X } from "lucide-react";
import type { QuotationLineView, QuotationPlan, QuotationStatus, QuotationVenue, QuotationView } from "@/features/quotations/types";
import type { QuotationBucket } from "@/features/quotations/source";
import { discountLabel } from "@/features/quotations/discount";
import { paintMoney } from "@/features/quotations/paint";
import { MediaThumb, useLineMedia } from "@/features/master-data";
import { mediaFromUrl } from "@/features/master-data/api/backend";
import { quantityLabel } from "@/features/master-data/storefront";
import { formatMoney, type Money } from "@/lib/money";
import { InventoryChip, SetStockBadge, StockSummary, type LineStock } from "@/features/quotations/components/InventoryChip";
import { useDateStock } from "@/features/quotations/useDateStock";
import { useQuery } from "@tanstack/react-query";
import { useCan } from "@/features/auth";
import { calculationKeys, listCalculations, listCalculators } from "@/features/infra/api";
import { LineMaterials } from "@/features/infra/components/LineMaterials";
import { mandapSize, sharedLines } from "@/features/infra/calcs";
import { Badge } from "@/components/ui/badge";
import { Fragment } from "react";
import { SetHeadingRow } from "@/features/quotations/components/SetHeadingRow";
import { Card } from "@/components/ui/card";
import { PHONE_HIDDEN, Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const STATUS_VARIANT: Record<QuotationBucket, "default" | "success" | "warning" | "destructive" | "outline"> = {
  RECEIVED: "warning",
  NEW: "outline",
  REVIEWED: "warning",
  DISCARDED: "destructive",
  DRAFT: "default",
  SENT: "warning",
  ACCEPTED: "success",
  CONVERTED: "success",
  REJECTED: "destructive",
  EXPIRED: "destructive",
};

export const STATUS_LABEL: Record<QuotationBucket, string> = {
  RECEIVED: "Received",
  NEW: "New",
  REVIEWED: "Reviewed",
  DISCARDED: "Discarded",
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  CONVERTED: "Converted",
  // Stored as REJECTED; "Close Quotation" is what staff and customers call it (MOM-15).
  REJECTED: "Closed",
  EXPIRED: "Expired",
};

export function StatusBadge({ bucket }: { bucket: QuotationBucket }) {
  return <Badge variant={STATUS_VARIANT[bucket]}>{STATUS_LABEL[bucket]}</Badge>;
}

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });

/** An event date is a calendar date, so it is read and shown in UTC to stay on its day. */
export function formatEventDate(value: string | null | undefined, withWeekday = false): string {
  if (!value) return "Not set";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return withWeekday ? `${weekdayFormat.format(date)} ${dayFormat.format(date)}` : dayFormat.format(date);
}

/** "19:00" or "19:00:00" as "7:00 PM". */
export function formatTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const [h, m] = value.split(":").map(Number);
  if (!Number.isFinite(h)) return null;
  return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** A Google Maps link for a venue: the exact point when the customer picked one, else a search on the text. */
export function mapLink(venue: Pick<QuotationVenue, "text" | "latitude" | "longitude">): string {
  const query = venue.latitude != null && venue.longitude != null ? `${venue.latitude},${venue.longitude}` : encodeURIComponent(venue.text);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export const isPositive = (money?: Money | null) => money != null && Number(money.amount) > 0;

/** "Round Table (Red)" is the product "Round Table" in the variant "Red". */
function splitVariant(productName: string): { name: string; variant: string | null } {
  const match = /^(.*?)\s*\(([^()]+)\)$/.exec(productName);
  return match ? { name: match[1], variant: match[2] } : { name: productName, variant: null };
}

// ---- where the quotation is in its life ------------------------------------------------------

const STEPS: { status: QuotationStatus; label: string }[] = [
  { status: "DRAFT", label: "Draft" },
  { status: "SENT", label: "Sent" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "CONVERTED", label: "Order placed" },
];

type StageState = "completed" | "current" | "final" | "ended" | "upcoming";

const STAGE_STATE_LABEL: Record<StageState, string> = {
  completed: "completed",
  current: "current stage",
  final: "completed, final stage",
  ended: "current stage, ended",
  upcoming: "upcoming",
};

/**
 * Draft, Sent, Accepted, Order placed, drawn like the order page's stepper: filled check nodes for stages
 * passed, a ringed node for where the quotation is now, hollow dashed nodes for what is still to come, and
 * connectors solid up to the current stage and dashed after it. "Order placed" is the final stage (green).
 *
 * A quotation that was closed or expired shows the path it actually took (Draft, Sent if it was sent, then
 * Closed or Expired) rather than stages it can no longer reach. A draft closed or lapsed before sending was
 * never sent (MOM-15).
 */
export function StatusStepper({ status, wasSent = true }: { status: QuotationStatus; wasSent?: boolean }) {
  const ended = status === "REJECTED" || status === "EXPIRED";
  const steps = ended
    ? [...STEPS.slice(0, wasSent ? 2 : 1), { status, label: status === "REJECTED" ? "Closed" : "Expired" }]
    : STEPS;
  const reached = Math.max(0, steps.findIndex((s) => s.status === status));

  const stateOf = (index: number): StageState => {
    if (index < reached) return "completed";
    if (index > reached) return "upcoming";
    if (ended) return "ended";
    return status === "CONVERTED" ? "final" : "current";
  };

  return (
    <ol className="flex max-w-xl items-start" aria-label="Quotation progress">
      {steps.map((step, index) => {
        const state = stateOf(index);
        return (
          <li
            key={step.status}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
            aria-current={index === reached ? "step" : undefined}
          >
            {/* The connector leading into this stage, from the previous one's centre. */}
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-3.5 right-1/2 left-[-50%] -translate-y-1/2",
                  state === "upcoming"
                    ? "border-t-2 border-dashed border-border"
                    : state === "ended"
                      ? "h-0.5 bg-destructive/60"
                      : "h-0.5 bg-primary",
                )}
              />
            ) : null}

            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                state === "completed" && "border-primary bg-primary text-primary-foreground",
                state === "current" && "border-primary bg-card ring-4 ring-primary/20",
                state === "final" && "border-success bg-success text-card ring-4 ring-success/20",
                state === "ended" && "border-destructive bg-destructive text-destructive-foreground ring-4 ring-destructive/20",
                state === "upcoming" && "border-dashed border-muted-foreground/40 bg-card",
              )}
            >
              {state === "completed" || state === "final" ? (
                <Check className="size-4" strokeWidth={3} />
              ) : state === "ended" ? (
                <X className="size-4" strokeWidth={3} />
              ) : state === "current" ? (
                <span className="size-2.5 rounded-full bg-primary" />
              ) : null}
            </span>

            <span
              className={cn(
                "max-w-full truncate px-0.5 text-xs",
                state === "completed" && "text-foreground",
                (state === "current" || state === "final") && "font-semibold text-foreground",
                state === "ended" && "font-semibold text-destructive",
                state === "upcoming" && "text-muted-foreground",
              )}
            >
              {step.label}
              <span className="sr-only">, {STAGE_STATE_LABEL[state]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---- money -----------------------------------------------------------------------------------

/** The price laid out as a bill: what goes into it, the total, then the deposit and validity. The totals are the backend's. */
export function PriceGrid({ quotation: q }: { quotation: QuotationView }) {
  const tax = q.tax && q.tax.rate != null ? q.tax : null;
  const taxedCharges = Boolean(tax?.chargesTaxed);
  const rows: { label: string; value: string; strong?: boolean; muted?: boolean }[] = [
    { label: "Items", value: formatMoney(q.subtotalAmount ?? q.totalAmount) },
    ...(q.bundleDiscounts ?? []).map((b) => ({ label: `${b.name} (${b.percent}% off)`, value: `− ${formatMoney(b.amount)}` })),
    { label: "Delivery", value: isPositive(q.deliveryCharge) ? formatMoney(q.deliveryCharge) : "None", muted: !isPositive(q.deliveryCharge) },
    { label: "Transportation", value: isPositive(q.transportationCharge) ? formatMoney(q.transportationCharge) : "None", muted: !isPositive(q.transportationCharge) },
    { label: "Installation", value: isPositive(q.installationCharge) ? formatMoney(q.installationCharge) : "None", muted: !isPositive(q.installationCharge) },
    { label: discountLabel(q.discountType, q.discountPercent), value: isPositive(q.discountAmount) ? `− ${formatMoney(q.discountAmount)}` : "None", muted: !isPositive(q.discountAmount) },
    // GST is charged on the repaint, delivery, transportation and installation too: the taxable amount is all of it. A
    // quotation made before that kept the repaint charge outside the tax.
    ...(isPositive(q.repaintAmount) && (taxedCharges || !tax) ? [{ label: "Repaint charges", value: formatMoney(q.repaintAmount) }] : []),
    ...(tax
      ? [
          { label: "Taxable amount", value: formatMoney({ ...tax.taxableAmount, amount: taxableTotal(tax) }) },
          ...(tax.intraState
            ? [
                { label: `CGST (${(tax.rate ?? 0) / 2}%)`, value: formatMoney(tax.cgst) },
                { label: `SGST (${(tax.rate ?? 0) / 2}%)`, value: formatMoney(tax.sgst) },
              ]
            : [{ label: `IGST (${tax.rate}%)`, value: formatMoney(tax.igst) }]),
        ]
      : [{ label: "GST", value: "Not set", muted: true }]),
    ...(isPositive(q.repaintAmount) && tax && !taxedCharges ? [{ label: "Repaint charges (no GST)", value: formatMoney(q.repaintAmount) }] : []),
    ...(q.roundOffAmount && Number(q.roundOffAmount.amount) !== 0
      ? [{
          label: "Round off",
          value: `${Number(q.roundOffAmount.amount) > 0 ? "+" : "−"}${formatMoney({ ...q.roundOffAmount, amount: Math.abs(Number(q.roundOffAmount.amount)) })}`,
        }]
      : []),
    { label: "Total", value: formatMoney(q.totalAmount), strong: true },
    q.depositWaiver?.waived
      ? { label: "Security deposit", value: `Waived (${formatMoney(q.depositWaiver.amount)})`, muted: true }
      : { label: "Security deposit (refundable, not taxed)", value: formatMoney(q.totalSecurityDeposit) },
    { label: "Valid until", value: formatEventDate(q.validUntil) },
  ];
  // Two halves side by side where there is room: what is charged, then the tax and what it comes to. One under the other,
  // in the same order, where there is not.
  const split = rows.findIndex((row) => row.label === "Taxable amount" || row.label === "GST");
  return (
    <div className="@container text-sm">
      <div className="grid items-start gap-x-12 @xl:grid-cols-2">
        {[rows.slice(0, split), rows.slice(split)].map((half, side) => (
          <dl key={side}>
            {/* Labels can repeat (the same bundle added twice gives two equal discount rows), so the key adds the position. */}
            {half.map((row, index) => (
              <div
                key={`${row.label}-${index}`}
                className={cn(
                  "flex items-baseline justify-between gap-4 py-1",
                  row.strong && "my-1 border-y border-border py-2 text-base font-semibold",
                )}
              >
                <dt className={cn("min-w-0", !row.strong && "text-muted-foreground")}>{row.label}</dt>
                <dd className={cn("tabular text-right", row.muted && "text-muted-foreground")}>{row.value}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </div>
  );
}

// ---- lines grouped by function ---------------------------------------------------------------

interface Group {
  key: string;
  name: string | null;
  date: string | null;
  startTime: string | null;
  venue: string | null;
  lines: QuotationLineView[];
}

/** The lines under the function each serves, in the order they appear. A quotation with no functions is one group. */
function groupLines(lines: QuotationLineView[]): Group[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const key = line.functionName ? `${line.functionName}|${line.functionDate ?? ""}` : "";
    const group = groups.get(key) ?? {
      key,
      name: line.functionName ?? null,
      date: line.functionDate ?? null,
      startTime: line.functionStartTime ?? null,
      venue: line.functionVenue ?? null,
      lines: [],
    };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/**
 * `before` is how many lines sit above this table, so the numbers run on across a quotation's functions. `stocks`, when
 * given, adds the Inventory column: each line's stock on its date.
 */
function LineRows({
  lines,
  before = 0,
  stocks,
  materials,
}: {
  lines: QuotationLineView[];
  before?: number;
  stocks?: Map<string, LineStock>;
  /** At the right end of the row: its infra materials (ADR-024), for a mandap, stage, panelling or truss line. */
  materials?: (line: QuotationLineView) => React.ReactNode;
}) {
  const media = useLineMedia();
  return (
    <TableWrapper>
      {/* Tighter cells and a smaller picture on a phone, so the item's name has room. */}
      <Table className="max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
        <THead>
          <tr>
            <TH className={cn("w-12", PHONE_HIDDEN)}>Sr</TH>
            <TH>Item</TH>
            <TH className="text-right">Qty</TH>
            <TH className={cn("text-right", PHONE_HIDDEN)}>Days</TH>
            <TH className={cn("text-right whitespace-nowrap", PHONE_HIDDEN)}>Rate / day</TH>
            <TH className="text-right">Amount</TH>
            {stocks ? <TH className="sm:w-56">Inventory</TH> : null}
          </tr>
        </THead>
        <TBody>
          {lines.map((line, index) => {
            const { name, variant } = splitVariant(line.productName);
            const set = line.miniBundle;
            const startsSet = set && lines[index - 1]?.bundleGroupId !== line.bundleGroupId;
            // A heading where the section of the event changes; "Other items" after the sections.
            const section = line.bundleSection?.trim() ?? "";
            const previousSection = index > 0 ? (lines[index - 1].bundleSection?.trim() ?? "") : "";
            const startsSection =
              section.toLowerCase() !== previousSection.toLowerCase() && (section !== "" || previousSection !== "");
            return (
              <Fragment key={line.id}>
              {startsSection ? (
                <tr className="border-t border-border">
                  <td colSpan={stocks ? 7 : 6} className="px-4 pt-2.5 pb-1 text-xs font-semibold text-primary">
                    {section || "Other items"}
                  </td>
                </tr>
              ) : null}
              {startsSet ? (
                <SetHeadingRow
                  name={line.bundleName ?? "Mini Bundle"}
                  sets={set.sets}
                  days={line.rentalDays}
                  discountPercent={line.bundleDiscountPercent}
                  lineTotals={lines.filter((l) => l.bundleGroupId === line.bundleGroupId).map((l) => Number(l.lineTotal.amount))}
                  before={1}
                  between={4}
                  after={stocks ? 1 : 0}
                  stock={
                    stocks ? (
                      <SetStockBadge
                        parts={lines
                          .filter((l) => l.bundleGroupId === line.bundleGroupId)
                          .flatMap((l) => {
                            const found = stocks.get(l.id);
                            return found ? [{ name: l.productName, stock: found }] : [];
                          })}
                      />
                    ) : null
                  }
                />
              ) : null}
              <TR>
                <TD className={cn("tabular text-muted-foreground", PHONE_HIDDEN)}>{before + index + 1}</TD>
                <TD>
                  <div className="flex items-center gap-2.5">
                    {/* A one-time line has no product to take a picture from: it shows the one uploaded for it. */}
                    <MediaThumb
                      className="max-sm:size-8"
                      media={line.oneTime && line.imageUrl ? [mediaFromUrl(line.imageUrl)] : media(line.productId, line.variantId)}
                    />
                    <div className="min-w-0">
                      <span className="font-medium">{name}</span>
                      {variant ? <Badge className="ml-1.5 align-middle">{variant}</Badge> : null}
                      {line.oneTime ? <Badge className="ml-1.5 align-middle">One-time</Badge> : null}
                      {line.paint ? <Badge className="ml-1.5 align-middle">{line.paint.colour}</Badge> : null}
                      {line.categoryName ? <span className="block text-xs text-muted-foreground">{line.categoryName}</span> : null}
                      {line.remark ? <span className="block text-xs italic text-muted-foreground">{line.remark}</span> : null}
                      <span className="tabular block text-xs text-muted-foreground sm:hidden">
                        {formatMoney(line.unitRatePerDay)} a day · {line.rentalDays} {line.rentalDays === 1 ? "day" : "days"}
                      </span>
                    </div>
                  </div>
                </TD>
                {/* Pieces are what Qty means; a length or an area says what it counts ("30 rft"). */}
                <TD className="tabular text-right">
                  {line.rateType && line.rateType !== "Qty" ? quantityLabel(line.quantity, line.rateType) : line.quantity}
                  {line.lengthFt && line.widthFt ? (
                    <span className="block text-xs text-muted-foreground">
                      {line.lengthFt} × {line.widthFt} ft
                    </span>
                  ) : null}
                </TD>
                <TD className={cn("tabular text-right", PHONE_HIDDEN)}>{line.rentalDays}</TD>
                <TD className={cn("tabular text-right", PHONE_HIDDEN)}>{formatMoney(line.unitRatePerDay)}</TD>
                <TD className="tabular text-right font-medium">
                  {formatMoney(line.lineTotal)}
                  {line.paint ? <span className="block text-xs font-normal text-muted-foreground">+ {paintMoney(line.paint.amount)} repaint</span> : null}
                </TD>
                {stocks ? (
                  <TD>
                    {/* Saved materials take two buttons: without room beside the stock they go under it, never over it. */}
                    <div className="flex items-center gap-x-3 gap-y-1.5 has-[a]:flex-wrap">
                      <div className="flex-1">
                        <InventoryChip
                          stock={stocks.get(line.id) ?? { checkable: false, needsDate: false, pending: false, failed: false }}
                        />
                      </div>
                      {materials ? <div className="max-w-56 empty:hidden [&>:first-child]:mt-0">{materials(line)}</div> : null}
                    </div>
                  </TD>
                ) : null}
              </TR>
              </Fragment>
            );
          })}
        </TBody>
      </Table>
    </TableWrapper>
  );
}

/** The quotation stages in which the stock on its date is still worth checking. */
const STOCK_CHECKED: readonly QuotationStatus[] = ["DRAFT", "SENT", "ACCEPTED"];

const sum = (lines: QuotationLineView[]) => lines.reduce((total, l) => total + Number(l.lineTotal.amount), 0);

/**
 * The priced lines, one card per function (name, date, time, venue, guests, setup and tear-down when the customer's plan is
 * known), or a single table when the quotation has no functions. Each card ends in what that function comes to.
 */
export function LinesByFunction({ quotation, plan }: { quotation: QuotationView; plan?: QuotationPlan }) {
  const groups = groupLines(quotation.lines);
  const named = groups.some((g) => g.name);
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((count, g) => count + g.lines.length, 0));

  // The Inventory column: what is free on each line's date. Shown while the quotation can still be acted on; once it is
  // converted, rejected or expired the stock is either held by its own order or no longer wanted, so it is left out.
  const showStock = STOCK_CHECKED.includes(quotation.status);
  const checked = quotation.lines.filter((line) => line.productId && !line.oneTime);
  const stock = useDateStock({
    eventDate: quotation.eventDate ?? undefined,
    excludeQuotationId: quotation.id,
    enabled: showStock,
    lines: checked.map((line) => ({
      key: line.id,
      productId: line.productId,
      variantId: line.variantId ?? undefined,
      quantity: line.quantity,
      rentalDays: line.rentalDays,
      functionDate: line.functionDate ?? undefined,
    })),
  });
  const stocks = showStock
    ? new Map<string, LineStock>(
        quotation.lines.map((line) => [
          line.id,
          {
            oneTime: Boolean(line.oneTime),
            checkable: Boolean(line.productId),
            result: stock.results.get(line.id),
            needsDate: !(line.functionDate || quotation.eventDate),
            pending: stock.pending,
            failed: stock.failed,
          },
        ]),
      )
    : undefined;
  // Materials for a mandap, stage, panelling, truss or barricade line (ADR-024), while the quotation can still be acted
  // on; once it is an order, its calculations belong to the order and are worked on there.
  const seesInfra = useCan("INFRA_VIEW") && showStock;
  const calculators = useQuery({
    queryKey: ["infra", "calculators"],
    queryFn: ({ signal }) => listCalculators(signal),
    enabled: seesInfra,
  });
  const lineCalculations = useQuery({
    queryKey: calculationKeys.of({ quotationId: quotation.id }),
    queryFn: ({ signal }) => listCalculations(signal, { quotationId: quotation.id }),
    enabled: seesInfra,
  });
  const materials = seesInfra
    ? (line: QuotationLineView) => {
        if (!line.productId || line.oneTime || line.miniBundle) return null;
        // Lines of the same product, variant and function share one calculation; pieces add up. A mandap priced by area
        // has one for each size.
        const size = mandapSize(calculators.data, line);
        const shared = sharedLines(
          quotation.lines
            .filter((other) => other.productId && !other.oneTime && !other.miniBundle)
            .map((other) => ({ ...other, size: size ? mandapSize(calculators.data, other) : undefined })),
          { productId: line.productId, variantId: line.variantId, functionName: line.functionName, size },
          !line.rateType || line.rateType === "Qty",
        );
        return (
          <LineMaterials
            link={{ quotationId: quotation.id }}
            unsaved={false}
            line={{
              productId: String(line.productId),
              variantId: line.variantId ? String(line.variantId) : undefined,
              productName: line.productName,
              units: shared.units,
              feet: line.rateType === "RFt" ? shared.total : undefined,
              size,
              shared: shared.count,
              rentalDays: shared.rentalDays,
              functionName: line.functionName ?? undefined,
              functionDate: line.functionDate ?? undefined,
            }}
            eventDate={quotation.eventDate ?? undefined}
            calculators={calculators.data}
            calculations={lineCalculations.data}
          />
        );
      }
    : undefined;

  const summary = stocks ? (
    <StockSummary
      stocks={[...stocks.values()]}
      dateLabel={quotation.eventDate ? formatEventDate(quotation.eventDate) : undefined}
    />
  ) : null;

  if (!named) {
    return (
      <Card className="overflow-hidden">
        <LineRows lines={quotation.lines} stocks={stocks} materials={materials} />
        {summary}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((group, groupIndex) => {
        const se = plan?.subEvents.find((s) => s.name === group.name);
        const venue = group.venue ?? se?.venue ?? se?.venueDetail?.label ?? null;
        const time = formatTime(group.startTime ?? se?.startTime);
        const end = formatTime(se?.endTime);
        return (
          <Card key={group.key} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border bg-muted/40 px-4 py-3">
              <h3 className="text-sm font-semibold">{group.name ?? "Whole event"}</h3>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {group.date ? (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="size-3.5" /> {formatEventDate(group.date, true)}
                  </span>
                ) : null}
                {time ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" /> {time}
                    {end ? ` – ${end}` : ""}
                  </span>
                ) : null}
                {venue ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" /> {venue}
                  </span>
                ) : null}
                {se?.guestCount ? (
                  <span className="inline-flex items-center gap-1">
                    <Users className="size-3.5" /> {se.guestCount} guests
                  </span>
                ) : null}
                {se?.setupOn || se?.teardownOn ? (
                  <span>
                    Setup {formatEventDate(se?.setupOn)} · Tear-down {formatEventDate(se?.teardownOn)}
                  </span>
                ) : null}
              </span>
              <span className="tabular ml-auto text-sm font-semibold">{formatMoney({ amount: sum(group.lines), currency: "INR" })}</span>
            </div>
            <LineRows lines={group.lines} before={starts[groupIndex]} stocks={stocks} materials={materials} />
          </Card>
        );
      })}
      {summary}
    </div>
  );
}

/** The venue as a row with a map link, or a line saying there is none. */
export function VenueRow({ venue, onEdit }: { venue: QuotationVenue | null | undefined; onEdit?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
      <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {venue ? (
        <>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Venue</p>
            <p className="font-medium wrap-break-word">{venue.text}</p>
          </div>
          <a
            href={mapLink(venue)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-primary hover:bg-muted"
          >
            Open map <ExternalLink className="size-3" />
          </a>
        </>
      ) : (
        <p className="flex-1 text-muted-foreground">No venue was given.</p>
      )}
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex shrink-0 items-center rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted"
        >
          {venue ? "Change" : "Add venue"}
        </button>
      ) : null}
    </div>
  );
}
