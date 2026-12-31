"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { calculationKeys, infraKeys, listInfraItems, previewBarricade, previewPanelling, previewPlainMandap, previewStage, previewTruss, recalculateCalculation, saveCalculation } from "@/features/infra/api";
import {
  BEAM_CHOICES,
  GRIDS,
  PANEL_PILLAR_HEIGHTS,
  PILLAR_HEIGHTS,
  SUPPORTS,
  TRUSS_CENTRES,
  TRUSS_PROFILES,
  TRUSS_STYLES,
  ceilingText,
  isFeet,
  lineSizeText,
  parsePositions,
  platformSummary,
  rangeLabel,
  suggestionsIn,
  type SizeSuggestion,
} from "@/features/infra/calcs";
import { usableFabrics } from "@/features/infra/items";
import type {
  BarricadeInputs,
  BarricadePreview,
  CalculationDetail,
  CalculationLine,
  EventSetupInput,
  MandapInputs,
  MandapPreview,
  PanellingInputs,
  PanellingPreview,
  StageInputs,
  StagePreview,
  TrussCentre,
  TrussInputs,
  TrussPreview,
  TrussStyle,
} from "@/features/infra/types";
import { MandapDrawing } from "@/features/infra/components/MandapDrawing";
import { PanellingDrawing } from "@/features/infra/components/PanellingDrawing";
import { RuleBadges } from "@/features/infra/components/RuleBadges";
import { StageDrawing } from "@/features/infra/components/StageDrawing";
import { StockTable } from "@/features/infra/components/StockTable";
import { TrussDrawing } from "@/features/infra/components/TrussDrawing";
import { TrussPiecesPanel } from "@/features/infra/components/TrussPiecesPanel";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Kind = "PLAIN_MANDAP" | "STAGE" | "PANELLING" | "TRUSS" | "BARRICADE";
type Request =
  | { kind: "PLAIN_MANDAP"; setup: EventSetupInput; inputs: MandapInputs }
  | { kind: "STAGE"; setup: EventSetupInput; inputs: StageInputs }
  | { kind: "PANELLING"; setup: EventSetupInput; inputs: PanellingInputs }
  | { kind: "TRUSS"; setup: EventSetupInput; inputs: TrussInputs }
  | { kind: "BARRICADE"; setup: EventSetupInput; inputs: BarricadeInputs };
type Result =
  | { kind: "PLAIN_MANDAP"; setup: EventSetupInput; inputs: MandapInputs; preview: MandapPreview }
  | { kind: "STAGE"; setup: EventSetupInput; inputs: StageInputs; preview: StagePreview }
  | { kind: "PANELLING"; setup: EventSetupInput; inputs: PanellingInputs; preview: PanellingPreview }
  | { kind: "TRUSS"; setup: EventSetupInput; inputs: TrussInputs; preview: TrussPreview }
  | { kind: "BARRICADE"; setup: EventSetupInput; inputs: BarricadeInputs; preview: BarricadePreview };
type Errors = Partial<
  Record<
    | "eventStart"
    | "eventEnd"
    | "warehouseId"
    | "lengthFt"
    | "widthFt"
    | "heightFt"
    | "runFt"
    | "pillars"
    | "fabric"
    | "alongL"
    | "alongW"
    | "centreHeight"
    | "boxLength"
    | "boxWidth"
    | "circles",
    string
  >
>;
type CircleRow = { diameter: string; arcs: string; count: string };

const ft = (n: number) => String(Number(n));
/** A saved setting as the form shows it: "" for none. */
const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const WAREHOUSE_KEY = "tentvaale.infra.warehouse";

/** What a quotation line hands the calculator (ADR-024). */
export interface CalculatorFor {
  calcType: Kind;
  /** The calculator's input from the product's settings, size filled in from the product. */
  inputs: Record<string, unknown>;
  eventStart: string;
  eventEnd: string;
  quotationId?: string;
  orderId?: string;
  /** The line, by what survives editing the quotation; with its size for a mandap charged by area. */
  line: CalculationLine;
  /** The line's running feet, when it is priced per running foot. */
  lineFeet?: number;
  /** How many of the structure the line is for; every material is multiplied by it. */
  units: number;
  /** The line's calculation this one replaces (Recalculate), if any, and where it took its material from. */
  replaces?: number;
  warehouseId?: number;
  useOtherWarehouses?: boolean;
}

/**
 * The infra calculator for one quotation line (ADR-024): filled in from the product's settings and the line's days, then
 * every layout that fits side by side with its stock. Calculating saves and holds nothing. Saving keeps the chosen layout
 * with the rules it used, tied to the line; stock is only held when the saved calculation is confirmed.
 */
export function InfraCalculatorPanel({ context, onSaved }: { context: CalculatorFor; onSaved: (saved: CalculationDetail) => void }) {
  const queryClient = useQueryClient();
  const canSave = useCan("INFRA_CALCULATE");
  const i = context.inputs;

  const kind: Kind = context.calcType;
  const quotationId = context.quotationId ?? "";
  const orderId = context.orderId ?? "";
  const eventStart = context.eventStart;
  const eventEnd = context.eventEnd;
  const [warehouseId, setWarehouseId] = useState(() =>
    context.warehouseId ? String(context.warehouseId) : typeof window === "undefined" ? "" : (window.localStorage.getItem(WAREHOUSE_KEY) ?? ""),
  );
  const [useOthers, setUseOthers] = useState(context.useOtherWarehouses ?? false);
  // Plain mandap
  const [lengthFt, setLengthFt] = useState(str(i.lengthFt));
  const [widthFt, setWidthFt] = useState(str(i.widthFt));
  const [grid, setGrid] = useState<"15x15" | "15x20">(i.grid === "15x15" ? "15x15" : "15x20");
  const [pillarHeight, setPillarHeight] = useState(Number(i.pillarHeightFt) || 12);
  const [grouted, setGrouted] = useState(i.grouted !== false);
  // Stage
  const [stageLength, setStageLength] = useState(str(i.lengthFt));
  const [stageWidth, setStageWidth] = useState(str(i.widthFt));
  const [stageHeight, setStageHeight] = useState(str(i.heightFt));
  const [interlocking, setInterlocking] = useState(i.interlocking !== false);
  const [support, setSupport] = useState<"LEGS" | "H_FRAMES">(i.support === "H_FRAMES" ? "H_FRAMES" : "LEGS");
  // A support as high as the stage is the usual one, not a choice.
  const [supportHeight, setSupportHeight] = useState(Number(i.supportHeightFt) !== Number(i.heightFt) ? str(i.supportHeightFt) : "");
  // Panelling
  const [runFt, setRunFt] = useState(str(i.runFt));
  const [panelPillarHeight, setPanelPillarHeight] = useState(Number(i.pillarHeightFt) || 12);
  const [beamChoice, setBeamChoice] = useState<"15" | "20" | "BOTH">(
    i.beams === "15" || i.beams === "B15" ? "15" : i.beams === "20" || i.beams === "B20" ? "20" : "BOTH",
  );
  const [pillarsBy, setPillarsBy] = useState<"spacing" | "count">(i.pillarCount != null ? "count" : "spacing");
  const [pillarValue, setPillarValue] = useState(str(i.pillarCount ?? i.spacingFt));
  // The cloth of a panelling or of a mandap's ceilings
  const [chosenFabric, setChosenFabric] = useState(str(i.fabricItemId));
  // Truss
  const [trussStyle, setTrussStyle] = useState<TrussStyle>(i.style === "LEHARIYA" ? "LEHARIYA" : "STANDARD");
  const [profile, setProfile] = useState<"9X9" | "12X12">(i.profile === "9X9" ? "9X9" : "12X12");
  const [trussLength, setTrussLength] = useState(str(i.lengthFt));
  const [trussWidth, setTrussWidth] = useState(str(i.widthFt));
  const [trussHeight, setTrussHeight] = useState(str(i.heightFt));
  const [alongL, setAlongL] = useState(Array.isArray(i.supportsAlongLength) ? i.supportsAlongLength.join(", ") : "");
  const [alongW, setAlongW] = useState(Array.isArray(i.supportsAlongWidth) ? i.supportsAlongWidth.join(", ") : "");
  const [centre, setCentre] = useState<TrussCentre>(i.centre === "POLE" || i.centre === "BOX" ? i.centre : "NONE");
  const [centreHeight, setCentreHeight] = useState(str(i.centreHeightFt));
  const [boxLength, setBoxLength] = useState(str(i.boxLengthFt));
  const [boxWidth, setBoxWidth] = useState(str(i.boxWidthFt));
  const [circles, setCircles] = useState<CircleRow[]>(() =>
    (Array.isArray(i.circles) ? (i.circles as Record<string, unknown>[]) : []).map((c) => ({
      diameter: str(c.diameterFt),
      arcs: str(c.arcsPerCircle),
      count: str(c.count ?? 1),
    })),
  );
  // Barricade: the feet are the line's own, only the length of one can be typed.
  const lineFeet = Number(i.runFt) || 0;
  const [barricadeLength, setBarricadeLength] = useState(str(i.lengthFt));
  const setCircle = (i: number, change: Partial<CircleRow>) => setCircles(circles.map((c, j) => (j === i ? { ...c, ...change } : c)));

  const [errors, setErrors] = useState<Errors>({});
  const [refusal, setRefusal] = useState<{ message: string; suggestions: SizeSuggestion[] } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [calculatedFor, setCalculatedFor] = useState<string | null>(null);

  const warehouses = useQuery({ queryKey: masterDataKeys.warehouses, queryFn: ({ signal }) => listWarehouses(signal) });
  const clothKind = kind === "PANELLING" || kind === "PLAIN_MANDAP" ? kind : null;
  const infraItems = useQuery({ queryKey: infraKeys.items, queryFn: ({ signal }) => listInfraItems(signal), enabled: clothKind !== null });
  // The cloths this structure can use. The only one there is needs no choosing.
  const fabrics = clothKind ? usableFabrics(infraItems.data ?? [], clothKind, context.line.productId) : [];
  const fabricId = fabrics.some((f) => String(f.id) === chosenFabric) ? chosenFabric : fabrics.length === 1 ? String(fabrics[0].id) : "";

  function build(chosenHeight: string): Request | null {
    const next: Errors = {};
    if (!eventStart) next.eventStart = "Enter the first day";
    if (!eventEnd) next.eventEnd = "Enter the last day";
    if (eventStart && eventEnd && eventEnd < eventStart) next.eventEnd = "Cannot be before the first day";
    if (!warehouseId) next.warehouseId = "Choose a warehouse";
    const len = kind === "PLAIN_MANDAP" ? lengthFt : kind === "TRUSS" ? trussLength : stageLength;
    const wid = kind === "PLAIN_MANDAP" ? widthFt : kind === "TRUSS" ? trussWidth : stageWidth;
    const supportsL = parsePositions(alongL);
    const supportsW = parsePositions(alongW);
    if (kind === "TRUSS") {
      if (!isFeet(len)) next.lengthFt = "Feet, like 60";
      if (!isFeet(wid)) next.widthFt = "Feet, like 150";
      if (!isFeet(trussHeight)) next.heightFt = "Feet, like 12";
      if (supportsL.error) next.alongL = supportsL.error;
      if (supportsW.error) next.alongW = supportsW.error;
      if (centre !== "NONE" && !isFeet(centreHeight)) next.centreHeight = "Feet, like 20";
      if (centre === "BOX" && !isFeet(boxLength)) next.boxLength = "Feet, like 15";
      if (centre === "BOX" && !isFeet(boxWidth)) next.boxWidth = "Feet, like 15";
      if (circles.some((c) => !isFeet(c.diameter) || !/^\d{1,2}$/.test(c.count.trim()) || Number(c.count) < 1 || (c.arcs.trim() !== "" && !/^\d{1,2}$/.test(c.arcs.trim()))))
        next.circles = "Each circle needs its diameter in feet and how many (1 to 50); arcs a circle is a whole number";
    } else if (kind === "PANELLING") {
      if (!isFeet(runFt)) next.runFt = "Feet, like 90";
      if (pillarsBy === "spacing" ? !isFeet(pillarValue) : !/^\d{1,3}$/.test(pillarValue.trim()) || Number(pillarValue) < 2)
        next.pillars = pillarsBy === "spacing" ? "Feet, like 15" : "A whole number, 2 or more";
      if (fabrics.length && !fabricId) next.fabric = "Choose the fabric";
    } else if (kind === "BARRICADE") {
      if (!isFeet(barricadeLength)) next.lengthFt = "Feet, like 10";
    } else {
      if (!isFeet(len)) next.lengthFt = kind === "PLAIN_MANDAP" ? "Feet, like 60" : "Feet, like 36";
      if (!isFeet(wid)) next.widthFt = kind === "PLAIN_MANDAP" ? "Feet, like 120" : "Feet, like 24";
      if (fabrics.length && !fabricId) next.fabric = "Choose the fabric";
    }
    if (kind === "STAGE" && !isFeet(stageHeight)) next.heightFt = "Feet, like 3";
    setErrors(next);
    if (Object.keys(next).length) return null;
    const setup: EventSetupInput = {
      eventStart,
      eventEnd,
      warehouseId: Number(warehouseId),
      useOtherWarehouses: useOthers,
      quotationId: quotationId || undefined,
      orderId: orderId || undefined,
      units: context.units,
    };
    if (kind === "PLAIN_MANDAP") {
      return {
        kind,
        setup,
        inputs: { lengthFt: Number(len), widthFt: Number(wid), grid, pillarHeightFt: pillarHeight, grouted, ...(fabricId ? { fabricItemId: Number(fabricId) } : {}) },
      };
    }
    if (kind === "TRUSS") {
      return {
        kind,
        setup,
        inputs: {
          style: trussStyle,
          lengthFt: Number(len),
          widthFt: Number(wid),
          heightFt: Number(trussHeight),
          profile,
          supportsAlongLength: supportsL.positions ?? null,
          supportsAlongWidth: supportsW.positions ?? null,
          centre: trussStyle === "LEHARIYA" ? centre : "NONE",
          centreHeightFt: centre !== "NONE" ? Number(centreHeight) : null,
          boxLengthFt: centre === "BOX" ? Number(boxLength) : null,
          boxWidthFt: centre === "BOX" ? Number(boxWidth) : null,
          circles: circles.map((c) => ({ diameterFt: Number(c.diameter), arcsPerCircle: c.arcs.trim() ? Number(c.arcs) : null, count: Number(c.count) })),
        },
      };
    }
    if (kind === "PANELLING") {
      return {
        kind,
        setup,
        inputs: {
          runFt: Number(runFt),
          pillarHeightFt: panelPillarHeight,
          beams: beamChoice,
          ...(pillarsBy === "spacing" ? { spacingFt: Number(pillarValue) } : { pillarCount: Number(pillarValue) }),
          ...(fabricId ? { fabricItemId: Number(fabricId) } : {}),
        },
      };
    }
    if (kind === "BARRICADE") return { kind, setup, inputs: { runFt: lineFeet, lengthFt: Number(barricadeLength) } };
    return {
      kind,
      setup,
      inputs: {
        lengthFt: Number(len),
        widthFt: Number(wid),
        heightFt: Number(stageHeight),
        interlocking,
        support,
        supportHeightFt: chosenHeight ? Number(chosenHeight) : undefined,
      },
    };
  }

  const calculate = useMutation({
    mutationFn: async (request: Request): Promise<Result> =>
      request.kind === "PLAIN_MANDAP"
        ? { ...request, preview: await previewPlainMandap({ ...request.setup, plainMandap: request.inputs, line: context.line }) }
        : request.kind === "STAGE"
          ? { ...request, preview: await previewStage({ ...request.setup, stage: request.inputs }) }
          : request.kind === "PANELLING"
            ? { ...request, preview: await previewPanelling({ ...request.setup, panelling: request.inputs, line: context.line }) }
            : request.kind === "BARRICADE"
              ? { ...request, preview: await previewBarricade({ ...request.setup, barricade: request.inputs, line: context.line }) }
              : { ...request, preview: await previewTruss({ ...request.setup, truss: request.inputs }) },
    onSuccess: (done) => {
      setRefusal(null);
      setResult(done);
    },
    onError: (e) => {
      setResult(null);
      if (e instanceof ApiError) setRefusal({ message: e.message, suggestions: suggestionsIn(e.body) });
      else setRefusal({ message: "Could not calculate.", suggestions: [] });
    },
  });

  const save = useMutation({
    mutationFn: ({ from, layoutKey }: { from: Result; layoutKey: string }) => {
      const body: Parameters<typeof saveCalculation>[0] =
        from.kind === "PLAIN_MANDAP"
          ? { ...from.setup, calcType: "PLAIN_MANDAP", plainMandap: from.inputs, layoutKey }
          : from.kind === "STAGE"
            ? { ...from.setup, calcType: "STAGE", stage: from.inputs, layoutKey }
            : from.kind === "PANELLING"
              ? { ...from.setup, calcType: "PANELLING", panelling: from.inputs, layoutKey }
              : from.kind === "BARRICADE"
                ? { ...from.setup, calcType: "BARRICADE", barricade: from.inputs, layoutKey }
                : { ...from.setup, calcType: "TRUSS", truss: from.inputs, layoutKey };
      return context.replaces ? recalculateCalculation(context.replaces, body) : saveCalculation(body, context.line);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: calculationKeys.list });
      if (typeof window !== "undefined") window.localStorage.setItem(WAREHOUSE_KEY, String(saved.warehouseId));
      toast.success(`Saved: ${saved.title}`);
      onSaved(saved);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not save the calculation."),
  });

  // The layouts shown belong to the inputs they were calculated from; editing the form afterwards asks for a new calculation.
  const fingerprint = (chosenHeight: string) =>
    JSON.stringify({ kind, eventStart, eventEnd, warehouseId, useOthers, quotationId, orderId, lengthFt, widthFt, grid, pillarHeight, grouted, stageLength, stageWidth, stageHeight, interlocking, support, chosenHeight, runFt, panelPillarHeight, beamChoice, pillarsBy, pillarValue, fabricId, trussStyle, profile, trussLength, trussWidth, trussHeight, alongL, alongW, centre, centreHeight, boxLength, boxWidth, circles, lineFeet, barricadeLength });
  const stale = Boolean(result) && calculatedFor !== fingerprint(supportHeight);

  function run(chosenHeight = supportHeight) {
    const request = build(chosenHeight);
    if (!request) return;
    setCalculatedFor(fingerprint(chosenHeight));
    calculate.mutate(request);
  }

  function chooseHeight(height: string) {
    setSupportHeight(height);
    run(height);
  }

  const supportWord = support === "LEGS" ? "leg" : "H-frame";
  const lineSize = context.line.area != null ? { lengthFt: context.line.lengthFt, widthFt: context.line.widthFt, area: context.line.area } : null;

  const fabricField =
    infraItems.data && !fabrics.length ? (
      <p className="text-xs text-[var(--warning)]">
        {kind === "PANELLING"
          ? "No fabric under Infra items yet: the running feet of fabric are counted, but all of it shows as to outsource. Add your cloth there as Fabric."
          : "No ceiling fabric under Infra items yet: its square feet are counted, but all of it shows as to outsource. Add the cloth there as Fabric; one kept in running feet also needs its roll width."}
      </p>
    ) : (
      <Field
        label="Fabric"
        required
        error={errors.fabric}
        hint={kind === "PANELLING" ? "As long as the run, from this cloth's stock." : "For the ceilings, from this cloth's stock."}
      >
        {(props) => (
          <Select {...props} value={fabricId} onChange={(e) => setChosenFabric(e.target.value)} disabled={infraItems.isPending}>
            <option value="">{infraItems.isPending ? "Loading fabrics" : "Choose a fabric"}</option>
            {fabrics.map((f) => (
              <option key={f.id} value={f.id}>
                {[f.productName, f.variantName].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Select>
        )}
      </Field>
    );

  return (
    <div className="space-y-5">
      {context.units > 1 ? (
        <Alert tone="info" title={`The line is for ${context.units}: every material below is for all ${context.units}.`} />
      ) : null}

      <form
        noValidate
        className="grid gap-4 lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <Card className="space-y-4 p-4">
          <h2 className="text-sm font-semibold">Event</h2>
          <p className="text-xs text-muted-foreground">
            The quotation line&apos;s days. Setup and return days are added by the rules. When the line&apos;s days change, recalculate.
          </p>
          <p className="text-sm font-medium">{rangeLabel(eventStart, eventEnd)}</p>
          <Field label="Warehouse" required error={errors.warehouseId} hint="Where the material is planned to come from.">
            {(props) => (
              <Select {...props} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} disabled={warehouses.isPending}>
                <option value="">{warehouses.isPending ? "Loading warehouses" : "Choose a warehouse"}</option>
                {(warehouses.data ?? [])
                  .filter((w) => w.active !== false)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={useOthers} onChange={(e) => setUseOthers(e.target.checked)} />
            <span>
              <span className="font-medium">Use other warehouses too</span>
              <span className="block text-xs text-muted-foreground">
                When the selected warehouse runs short, take what the company&apos;s other warehouses have before sourcing outside.
              </span>
            </span>
          </label>
        </Card>

        {kind === "PLAIN_MANDAP" ? (
          <Card className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Plain mandap</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Length (ft)"
                required
                error={errors.lengthFt}
                hint={
                  !lineSize
                    ? undefined
                    : lineSize.lengthFt != null
                      ? `The quotation line is ${lineSizeText(lineSize)}. You can change it here.`
                      : `The quotation line says ${lineSizeText(lineSize)}, not its sides: enter them here.`
                }
              >
                {(props) => <Input {...props} inputMode="decimal" value={lengthFt} onChange={(e) => setLengthFt(e.target.value)} placeholder="60" />}
              </Field>
              <Field label="Width (ft)" required error={errors.widthFt}>
                {(props) => <Input {...props} inputMode="decimal" value={widthFt} onChange={(e) => setWidthFt(e.target.value)} placeholder="120" />}
              </Field>
              <Field label="Grid" required hint="A 15 × 20 grid is tried both ways round.">
                {(props) => (
                  <Select {...props} value={grid} onChange={(e) => setGrid(e.target.value as "15x15" | "15x20")}>
                    {GRIDS.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Pillar height" required>
                {(props) => (
                  <Select {...props} value={String(pillarHeight)} onChange={(e) => setPillarHeight(Number(e.target.value))}>
                    {(PILLAR_HEIGHTS.some((h) => h === pillarHeight) ? [...PILLAR_HEIGHTS] : [...PILLAR_HEIGHTS, pillarHeight]).map((h) => (
                      <option key={h} value={h}>
                        {h} ft
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={grouted} onChange={(e) => setGrouted(e.target.checked)} />
              <span>
                <span className="font-medium">Pillars grouted</span>
                <span className="block text-xs text-muted-foreground">Grouted pillars need cross-supports on 40% of the edge pillars, loose ones on 70%.</span>
              </span>
            </label>
            {fabricField}
            <p className="text-xs text-muted-foreground">
              One ceiling for each grid; their fabric covers the length × width. Extra fabric for draping is set under Settings › Infra rules. Nuts, bolts, base plates and
              corner joints are not counted.
            </p>
            <div className="flex justify-end">
              <Button type="submit" disabled={calculate.isPending || infraItems.isPending}>
                {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                Calculate
              </Button>
            </div>
          </Card>
        ) : kind === "TRUSS" ? (
          <Card className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Truss mandap</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Style" required>
                {(props) => (
                  <Select
                    {...props}
                    value={trussStyle}
                    onChange={(e) => {
                      const next = e.target.value as TrussStyle;
                      setTrussStyle(next);
                      if (next === "STANDARD") setCentre("NONE");
                    }}
                  >
                    {TRUSS_STYLES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Profile" required hint="9 × 9 and 12 × 12 are never mixed.">
                {(props) => (
                  <Select {...props} value={profile} onChange={(e) => setProfile(e.target.value as "9X9" | "12X12")}>
                    {TRUSS_PROFILES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Length (ft)" required error={errors.lengthFt}>
                {(props) => <Input {...props} inputMode="decimal" value={trussLength} onChange={(e) => setTrussLength(e.target.value)} placeholder="60" />}
              </Field>
              <Field label="Width (ft)" required error={errors.widthFt}>
                {(props) => <Input {...props} inputMode="decimal" value={trussWidth} onChange={(e) => setTrussWidth(e.target.value)} placeholder="150" />}
              </Field>
              <Field label="Pillar height (ft)" required error={errors.heightFt}>
                {(props) => <Input {...props} inputMode="decimal" value={trussHeight} onChange={(e) => setTrussHeight(e.target.value)} placeholder="12" />}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Supports along the length" error={errors.alongL} hint="Optional. Feet from one end, like 0, 25, 60; left empty they stand evenly.">
                {(props) => <Input {...props} value={alongL} onChange={(e) => setAlongL(e.target.value)} placeholder="Even" />}
              </Field>
              <Field label="Supports along the width" error={errors.alongW} hint="Optional, the same way.">
                {(props) => <Input {...props} value={alongW} onChange={(e) => setAlongW(e.target.value)} placeholder="Even" />}
              </Field>
            </div>
            {trussStyle === "LEHARIYA" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Centre">
                  {(props) => (
                    <Select {...props} value={centre} onChange={(e) => setCentre(e.target.value as TrussCentre)}>
                      {TRUSS_CENTRES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {centre !== "NONE" ? (
                  <Field label="Centre height (ft)" required error={errors.centreHeight}>
                    {(props) => <Input {...props} inputMode="decimal" value={centreHeight} onChange={(e) => setCentreHeight(e.target.value)} placeholder="20" />}
                  </Field>
                ) : null}
                {centre === "BOX" ? (
                  <>
                    <Field label="Box length (ft)" required error={errors.boxLength}>
                      {(props) => <Input {...props} inputMode="decimal" value={boxLength} onChange={(e) => setBoxLength(e.target.value)} placeholder="15" />}
                    </Field>
                    <Field label="Box width (ft)" required error={errors.boxWidth}>
                      {(props) => <Input {...props} inputMode="decimal" value={boxWidth} onChange={(e) => setBoxWidth(e.target.value)} placeholder="15" />}
                    </Field>
                  </>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Circular truss</h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={circles.length >= 10}
                  onClick={() => setCircles([...circles, { diameter: "", arcs: "", count: "1" }])}
                >
                  Add a circle
                </Button>
              </div>
              {circles.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                  <Field label="Diameter (ft)">
                    {(props) => <Input {...props} inputMode="decimal" value={c.diameter} onChange={(e) => setCircle(i, { diameter: e.target.value })} placeholder="8" />}
                  </Field>
                  <Field label="Arcs a circle">
                    {(props) => <Input {...props} inputMode="numeric" value={c.arcs} onChange={(e) => setCircle(i, { arcs: e.target.value })} placeholder="4" />}
                  </Field>
                  <Field label="Circles">
                    {(props) => <Input {...props} inputMode="numeric" value={c.count} onChange={(e) => setCircle(i, { count: e.target.value })} />}
                  </Field>
                  <Button type="button" variant="ghost" size="sm" aria-label={`Remove circle ${i + 1}`} onClick={() => setCircles(circles.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                </div>
              ))}
              {errors.circles ? <p className="text-xs text-destructive">{errors.circles}</p> : null}
              <p className="text-xs text-muted-foreground">Counted in arcs, apart from the straight truss. 8 ft and 15 ft circles take 4 arcs unless you say otherwise.</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Each pillar and run is built to its exact length from the pieces free for these days: the selected warehouse first, then the others, then outside, with as few
              joints as that allows. Base plates, couplers and bolts are not counted.
            </p>
            <div className="flex justify-end">
              <Button type="submit" disabled={calculate.isPending}>
                {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                Calculate
              </Button>
            </div>
          </Card>
        ) : kind === "PANELLING" ? (
          <Card className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Panelling</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                label="Running length (ft)"
                required
                error={errors.runFt}
                hint={context.lineFeet ? `The quotation line has ${context.lineFeet} ft. You can change it here.` : undefined}
              >
                {(props) => <Input {...props} inputMode="decimal" value={runFt} onChange={(e) => setRunFt(e.target.value)} placeholder="90" />}
              </Field>
              <Field label="Pillar height" required>
                {(props) => (
                  <Select {...props} value={String(panelPillarHeight)} onChange={(e) => setPanelPillarHeight(Number(e.target.value))}>
                    {(PANEL_PILLAR_HEIGHTS.some((h) => h === panelPillarHeight) ? [...PANEL_PILLAR_HEIGHTS] : [...PANEL_PILLAR_HEIGHTS, panelPillarHeight]).map((h) => (
                      <option key={h} value={h}>
                        {h} ft
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Beams" required>
                {(props) => (
                  <Select {...props} value={beamChoice} onChange={(e) => setBeamChoice(e.target.value as "15" | "20" | "BOTH")}>
                    {BEAM_CHOICES.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pillars by" required>
                {(props) => (
                  <Select {...props} value={pillarsBy} onChange={(e) => setPillarsBy(e.target.value as "spacing" | "count")}>
                    <option value="spacing">Spacing</option>
                    <option value="count">Number of pillars</option>
                  </Select>
                )}
              </Field>
              <Field label={pillarsBy === "spacing" ? "Pillar spacing (ft)" : "Number of pillars"} required error={errors.pillars}>
                {(props) => (
                  <Input {...props} inputMode={pillarsBy === "spacing" ? "decimal" : "numeric"} value={pillarValue} onChange={(e) => setPillarValue(e.target.value)} placeholder={pillarsBy === "spacing" ? "15" : "7"} />
                )}
              </Field>
            </div>
            {fabricField}
            <p className="text-xs text-muted-foreground">
              Cross-supports are half the pillars, of the same height and from the same stock. How far beams overlap at a joint is set under Settings › Infra rules.
            </p>
            <div className="flex justify-end">
              <Button type="submit" disabled={calculate.isPending || infraItems.isPending}>
                {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                Calculate
              </Button>
            </div>
          </Card>
        ) : kind === "BARRICADE" ? (
          <Card className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Barricade</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Running feet" hint="From the quotation line.">
                {(props) => <Input {...props} value={`${lineFeet} ft`} readOnly className="cursor-not-allowed bg-muted" />}
              </Field>
              <Field label="Length of one barricade (ft)" required error={errors.lengthFt} hint="From the product.">
                {(props) => <Input {...props} inputMode="decimal" value={barricadeLength} onChange={(e) => setBarricadeLength(e.target.value)} placeholder="10" />}
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">The running feet divided by the length of one, always rounded up to a whole barricade.</p>
            <div className="flex justify-end">
              <Button type="submit" disabled={calculate.isPending}>
                {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                Calculate
              </Button>
            </div>
          </Card>
        ) : (
          <Card className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Stage platform</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Length (ft)" required error={errors.lengthFt}>
                {(props) => <Input {...props} inputMode="decimal" value={stageLength} onChange={(e) => setStageLength(e.target.value)} placeholder="36" />}
              </Field>
              <Field label="Width (ft)" required error={errors.widthFt}>
                {(props) => <Input {...props} inputMode="decimal" value={stageWidth} onChange={(e) => setStageWidth(e.target.value)} placeholder="24" />}
              </Field>
              <Field label="Stage height (ft)" required error={errors.heightFt}>
                {(props) => (
                  <Input
                    {...props}
                    inputMode="decimal"
                    value={stageHeight}
                    onChange={(e) => {
                      setStageHeight(e.target.value);
                      setSupportHeight("");
                    }}
                    placeholder="3"
                  />
                )}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Stands on" required hint="3×6 platforms stand on legs only.">
                {(props) => (
                  <Select
                    {...props}
                    value={support}
                    onChange={(e) => {
                      setSupport(e.target.value as "LEGS" | "H_FRAMES");
                      setSupportHeight("");
                    }}
                  >
                    {SUPPORTS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <label className="flex items-start gap-2 self-end pb-2 text-sm">
                <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={interlocking} onChange={(e) => setInterlocking(e.target.checked)} />
                <span>
                  <span className="font-medium">Interlocking platforms</span>
                  <span className="block text-xs text-muted-foreground">Neighbours share their supports. Untick for platforms that stand on their own.</span>
                </span>
              </label>
            </div>
            {supportHeight ? (
              <p className="text-sm">
                Using {supportWord}s of {supportHeight} ft (the stage is {stageHeight} ft).{" "}
                <button type="button" className="text-primary hover:underline" onClick={() => chooseHeight("")}>
                  Use the stage height
                </button>
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              4×8 and 4×4 can share a stage; 3×6 never mixes with them. Supports are as high as the stage, platform thickness ignored.
            </p>
            <div className="flex justify-end">
              <Button type="submit" disabled={calculate.isPending}>
                {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                Calculate
              </Button>
            </div>
          </Card>
        )}
      </form>

      {refusal ? (
        <Alert tone="error" title={refusal.message}>
          {refusal.suggestions.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm">Try:</span>
              {refusal.suggestions.map((s) => (
                <Button
                  key={s.label}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (kind === "PLAIN_MANDAP") {
                      setLengthFt(String(s.lengthFt));
                      setWidthFt(String(s.widthFt));
                    } else {
                      setStageLength(String(s.lengthFt));
                      setStageWidth(String(s.widthFt));
                    }
                    setRefusal(null);
                  }}
                >
                  {s.label}
                </Button>
              ))}
            </div>
          ) : null}
        </Alert>
      ) : null}

      {result ? (
        <section aria-label="Layouts" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">
              {result.kind === "BARRICADE"
                ? "Barricades needed"
                : result.preview.layouts.length === 1
                  ? "1 layout fits"
                  : `${result.preview.layouts.length} layouts fit`}
            </h2>
            {result.preview.linkLabel ? <Badge variant="outline">For {result.preview.linkLabel}</Badge> : null}
          </div>
          {stale ? <Alert tone="warning" title="The form has changed since these were calculated. Calculate again before saving." /> : null}
          {result.kind === "STAGE" && result.preview.heightChoice ? (
            <Alert
              tone="warning"
              title={`No ${supportWord} of ${ft(result.preview.heightChoice.wanted)} ft is in the infra items. Choose a height you have, or keep ${ft(result.preview.heightChoice.wanted)} ft and source them outside.`}
            >
              <div className="mt-2 flex flex-wrap gap-2">
                {[result.preview.heightChoice.lower, result.preview.heightChoice.higher]
                  .filter((h): h is number => h != null)
                  .map((h) => (
                    <Button key={h} size="sm" variant="outline" onClick={() => chooseHeight(ft(h))}>
                      Use {ft(h)} ft {supportWord}s
                    </Button>
                  ))}
                {result.preview.heightChoice.lower == null && result.preview.heightChoice.higher == null ? (
                  <span className="text-sm text-muted-foreground">No {supportWord}s are in the infra items yet.</span>
                ) : null}
              </div>
            </Alert>
          ) : null}
          <div className={cn("grid gap-4", result.preview.layouts.length > 1 && "xl:grid-cols-2")}>
            {result.kind === "TRUSS"
              ? result.preview.layouts.map(({ layout, stock, unconfirmedRules }) => (
                  <Card key={layout.key} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{layout.label}</h3>
                        <p className="text-sm text-muted-foreground">
                          {layout.pillars} pillars of {ft(layout.pillarHeightFt)} ft · {ft(layout.horizontalFt)} ft of runs · {ft(layout.verticalFt)} ft upright
                          {layout.arcs ? ` · ${layout.arcs} arcs` : ""}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Ideal pieces: {Object.entries(layout.idealPieces).map(([size, n]) => `${n} of ${size}`).join(" · ")}
                        </p>
                      </div>
                      {canSave ? <SaveButton pending={save.isPending && save.variables?.layoutKey === layout.key} disabled={stale || save.isPending} onClick={() => save.mutate({ from: result, layoutKey: layout.key })} /> : null}
                    </div>
                    <Alert tone="warning" title={layout.safetyNote} />
                    <RuleBadges codes={unconfirmedRules} />
                    <TrussDrawing layout={layout} boxLengthFt={result.inputs.boxLengthFt} boxWidthFt={result.inputs.boxWidthFt} />
                    {stock.pieces ? <TrussPiecesPanel pieces={stock.pieces} /> : null}
                    <StockTable stock={stock} />
                  </Card>
                ))
              : result.kind === "PANELLING"
              ? result.preview.layouts.map(({ layout, stock, unconfirmedRules }) => (
                  <Card key={layout.key} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-2 font-semibold">
                          {layout.label}
                          {layout.best ? <Badge variant="success">Fewest beams</Badge> : null}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {layout.totalBeams} beams{layout.rows > 1 ? ` (${layout.beamsPerRow} a row, ${layout.rows} rows)` : ""} · {ft(layout.nominalFt)} ft less{" "}
                          {ft(layout.overlapPerRowFt)} ft of overlap ({layout.jointsPerRow} joint{layout.jointsPerRow === 1 ? "" : "s"} of {ft(layout.overlapFt)} ft) covers{" "}
                          {ft(layout.coveredFt)} ft{Number(layout.spareFt) > 0 ? `, ${ft(layout.spareFt)} ft to spare` : ""}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {layout.pillars} pillars, {ft(layout.spacingFt)} ft apart · {layout.crossSupports} cross-supports · {ft(layout.runFt)} ft of fabric
                        </p>
                      </div>
                      {canSave ? <SaveButton pending={save.isPending && save.variables?.layoutKey === layout.key} disabled={stale || save.isPending} onClick={() => save.mutate({ from: result, layoutKey: layout.key })} /> : null}
                    </div>
                    <RuleBadges codes={unconfirmedRules} />
                    <PanellingDrawing layout={layout} />
                    <StockTable stock={stock} />
                  </Card>
                ))
              : result.kind === "BARRICADE"
              ? result.preview.layouts.map(({ layout, stock }) => (
                  <Card key={layout.key} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">
                          {layout.pieces} barricade{layout.pieces === 1 ? "" : "s"} of {ft(layout.lengthFt)} ft
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {ft(layout.runFt)} ft ÷ {ft(layout.lengthFt)} ft · covers {ft(layout.coveredFt)} ft
                          {Number(layout.spareFt) > 0 ? `, ${ft(layout.spareFt)} ft to spare` : ""}
                        </p>
                      </div>
                      {canSave ? <SaveButton pending={save.isPending && save.variables?.layoutKey === layout.key} disabled={stale || save.isPending} onClick={() => save.mutate({ from: result, layoutKey: layout.key })} /> : null}
                    </div>
                    <StockTable stock={stock} />
                  </Card>
                ))
              : result.kind === "PLAIN_MANDAP"
              ? result.preview.layouts.map(({ layout, stock, unconfirmedRules }) => (
                  <Card key={layout.key} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{layout.label}</h3>
                        <p className="text-sm text-muted-foreground">
                          {layout.pillars} pillars ({layout.peripheryPillars} at the edge) · {layout.grids} grids ·{" "}
                          {Object.entries(layout.beamTotals)
                            .map(([len, n]) =>
                              Number(len) === 15 && layout.crossSupports > 0
                                ? `${n} beams of 15 ft (${layout.crossSupports} of them cross-supports)`
                                : `${n} beams of ${len} ft`,
                            )
                            .join(" · ")}
                        </p>
                        {ceilingText(layout) ? <p className="text-sm text-muted-foreground">{ceilingText(layout)}</p> : null}
                      </div>
                      {canSave ? <SaveButton pending={save.isPending && save.variables?.layoutKey === layout.key} disabled={stale || save.isPending} onClick={() => save.mutate({ from: result, layoutKey: layout.key })} /> : null}
                    </div>
                    <RuleBadges codes={unconfirmedRules} />
                    <MandapDrawing layout={layout} lengthFt={result.inputs.lengthFt} widthFt={result.inputs.widthFt} />
                    <StockTable stock={stock} />
                  </Card>
                ))
              : result.preview.layouts.map(({ layout, stock, unconfirmedRules }) => (
                  <Card key={layout.key} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{layout.label}</h3>
                        <p className="text-sm text-muted-foreground">
                          {layout.platforms} platforms: {platformSummary(layout.platformCounts)} · {layout.supports}{" "}
                          {layout.support === "LEGS" ? "legs" : "H-frames"} of {ft(layout.supportHeightFt)} ft
                        </p>
                      </div>
                      {canSave ? <SaveButton pending={save.isPending && save.variables?.layoutKey === layout.key} disabled={stale || save.isPending} onClick={() => save.mutate({ from: result, layoutKey: layout.key })} /> : null}
                    </div>
                    <RuleBadges codes={unconfirmedRules} />
                    <StageDrawing layout={layout} lengthFt={result.inputs.lengthFt} widthFt={result.inputs.widthFt} />
                    <StockTable stock={stock} />
                  </Card>
                ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SaveButton({ pending, disabled, onClick }: { pending: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <Button size="sm" disabled={disabled} onClick={onClick}>
      {pending ? <Loader2 className="animate-spin" /> : <Save />}
      Save this layout
    </Button>
  );
}
