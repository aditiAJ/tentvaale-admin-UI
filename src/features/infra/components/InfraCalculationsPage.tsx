"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, Loader2, Lock, Trash2, Truck, Unlock } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import {
  allocateCalculation,
  calculationKeys,
  createOutsourcing,
  deleteCalculation,
  getCalculation,
  listCalculations,
  outsourcingKeys,
  releaseCalculation,
} from "@/features/infra/api";
import { OUTSOURCING_STATUS_LABELS } from "@/features/infra/outsourcing";
import { SOURCE_LABELS, STATUS_LABELS, ceilingText, dayLabel, lineChangeText, lineSizeText, outsideText, platformSummary, rangeLabel, sameLineSize } from "@/features/infra/calcs";
import type {
  BarricadeInputs,
  BarricadeLayout,
  CalculationDetail,
  MandapInputs,
  MandapLayout,
  PanellingInputs,
  PanellingLayout,
  StageInputs,
  StageLayout,
  TrussInputs,
  TrussLayout,
} from "@/features/infra/types";
import { MandapDrawing } from "@/features/infra/components/MandapDrawing";
import { StageDrawing } from "@/features/infra/components/StageDrawing";
import { PanellingDrawing } from "@/features/infra/components/PanellingDrawing";
import { RuleBadges } from "@/features/infra/components/RuleBadges";
import { StockTable } from "@/features/infra/components/StockTable";
import { TrussDrawing } from "@/features/infra/components/TrussDrawing";
import { TrussPiecesPanel } from "@/features/infra/components/TrussPiecesPanel";
import { formatDateTime } from "@/lib/format";
import { ApiError } from "@/services/api-client";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

const STATUS_VARIANT = { SAVED: "default", ALLOCATED: "success", RELEASED: "outline" } as const;

function StatusBadge({ status }: { status: keyof typeof STATUS_VARIANT }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABELS[status] ?? status}</Badge>;
}

/** Where a calculation's quotation or order is opened. */
const linkHref = (c: { quotationId?: string; orderId?: string }) =>
  c.quotationId ? `/quotations?id=${c.quotationId}` : c.orderId ? `/orders?id=${c.orderId}` : null;

/** Saved infra calculations: the list, or one of them when the address carries `?id=`. */
export function InfraCalculationsPage({ calculationId }: { calculationId: number | null }) {
  return calculationId ? <CalculationDetailView id={calculationId} /> : <CalculationList />;
}

function CalculationList() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: calculationKeys.list,
    queryFn: ({ signal }) => listCalculations(signal),
  });
  const rows = data ?? [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Infra calculations"
        description="Saving holds no stock. Stock is held once a calculation is allocated, until it is released or its order is cancelled."
      />
      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Calculation</TH>
                <TH>For</TH>
                <TH>Event</TH>
                <TH>Warehouse</TH>
                <TH className="text-right">To outsource</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={6} /> : null}
              {rows.map((c) => (
                <TR key={c.id}>
                  <TD className="whitespace-normal">
                    <Link href={`/infra/calculations?id=${c.id}`} className="font-medium text-primary hover:underline">
                      {c.title}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      #{c.id} · saved {formatDateTime(c.createdAt)}
                      {c.createdBy ? ` by ${c.createdBy}` : ""}
                    </div>
                  </TD>
                  <TD className="whitespace-normal">
                    {c.linkLabel && linkHref(c) ? (
                      <Link href={linkHref(c)!} className="hover:underline">
                        {c.linkLabel}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                    {c.lineLabel ? (
                      <div className="text-xs text-muted-foreground">
                        {c.lineLabel}
                        {c.units > 1 ? ` · ${c.units} of them` : ""}
                      </div>
                    ) : null}
                  </TD>
                  <TD>{rangeLabel(c.eventStart, c.eventEnd)}</TD>
                  <TD>{c.warehouseName}</TD>
                  <TD className="text-right tabular-nums">{outsideText(c) || 0}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {c.replacedById ? <Badge variant="outline">Recalculated</Badge> : <StatusBadge status={c.status} />}
                      {c.eventDateChanged ? <Badge variant="warning">Event date changed</Badge> : null}
                      {c.lineChange ? <Badge variant="warning">Check materials</Badge> : null}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
        {isError ? (
          <EmptyState
            title="Could not load the calculations"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {!isPending && !isError && rows.length === 0 ? (
          <EmptyState
            icon={<ClipboardList />}
            title="No saved calculations yet"
            description="Use Work out materials on a quotation line for a mandap, stage, panelling, truss or barricade product."
          />
        ) : null}
      </Card>
    </div>
  );
}

function CalculationDetailView({ id }: { id: number }) {
  const canCalculate = useCan("INFRA_CALCULATE");
  const canHold = useCan("INFRA_MANAGE");
  const canOutsource = useCan("OUTSOURCING_MANAGE");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { data: calc, isPending, isError, error, refetch } = useQuery({
    queryKey: calculationKeys.byId(id),
    queryFn: ({ signal }) => getCalculation(id, signal),
  });

  const show = (next: CalculationDetail) => {
    queryClient.setQueryData(calculationKeys.byId(id), next);
    queryClient.invalidateQueries({ queryKey: calculationKeys.list });
  };

  const allocate = useMutation({
    mutationFn: () => allocateCalculation(id),
    onSuccess: (outcome) => {
      show(outcome.calculation);
      if (outcome.allocated) {
        setNotice(null);
        toast.success(outcome.message);
      } else {
        setNotice(outcome.message);
        toast.warning("Stock has changed: nothing was reserved");
      }
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not allocate."),
  });

  const outsource = useMutation({
    mutationFn: () => createOutsourcing(id),
    onSuccess: (made) => {
      queryClient.invalidateQueries({ queryKey: outsourcingKeys.list });
      queryClient.invalidateQueries({ queryKey: calculationKeys.byId(id) });
      toast.success(`Draft ${made.docNumber} made with the short items`);
      router.push(`/infra/outsourcing?id=${made.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not make the outsourcing quotation."),
  });

  if (isPending) {
    return (
      <Card>
        <TableWrapper>
          <Table>
            <TBody>
              <TableSkeleton columns={4} />
            </TBody>
          </Table>
        </TableWrapper>
      </Card>
    );
  }
  if (isError || !calc) {
    return (
      <EmptyState
        title="Could not load this calculation"
        description={error instanceof Error ? error.message : undefined}
        action={
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const openShort = calc.shortage.reduce((n, l) => n + l.open, 0);
  return (
    <div className="space-y-4">
      <Link href="/infra/calculations" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All calculations
      </Link>
      <PageHeader
        title={calc.title}
        description={`#${calc.id} · saved ${formatDateTime(calc.createdAt)}${calc.createdBy ? ` by ${calc.createdBy}` : ""}`}
        actions={
          canCalculate || canHold ? (
            <div className="flex flex-wrap gap-2">
              {canCalculate && calc.deletable ? (
                <Button variant="outline" onClick={() => setDeleting(true)}>
                  <Trash2 />
                  Delete
                </Button>
              ) : null}
              {!canHold || calc.replacedById ? null : calc.status === "ALLOCATED" ? (
              <Button variant="outline" onClick={() => setReleasing(true)}>
                <Unlock />
                Release
              </Button>
            ) : (
              <Button onClick={() => allocate.mutate()} disabled={allocate.isPending || Boolean(calc.stockProblem)}>
                {allocate.isPending ? <Loader2 className="animate-spin" /> : <Lock />}
                Confirm allocation
              </Button>
            )}
            </div>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {calc.replacedById ? <Badge variant="outline">Recalculated</Badge> : <StatusBadge status={calc.status} />}
        <RuleBadges codes={calc.unconfirmedRules} />
      </div>

      {notice ? <Alert tone="warning" title={notice} /> : null}
      {!notice && calc.planChanged ? (
        <Alert tone="warning" title="Stock has changed since this plan was saved. Confirming will show the new plan first and reserve nothing." />
      ) : null}
      {calc.stockProblem ? <Alert tone="error" title={calc.stockProblem} /> : null}
      {calc.eventDateChange ? (
        <Alert
          tone="warning"
          title={`The event date of ${calc.linkLabel ?? "the linked event"} moved from ${dayLabel(calc.eventDateChange.savedWith)} to ${calc.eventDateChange.now ? dayLabel(calc.eventDateChange.now) : "no date"} after this was saved.`}
        >
          {calc.status === "ALLOCATED"
            ? `This calculation still holds stock for its own days (${rangeLabel(calc.eventStart, calc.eventEnd)}); nothing was moved. Release it and calculate again for the new date`
            : `This calculation was made for its own days (${rangeLabel(calc.eventStart, calc.eventEnd)}). Calculate again for the new date`}
          {calc.outsourcing.length ? ", and check its outsourcing quotations" : ""}.
        </Alert>
      ) : null}
      {calc.lineChange && calc.status !== "RELEASED" ? (
        <Alert tone="warning" title={`Check materials: ${lineChangeText(calc.lineChange)}.`}>
          {calc.lineChange.gone
            ? calc.status === "ALLOCATED"
              ? "It still holds stock: release it, and delete it if it is no longer wanted."
              : "Delete it if it is no longer wanted."
            : `It was worked out for ${rangeLabel(calc.eventStart, calc.eventEnd)}${calc.units > 1 ? `, ${calc.units} of them` : ""}; nothing was changed. Recalculate it from the quotation line.`}
        </Alert>
      ) : null}
      {calc.holdNote ? <Alert tone={calc.status === "ALLOCATED" ? "info" : "warning"} title={calc.holdNote} /> : null}
      {calc.replacedById ? (
        <Alert tone="info" title={`Recalculated: materials #${calc.replacedById} replaced this one.`}>
          <Link href={`/infra/calculations?id=${calc.replacedById}`} className="text-primary hover:underline">
            Open #{calc.replacedById}
          </Link>
        </Alert>
      ) : calc.status === "RELEASED" ? (
        <Alert
          tone="info"
          title={`Released ${calc.releasedAt ? formatDateTime(calc.releasedAt) : ""}${calc.releaseReason ? `: ${calc.releaseReason}` : ""}`}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="space-y-3 p-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Event</dt>
            <dd>{rangeLabel(calc.eventStart, calc.eventEnd)}</dd>
            <dt className="text-muted-foreground">Warehouse</dt>
            <dd>
              {calc.warehouseName}
              {calc.useOtherWarehouses ? ", then other warehouses" : " only"}
            </dd>
            <dt className="text-muted-foreground">For</dt>
            <dd>
              {calc.linkLabel && linkHref(calc) ? (
                <Link href={linkHref(calc)!} className="text-primary hover:underline">
                  {calc.linkLabel}
                </Link>
              ) : (
                (calc.linkLabel ?? "No quotation or order")
              )}
              {calc.lineLabel ? (
                <span className="block text-xs text-muted-foreground">
                  Line: {calc.lineLabel}
                  {calc.units > 1 ? ` · ${calc.units} of them` : ""}
                </span>
              ) : null}
            </dd>
            <dt className="text-muted-foreground">Size</dt>
            <dd>
              <SizeText calcType={calc.calcType} inputs={calc.inputs} layout={calc.layout} />
            </dd>
            {calc.allocatedAt && calc.status === "ALLOCATED" ? (
              <>
                <dt className="text-muted-foreground">Allocated</dt>
                <dd>{formatDateTime(calc.allocatedAt)}</dd>
              </>
            ) : null}
          </dl>
          {calc.calcType === "STAGE" ? (
            <StageDrawing layout={calc.layout as StageLayout} lengthFt={(calc.inputs as StageInputs).lengthFt} widthFt={(calc.inputs as StageInputs).widthFt} />
          ) : calc.calcType === "PANELLING" ? (
            <PanellingDrawing layout={calc.layout as PanellingLayout} />
          ) : calc.calcType === "TRUSS" ? (
            <>
              <Alert tone="warning" title={(calc.layout as TrussLayout).safetyNote} />
              <TrussDrawing
                layout={calc.layout as TrussLayout}
                boxLengthFt={(calc.inputs as TrussInputs).boxLengthFt}
                boxWidthFt={(calc.inputs as TrussInputs).boxWidthFt}
              />
            </>
          ) : calc.calcType === "BARRICADE" ? null : (
            <MandapDrawing layout={calc.layout as MandapLayout} lengthFt={(calc.inputs as MandapInputs).lengthFt} widthFt={(calc.inputs as MandapInputs).widthFt} />
          )}
          {calc.sameEvent.length ? (
            <div className="text-sm">
              <p className="font-medium">Other structures for this event</p>
              <ul className="mt-1 space-y-0.5">
                {calc.sameEvent.map((s) => (
                  <li key={s.id}>
                    <Link href={`/infra/calculations?id=${s.id}`} className="text-primary hover:underline">
                      {s.title}
                    </Link>{" "}
                    <span className="text-xs text-muted-foreground">({STATUS_LABELS[s.status] ?? s.status})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">What they hold once allocated is not counted again here.</p>
            </div>
          ) : null}
        </Card>

        <Card className="space-y-4 p-4">
          {calc.status === "ALLOCATED" ? (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Held for this event</h2>
              <TableWrapper>
                <Table>
                  <THead>
                    <tr>
                      <TH>Item</TH>
                      <TH>From</TH>
                      <TH className="text-right">Quantity</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {calc.allocation.map((a) => (
                      <TR key={a.id}>
                        <TD className="whitespace-normal">
                          <div className="font-medium">{a.sizeLabel}</div>
                          {a.structuralUse ? <div className="text-xs text-muted-foreground">{a.structuralUse}</div> : null}
                        </TD>
                        <TD>{SOURCE_LABELS[a.source]}</TD>
                        <TD className="text-right tabular-nums">{a.qty}</TD>
                      </TR>
                    ))}
                    {calc.requirement
                      .filter((r) => r.itemType === "CEILING")
                      .map((r) => (
                        <TR key={`count-${r.id}`}>
                          <TD className="whitespace-normal">
                            <div className="font-medium">{r.sizeLabel}</div>
                            {r.structuralUse ? <div className="text-xs text-muted-foreground">{r.structuralUse}</div> : null}
                          </TD>
                          <TD className="text-muted-foreground">Counted only</TD>
                          <TD className="text-right tabular-nums">{r.required}</TD>
                        </TR>
                      ))}
                  </TBody>
                </Table>
              </TableWrapper>
              {calc.reserved.length ? (
                <p className="text-xs text-muted-foreground">
                  Reserved from {dayLabel(calc.reserved[0].from)} to {dayLabel(calc.reserved[0].to)} as “{calc.reserved[0].reference}”. Quotations
                  show it among what holds the stock.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Nothing comes from own stock, so nothing is reserved.</p>
              )}
            </section>
          ) : calc.currentStock ? (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Stock for these days</h2>
              <StockTable stock={calc.currentStock} caption="Checked just now." />
            </section>
          ) : null}
          {calc.currentStock?.pieces ? (
            <TrussPiecesPanel pieces={calc.currentStock.pieces} caption={calc.status === "ALLOCATED" ? "As stock stands now, not counting what this holds." : "Checked just now."} />
          ) : null}
          {calc.shortage.length || calc.outsourcing.length ? (
            <section className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Outside</h2>
                {canOutsource && openShort > 0 && calc.status !== "RELEASED" ? (
                  <Button size="sm" onClick={() => outsource.mutate()} disabled={outsource.isPending}>
                    {outsource.isPending ? <Loader2 className="animate-spin" /> : <Truck />}
                    Create outsourcing quotation
                  </Button>
                ) : null}
              </div>
              {calc.shortage.length ? (
                <p className="text-sm">
                  <span className="font-medium">To source outside: </span>
                  {calc.shortage
                    .map((l) => `${l.shortage} × ${l.sizeLabel}${l.structuralUse ? ` (${l.structuralUse.toLowerCase()})` : ""}${l.accepted ? `, ${l.accepted} accepted, ${l.open} open` : ""}`)
                    .join("; ")}
                </p>
              ) : null}
              {calc.outsourcing.length ? (
                <ul className="space-y-0.5 text-sm">
                  {calc.outsourcing.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-2">
                      <Link href={`/infra/outsourcing?id=${o.id}`} className="text-primary hover:underline">
                        {o.docNumber}
                      </Link>
                      <span className="text-muted-foreground">{o.supplierName ?? "supplier not chosen"}</span>
                      <Badge variant="outline">{OUTSOURCING_STATUS_LABELS[o.status] ?? o.status}</Badge>
                      {o.requirementChanged ? <Badge variant="warning">Requirement changed</Badge> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </Card>
      </div>

      {deleting ? (
        <ConfirmDialog
          title="Delete this calculation?"
          description={`It is removed for good${calc.outsourcing.length ? ", with its draft outsourcing quotations" : ""}. It holds no stock and nothing of it reached a supplier.`}
          confirmLabel="Delete calculation"
          destructive
          fallbackError="Could not delete the calculation."
          action={() => deleteCalculation(id)}
          onDone={() => {
            setDeleting(false);
            queryClient.removeQueries({ queryKey: calculationKeys.byId(id) });
            queryClient.invalidateQueries({ queryKey: calculationKeys.list });
            queryClient.invalidateQueries({ queryKey: outsourcingKeys.list });
            toast.success("Calculation deleted");
            router.push("/infra/calculations");
          }}
          onClose={() => setDeleting(false)}
        />
      ) : null}
      {releasing ? (
        <ConfirmDialog
          title="Release this allocation?"
          description="The stock it holds is freed at once and other bookings can use it. The calculation stays saved and can be allocated again."
          confirmLabel="Release"
          fallbackError="Could not release."
          action={() => releaseCalculation(id)}
          onDone={() => {
            setReleasing(false);
            queryClient.invalidateQueries({ queryKey: calculationKeys.byId(id) });
            queryClient.invalidateQueries({ queryKey: calculationKeys.list });
            toast.success("Released: the stock is free again");
          }}
          onClose={() => setReleasing(false)}
        />
      ) : null}
    </div>
  );
}

/** The size line of a saved calculation, in the words of its calculator. */
function SizeText({
  calcType,
  inputs,
  layout,
}: {
  calcType: string;
  inputs: CalculationDetail["inputs"];
  layout: CalculationDetail["layout"];
}) {
  if (calcType === "BARRICADE") {
    const i = inputs as BarricadeInputs;
    const l = layout as BarricadeLayout;
    return (
      <>
        {Number(i.runFt)} running ft: {l.pieces} barricade{l.pieces === 1 ? "" : "s"} of {Number(i.lengthFt)} ft
        {Number(l.spareFt) > 0 ? `, ${Number(l.spareFt)} ft to spare` : ""}
      </>
    );
  }
  if (calcType === "TRUSS") {
    const i = inputs as TrussInputs;
    const l = layout as TrussLayout;
    return (
      <>
        {Number(i.lengthFt)} × {Number(i.widthFt)} ft, {l.label}: {l.pillars} pillars of {Number(l.pillarHeightFt)} ft, {Number(l.horizontalFt)} ft of runs
        {l.arcs ? `, ${l.arcs} arcs` : ""}
        {i.supportsAlongLength || i.supportsAlongWidth ? "; supports placed by hand" : ""}
      </>
    );
  }
  if (calcType === "PANELLING") {
    const i = inputs as PanellingInputs;
    const l = layout as PanellingLayout;
    return (
      <>
        {Number(i.runFt)} ft run{i.lineFt && Number(i.lineFt) !== Number(i.runFt) ? ` (the line had ${Number(i.lineFt)} ft)` : ""}, {i.pillarHeightFt} ft pillars; {l.label}: {l.totalBeams} beams
        {l.jointsPerRow ? ` overlapping ${Number(l.overlapFt)} ft at each joint` : ""}, {l.pillars} pillars {Number(l.spacingFt)} ft apart,{" "}
        {l.crossSupports} cross-supports, {Number(l.runFt)} ft of fabric
      </>
    );
  }
  if (calcType === "STAGE") {
    const i = inputs as StageInputs;
    const l = layout as StageLayout;
    return (
      <>
        {i.lengthFt} × {i.widthFt} ft, {i.heightFt} ft high, {i.interlocking ? "interlocking" : "non-interlocking"}; {l.label}: {platformSummary(l.platformCounts)},{" "}
        {l.supports} {l.support === "LEGS" ? "legs" : "H-frames"} of {Number(l.supportHeightFt)} ft
      </>
    );
  }
  const i = inputs as MandapInputs;
  const l = layout as MandapLayout;
  const line = i.lineArea != null ? { lengthFt: i.lineLengthFt, widthFt: i.lineWidthFt, area: i.lineArea } : null;
  const asked = !line || (line.lengthFt == null ? i.lengthFt * i.widthFt === line.area : sameLineSize(line, { lengthFt: i.lengthFt, widthFt: i.widthFt, area: line.area }));
  return (
    <>
      {i.lengthFt} × {i.widthFt} ft{line && !asked ? ` (the line had ${lineSizeText(line)})` : ""}, {l.label}, pillars {i.pillarHeightFt} ft, {i.grouted ? "grouted" : "not grouted"}
      {ceilingText(l) ? <span className="block">{ceilingText(l)}</span> : null}
    </>
  );
}
