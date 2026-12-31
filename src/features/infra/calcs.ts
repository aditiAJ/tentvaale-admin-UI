// Pure helpers for the infra calculators: no imports, so Node's test runner can read this file directly.

export const CALCULATORS = [
  { key: "PLAIN_MANDAP", label: "Plain mandap", ready: true },
  { key: "STAGE", label: "Stage platform", ready: true },
  { key: "PANELLING", label: "Panelling", ready: true },
  { key: "TRUSS", label: "Truss mandap", ready: true },
  { key: "BARRICADE", label: "Barricade", ready: true },
] as const;

export const GRIDS = [
  { value: "15x15", label: "15 × 15 ft" },
  { value: "15x20", label: "15 × 20 ft" },
] as const;

export const PILLAR_HEIGHTS = [10, 12, 15] as const;

export const STATUS_LABELS: Record<string, string> = {
  SAVED: "Saved",
  ALLOCATED: "Allocated",
  RELEASED: "Released",
};

export const SOURCE_LABELS: Record<string, string> = {
  SELECTED_WH: "Selected warehouse",
  OTHER_WH: "Other warehouses",
  EXTERNAL: "To source outside",
};

/** A size the server suggested when the dimensions did not fit. */
export interface SizeSuggestion {
  lengthFt: number;
  widthFt: number;
  label: string;
}

/** The suggestions in a 422 answer's body, or none. */
export function suggestionsIn(body: Record<string, unknown> | undefined): SizeSuggestion[] {
  const list = body?.suggestions;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (s): s is SizeSuggestion =>
      typeof s === "object" && s !== null && typeof s.label === "string" && typeof s.lengthFt === "number" && typeof s.widthFt === "number",
  );
}

/** "12 Mar 2027" for an ISO day, read as a calendar day (no time zone shift). */
export function dayLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

/** "12 Mar 2027" or "12 Mar 2027 to 14 Mar 2027". */
export function rangeLabel(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "";
  return !end || end === start ? dayLabel(start) : `${dayLabel(start)} to ${dayLabel(end)}`;
}

/** Feet as typed: up to four digits and two decimals. */
export const isFeet = (raw: string) => /^\d{1,4}(\.\d{1,2})?$/.test(raw.trim()) && Number(raw) > 0;

/**
 * Where to draw a plain mandap's pillars and beams in a box of the given size, keeping its proportions: the length runs
 * across, the width down. Returns the pillar points and the beam lines; periphery pillars are marked.
 */
export function mandapGeometry(
  baysAlongLength: number,
  baysAlongWidth: number,
  spanAlongLength: number,
  spanAlongWidth: number,
  box: { width: number; height: number; pad: number },
) {
  const across = baysAlongLength;
  const down = baysAlongWidth;
  const usableW = box.width - 2 * box.pad;
  const usableH = box.height - 2 * box.pad;
  // Drawn to scale: one foot is the same on both sides, so 20 ft bays look longer than 15 ft ones.
  const scale = Math.min(usableW / Math.max(across * spanAlongLength, 1), usableH / Math.max(down * spanAlongWidth, 1));
  const stepX = spanAlongLength * scale;
  const stepY = spanAlongWidth * scale;
  const gridW = stepX * across;
  const gridH = stepY * down;
  const x0 = (box.width - gridW) / 2;
  const y0 = (box.height - gridH) / 2;
  const pillars: { x: number; y: number; edge: boolean }[] = [];
  for (let i = 0; i <= across; i++) {
    for (let j = 0; j <= down; j++) {
      pillars.push({ x: x0 + i * stepX, y: y0 + j * stepY, edge: i === 0 || j === 0 || i === across || j === down });
    }
  }
  const beams: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let j = 0; j <= down; j++) beams.push({ x1: x0, y1: y0 + j * stepY, x2: x0 + gridW, y2: y0 + j * stepY });
  for (let i = 0; i <= across; i++) beams.push({ x1: x0 + i * stepX, y1: y0, x2: x0 + i * stepX, y2: y0 + gridH });
  return { pillars, beams, frame: { x: x0, y: y0, width: gridW, height: gridH } };
}

/** Totals of a stock result's pieces: fabric is a length or an area, not pieces, and ceilings are counted but not checked. */
export function stockTotals(
  lines: { itemType?: string; required: number; fromSelectedWarehouse: number; fromOtherWarehouses: number; toOutsource: number }[],
) {
  return lines.filter((l) => l.itemType !== "FABRIC" && l.itemType !== "CEILING").reduce(
    (t, l) => ({
      required: t.required + l.required,
      selected: t.selected + l.fromSelectedWarehouse,
      others: t.others + l.fromOtherWarehouses,
      outside: t.outside + l.toOutsource,
    }),
    { required: 0, selected: 0, others: 0, outside: 0 },
  );
}

export const SUPPORTS = [
  { value: "LEGS", label: "Legs" },
  { value: "H_FRAMES", label: "H-frames" },
] as const;

/** "4x8" as people write it: 4 × 8. */
export const sizeText = (size: string) => size.replace("x", " × ");

/**
 * Where to draw a stage's platforms in a box, to scale (length across, width down), and where its shared supports
 * stand: every step along each side, corners included. No support points when each platform has its own.
 */
export function stageGeometry(
  tiles: { x: number; y: number; alongLength: number; alongWidth: number; size: string }[],
  lengthFt: number,
  widthFt: number,
  step: { alongLength: number; alongWidth: number },
  box: { width: number; height: number; pad: number },
) {
  const scale = Math.min((box.width - 2 * box.pad) / Math.max(lengthFt, 1), (box.height - 2 * box.pad) / Math.max(widthFt, 1));
  const x0 = (box.width - lengthFt * scale) / 2;
  const y0 = (box.height - widthFt * scale) / 2;
  const rects = tiles.map((t) => ({
    x: x0 + t.x * scale,
    y: y0 + t.y * scale,
    width: t.alongLength * scale,
    height: t.alongWidth * scale,
    size: t.size,
  }));
  const supports: { x: number; y: number }[] = [];
  if (step.alongLength > 0 && step.alongWidth > 0) {
    for (let i = 0; i <= lengthFt; i += step.alongLength) {
      for (let j = 0; j <= widthFt; j += step.alongWidth) supports.push({ x: x0 + i * scale, y: y0 + j * scale });
    }
  }
  return { rects, supports, frame: { x: x0, y: y0, width: lengthFt * scale, height: widthFt * scale } };
}

/** "27 of 4 × 8 · 3 of 4 × 4" */
export const platformSummary = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([size, n]) => `${n} of ${sizeText(size)}`)
    .join(" · ");

export const PANEL_PILLAR_HEIGHTS = [8, 10, 12] as const;

export const BEAM_CHOICES = [
  { value: "BOTH", label: "15 and 20 ft" },
  { value: "20", label: "20 ft only" },
  { value: "15", label: "15 ft only" },
] as const;

/**
 * A panelling run drawn from the side, to scale: the beams end to end with their overlaps (every other beam a little
 * lower, so a joint shows), and the pillars spread evenly along the run, ends included when there are two or more.
 */
export function panellingGeometry(
  runFt: number,
  beams: number[],
  overlapFt: number,
  pillars: number,
  box: { width: number; height: number; pad: number },
) {
  const nominal = beams.reduce((sum, b) => sum + b, 0) - overlapFt * Math.max(beams.length - 1, 0);
  const span = Math.max(runFt, nominal, 1);
  const scale = (box.width - 2 * box.pad) / span;
  const x0 = box.pad;
  const mid = box.height / 2;
  let at = 0;
  const bars = beams.map((length, i) => {
    const bar = { x: x0 + at * scale, y: mid - 14 + (i % 2) * 8, width: length * scale, height: 6, length };
    at += length - overlapFt;
    return bar;
  });
  const posts = Array.from({ length: pillars }, (_, i) => ({
    x: x0 + (pillars === 1 ? runFt / 2 : (i * runFt) / (pillars - 1)) * scale,
    top: mid - 30,
    bottom: mid + 26,
  }));
  return { bars, posts, run: { x: x0, width: runFt * scale, y: mid + 26 } };
}

export const TRUSS_STYLES = [
  { value: "STANDARD", label: "Standard: a pillar at every support point" },
  { value: "LEHARIYA", label: "Lehariya: pillars round the edge only" },
] as const;

export const TRUSS_PROFILES = [
  { value: "12X12", label: "12 × 12 in" },
  { value: "9X9", label: "9 × 9 in" },
] as const;

export const TRUSS_CENTRES = [
  { value: "NONE", label: "Nothing in the centre" },
  { value: "POLE", label: "A centre pole" },
  { value: "BOX", label: "A centre box" },
] as const;

export const PIECE_SOURCE_LABELS: Record<string, string> = {
  SELECTED: "Selected warehouse",
  OTHER: "Other warehouses",
  OUTSIDE: "Outside",
  CUSTOM: "Custom piece, outside",
};

/**
 * Support positions as typed, "0, 25, 60" (feet from one end). Empty means they stand evenly. The server checks the
 * order, the ends and the longest span; here only that every entry is a number of feet.
 */
export function parsePositions(raw: string): { positions?: number[]; error?: string } {
  const parts = raw.split(/[,\s]+/).filter(Boolean);
  if (!parts.length) return {};
  if (parts.some((p) => !(p === "0" || isFeet(p)))) return { error: "Feet from one end, like 0, 25, 60" };
  if (parts.length < 2) return { error: "At least both ends, like 0, 60" };
  return { positions: parts.map(Number) };
}

/**
 * A truss mandap from above, to scale (length across, width down): pillars where the supports stand (every point, or
 * the edge only for Lehariya), runs along the support lines (the edge only for Lehariya), and a centre pole or box.
 */
export function trussGeometry(
  alongLength: number[],
  alongWidth: number[],
  lehariya: boolean,
  centre: { kind: "NONE" | "POLE" | "BOX"; lengthFt?: number | null; widthFt?: number | null },
  box: { width: number; height: number; pad: number },
) {
  const L = Math.max(alongLength[alongLength.length - 1] ?? 0, 1);
  const W = Math.max(alongWidth[alongWidth.length - 1] ?? 0, 1);
  const scale = Math.min((box.width - 2 * box.pad) / L, (box.height - 2 * box.pad) / W);
  const x0 = (box.width - L * scale) / 2;
  const y0 = (box.height - W * scale) / 2;
  const X = (ft: number) => x0 + ft * scale;
  const Y = (ft: number) => y0 + ft * scale;
  const pillars: { x: number; y: number }[] = [];
  alongLength.forEach((a, i) =>
    alongWidth.forEach((b, j) => {
      const edge = i === 0 || j === 0 || i === alongLength.length - 1 || j === alongWidth.length - 1;
      if (!lehariya || edge) pillars.push({ x: X(a), y: Y(b) });
    }),
  );
  const rows = lehariya ? [0, W] : alongWidth;
  const cols = lehariya ? [0, L] : alongLength;
  const runs = [
    ...rows.map((b) => ({ x1: X(0), y1: Y(b), x2: X(L), y2: Y(b) })),
    ...cols.map((a) => ({ x1: X(a), y1: Y(0), x2: X(a), y2: Y(W) })),
  ];
  const middle = { x: X(L / 2), y: Y(W / 2) };
  const boxL = Number(centre.lengthFt ?? 0) * scale;
  const boxW = Number(centre.widthFt ?? 0) * scale;
  return {
    pillars,
    runs,
    pole: centre.kind === "POLE" ? middle : null,
    centreBox: centre.kind === "BOX" ? { x: middle.x - boxL / 2, y: middle.y - boxW / 2, width: boxL, height: boxW } : null,
    frame: { x: x0, y: y0, width: L * scale, height: W * scale },
  };
}

// ---- products' calculator settings (ADR-024) ----------------------------------------------------------------------

export type CalcKey = (typeof CALCULATORS)[number]["key"];

/**
 * For each calculator, the input fields taken from the product's length, width and height (null: not used), with the
 * label a variant's own size is asked for under. Mirrors InfraPresetService.SIZE.
 */
export const PRESET_SIZE: Record<CalcKey, ({ key: string; label: string; whole?: boolean } | null)[]> = {
  PLAIN_MANDAP: [{ key: "lengthFt", label: "Length (ft)" }, { key: "widthFt", label: "Width (ft)" }, { key: "pillarHeightFt", label: "Pillar height (ft)", whole: true }],
  STAGE: [{ key: "lengthFt", label: "Length (ft)" }, { key: "widthFt", label: "Width (ft)" }, { key: "heightFt", label: "Stage height (ft)" }],
  PANELLING: [{ key: "runFt", label: "Running length (ft)" }, null, { key: "pillarHeightFt", label: "Pillar height (ft)", whole: true }],
  TRUSS: [{ key: "lengthFt", label: "Length (ft)" }, { key: "widthFt", label: "Width (ft)" }, { key: "heightFt", label: "Pillar height (ft)" }],
  // The running feet are the quotation line's own.
  BARRICADE: [{ key: "lengthFt", label: "Length of one (ft)" }, null, null],
};

/**
 * The size fields the quotation line gives, by how the product is charged: the product's own are then neither used nor
 * missing. Mirrors InfraPresetService.fill.
 */
export function givenByLine(calcType: string, rateType: string | null | undefined): string[] {
  if (calcType === "PANELLING" && rateType === "RFt") return ["runFt"];
  if (calcType === "PLAIN_MANDAP" && rateType === "SqFt") return ["lengthFt", "widthFt"];
  return [];
}

/** What the settings form holds; only the calculator's own fields are sent. */
export interface PresetDraft {
  calcType: CalcKey;
  grid: string;
  grouted: boolean;
  support: string;
  interlocking: boolean;
  supportHeightFt: string;
  beams: string;
  pillarsBy: "spacing" | "count";
  spacingFt: string;
  pillarCount: string;
  style: string;
  profile: string;
  centre: string;
  centreHeightFt: string;
  boxLengthFt: string;
  boxWidthFt: string;
  /** A variant's own size, by input field; empty means the product's. */
  size: Record<string, string>;
}

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));

/** A draft from saved settings, or the usual choices for a new one. */
export function presetDraft(calcType: CalcKey, saved?: Record<string, unknown>): PresetDraft {
  // A new panelling calculator starts with a pillar every 15 ft; one saved without a spacing asks on the quotation.
  const settings: Record<string, unknown> = saved ?? { spacingFt: 15 };
  const size: Record<string, string> = {};
  for (const field of PRESET_SIZE[calcType]) if (field) size[field.key] = text(settings[field.key]);
  return {
    calcType,
    grid: text(settings.grid) || "15x15",
    grouted: settings.grouted === undefined ? true : Boolean(settings.grouted),
    support: text(settings.support) || "LEGS",
    interlocking: settings.interlocking === undefined ? true : Boolean(settings.interlocking),
    supportHeightFt: text(settings.supportHeightFt),
    beams: text(settings.beams) || "BOTH",
    pillarsBy: settings.pillarCount !== undefined && settings.pillarCount !== null ? "count" : "spacing",
    spacingFt: text(settings.spacingFt),
    pillarCount: text(settings.pillarCount),
    style: text(settings.style) || "STANDARD",
    profile: text(settings.profile) || "12X12",
    centre: text(settings.centre) || "NONE",
    centreHeightFt: text(settings.centreHeightFt),
    boxLengthFt: text(settings.boxLengthFt),
    boxWidthFt: text(settings.boxWidthFt),
    size,
  };
}

/** The settings to send, or what is wrong, by field. A size is sent only for a variant. */
export function presetSettings(
  draft: PresetDraft,
  forVariant: boolean,
): { settings: Record<string, unknown> } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const settings: Record<string, unknown> = {};
  const feet = (key: string, raw: string, whole = false) => {
    const value = raw.trim();
    if (!value) return;
    if (!isFeet(value) || (whole && !Number.isInteger(Number(value)))) errors[key] = whole ? "Whole feet, more than 0" : "Feet, more than 0";
    else settings[key] = Number(value);
  };
  switch (draft.calcType) {
    case "PLAIN_MANDAP":
      settings.grid = draft.grid;
      settings.grouted = draft.grouted;
      break;
    case "STAGE":
      settings.support = draft.support;
      settings.interlocking = draft.interlocking;
      feet("supportHeightFt", draft.supportHeightFt);
      break;
    case "PANELLING":
      settings.beams = draft.beams;
      if (draft.pillarsBy === "count") {
        const count = draft.pillarCount.trim();
        if (count && !(/^\d{1,3}$/.test(count) && Number(count) >= 2)) errors.pillarCount = "At least 2";
        else if (count) settings.pillarCount = Number(count);
      } else feet("spacingFt", draft.spacingFt);
      break;
    case "TRUSS":
      settings.style = draft.style;
      settings.profile = draft.profile;
      if (draft.style === "LEHARIYA" && draft.centre !== "NONE") {
        settings.centre = draft.centre;
        feet("centreHeightFt", draft.centreHeightFt);
        if (draft.centre === "BOX") {
          feet("boxLengthFt", draft.boxLengthFt);
          feet("boxWidthFt", draft.boxWidthFt);
        }
      }
      break;
  }
  if (forVariant) for (const field of PRESET_SIZE[draft.calcType]) if (field) feet(field.key, draft.size[field.key] ?? "", field.whole);
  return Object.keys(errors).length ? { errors } : { settings };
}

const num = (value: unknown) => (typeof value === "number" || (typeof value === "string" && value !== "") ? String(value) : null);

/** One line for a product's calculator as it will be used: "60 × 120 ft, 15 × 20 ft grid, 12 ft pillars". */
export function presetSummary(calcType: CalcKey, inputs: Record<string, unknown>, missing: string[] = []): string {
  const side = (key: string) => num(inputs[key]) ?? "?";
  const parts: string[] = [];
  switch (calcType) {
    case "PLAIN_MANDAP":
      parts.push(
        ["lengthFt", "widthFt"].some((key) => num(inputs[key]) || missing.includes(key))
          ? `${side("lengthFt")} × ${side("widthFt")} ft`
          : "size from the quotation line",
      );
      parts.push(`${String(inputs.grid ?? "?").replace("x", " × ")} ft grid`, `${side("pillarHeightFt")} ft pillars`);
      if (inputs.grouted === false) parts.push("not grouted");
      break;
    case "STAGE":
      parts.push(`${side("lengthFt")} × ${side("widthFt")} ft`, `${side("heightFt")} ft high`);
      parts.push(inputs.interlocking ? "interlocking" : "platforms on their own supports");
      parts.push(inputs.support === "H_FRAMES" ? "on H-frames" : "on legs");
      break;
    case "PANELLING":
      parts.push(num(inputs.runFt) || missing.includes("runFt") ? `${side("runFt")} ft run` : "running feet from the quotation line");
      parts.push(`${side("pillarHeightFt")} ft pillars`);
      parts.push(BEAM_CHOICES.find((b) => b.value === inputs.beams)?.label.replace(" only", "") + " beams");
      if (num(inputs.spacingFt)) parts.push(`pillars every ${num(inputs.spacingFt)} ft`);
      if (num(inputs.pillarCount)) parts.push(`${num(inputs.pillarCount)} pillars`);
      break;
    case "TRUSS":
      parts.push(inputs.style === "LEHARIYA" ? "Lehariya" : "Standard", `${side("lengthFt")} × ${side("widthFt")} ft`, `${side("heightFt")} ft pillars`);
      parts.push(TRUSS_PROFILES.find((p) => p.value === inputs.profile)?.label ?? String(inputs.profile ?? "?"));
      if (inputs.centre === "POLE") parts.push("centre pole");
      if (inputs.centre === "BOX") parts.push("centre box");
      break;
    case "BARRICADE":
      parts.push(`${side("lengthFt")} ft each`, "running feet from the quotation line");
      break;
  }
  return parts.join(", ");
}

/** "length and width" for the size fields a product is missing, as the product form names them. */
export function missingSides(calcType: CalcKey, missing: string[]): string {
  const names = ["length", "width", "height"];
  const sides = PRESET_SIZE[calcType].flatMap((field, i) => (field && missing.includes(field.key) ? [names[i]] : []));
  return sides.length <= 1 ? (sides[0] ?? "") : `${sides.slice(0, -1).join(", ")} and ${sides[sides.length - 1]}`;
}

// ---- the quotation line's materials (ADR-024) ---------------------------------------------------------------------

/**
 * The running feet a line's calculator starts from. A barricade is always the line's own feet. A panelling starts from
 * them too, and staff may change them: recalculating keeps their length until the line itself asks for other feet. A line
 * that is not priced per running foot keeps the product's length.
 */
export function startingRun(calcType: string, inputs: Record<string, unknown>, lineFeet: number | undefined, recalculating: boolean): unknown {
  if (calcType === "BARRICADE") return lineFeet;
  if (calcType !== "PANELLING" || !lineFeet) return inputs.runFt;
  return recalculating && Number(inputs.lineFt) === lineFeet ? inputs.runFt : lineFeet;
}

/** "3", "90 ft of fabric" or "3 pieces and 90 sq ft of fabric": what a calculation has to source outside; "" for nothing. */
export function outsideText({
  toOutsource: pieces,
  fabricToOutsource: fabric,
  fabricUnit,
}: {
  toOutsource: number;
  fabricToOutsource?: number;
  fabricUnit?: string | null;
}): string {
  if (!fabric) return pieces ? String(pieces) : "";
  return `${pieces ? `${pieces} piece${pieces === 1 ? "" : "s"} and ` : ""}${fabric} ${fabricUnit ?? "ft"} of fabric`;
}

/** The size of a quotation line charged by area: its square feet, and its two sides when they were typed. */
export interface LineSize {
  lengthFt?: number | null;
  widthFt?: number | null;
  area: number;
}

const count = (value: number) => Number(value).toLocaleString("en-IN");

/** "60 × 120 ft", or "7,200 sq ft" when only the area was typed. */
export const lineSizeText = (size: LineSize) =>
  size.lengthFt != null && size.widthFt != null ? `${Number(size.lengthFt)} × ${Number(size.widthFt)} ft` : `${count(size.area)} sq ft`;

/** The same two sides whichever way round, or the same area when neither says its sides. Mirrors the backend's LineSize. */
export function sameLineSize(a: LineSize | null | undefined, b: LineSize | null | undefined): boolean {
  if (!a || !b || (a.lengthFt == null) !== (b.lengthFt == null)) return false;
  const sides = (size: LineSize) => [Number(size.lengthFt), Number(size.widthFt)].sort((x, y) => x - y).join("x");
  return a.lengthFt == null ? Number(a.area) === Number(b.area) : sides(a) === sides(b);
}

/** The calculator a line is worked out with: its variant's own, or else its product's. */
export function calculatorOf<T extends string>(
  calculators: { productId: number; variantId?: number | null; calcType: T }[] | undefined,
  line: { productId?: string | number | null; variantId?: string | number | null },
): T | undefined {
  const own = (calculators ?? []).filter((c) => String(c.productId) === String(line.productId));
  return (own.find((c) => c.variantId != null && String(c.variantId) === String(line.variantId ?? "")) ?? own.find((c) => c.variantId == null))?.calcType;
}

/**
 * The size a line's mandap is worked out from; undefined for a line that is not charged by area, or has another
 * calculator. The same mandap in two sizes for one function is two structures, with materials of their own.
 */
export function mandapSize(
  calculators: Parameters<typeof calculatorOf>[0],
  line: { productId?: string | number | null; variantId?: string | number | null; rateType?: string | null; quantity?: string | number; lengthFt?: number | null; widthFt?: number | null },
): LineSize | undefined {
  if (line.rateType !== "SqFt" || calculatorOf(calculators, line) !== "PLAIN_MANDAP") return undefined;
  const area = Number(line.quantity) || 0;
  return line.lengthFt != null && line.widthFt != null ? { lengthFt: Number(line.lengthFt), widthFt: Number(line.widthFt), area } : { area };
}

/**
 * The length and width a mandap's calculator starts from: the quotation line's, which staff may change. Recalculating
 * keeps theirs until the line itself asks for another size. A line that says only its area leaves the sides to be typed;
 * one that is not charged by area keeps the product's size.
 */
export function startingSize(inputs: Record<string, unknown>, size: LineSize | undefined, recalculating: boolean): { lengthFt: unknown; widthFt: unknown } {
  const own = { lengthFt: inputs.lengthFt, widthFt: inputs.widthFt };
  if (!size) return own;
  const savedFor = { lengthFt: inputs.lineLengthFt, widthFt: inputs.lineWidthFt, area: inputs.lineArea } as LineSize;
  const asItWas = recalculating && inputs.lineArea != null && sameLineSize(savedFor, size);
  const fits = size.lengthFt == null && Number(inputs.lengthFt) * Number(inputs.widthFt) === size.area;
  return asItWas || fits ? own : { lengthFt: size.lengthFt ?? "", widthFt: size.widthFt ?? "" };
}

/**
 * A mandap's ceilings and how their cloth was worked out: "20 ceilings · 6,000 sq ft flat + 10% = 6,600 sq ft ÷ 5 ft roll
 * = 1,320 ft of fabric". Null for one saved before ceilings were counted.
 */
export function ceilingText({
  ceilings,
  fabric,
}: {
  ceilings?: number;
  fabric?: { areaSqFt: number; allowancePercent: number; neededSqFt: number; rollWidthFt?: number | null; quantity: number } | null;
}): string | null {
  if (!ceilings || !fabric) return null;
  const allowance = Number(fabric.allowancePercent);
  const covered = allowance
    ? `${count(fabric.areaSqFt)} sq ft flat + ${allowance}% = ${count(fabric.rollWidthFt ? fabric.neededSqFt : fabric.quantity)} sq ft`
    : `${count(fabric.areaSqFt)} sq ft`;
  const cloth = fabric.rollWidthFt ? `${covered} ÷ ${Number(fabric.rollWidthFt)} ft roll = ${count(fabric.quantity)} ft` : covered;
  return `${ceilings} ceiling${ceilings === 1 ? "" : "s"} · ${cloth} of fabric`;
}

/**
 * Whether a saved calculation is the one for a quotation line: same product, same function, and the same variant when
 * both name one (a product without variants is quoted as its default variant). A mandap charged by area must also go with
 * this line's size.
 */
export function matchesLine(
  calc: { calcType?: string; lineProductId?: number | null; lineVariantId?: number | null; lineFunction?: string | null; lineSize?: LineSize | null },
  line: { productId: string | number; variantId?: string | number | null; functionName?: string | null; size?: LineSize },
): boolean {
  if (calc.lineProductId == null || String(calc.lineProductId) !== String(line.productId)) return false;
  if (line.variantId && calc.lineVariantId != null && String(calc.lineVariantId) !== String(line.variantId)) return false;
  if (line.size && calc.calcType === "PLAIN_MANDAP" && !sameLineSize(calc.lineSize, line.size)) return false;
  return (calc.lineFunction ?? "") === (line.functionName?.trim() ?? "");
}

/** The last day of a line hired from {@code start} for {@code rentalDays} days, as yyyy-MM-dd. */
export function lastDay(start: string, rentalDays: number): string {
  const day = new Date(`${start}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + Math.max(1, Math.floor(rentalDays)) - 1);
  return day.toISOString().slice(0, 10);
}

/** What moved on a calculation's quotation line, in words: "the line's days are now 5 Mar to 7 Mar, and it is for 3". */
export function lineChangeText(change: {
  gone: boolean;
  start?: string | null;
  end?: string | null;
  units?: number | null;
  undated?: boolean;
  feet?: number | null;
  size?: LineSize | null;
}): string {
  if (change.gone) return "its quotation line is no longer on the quotation";
  const parts: string[] = [];
  if (change.undated) parts.push("the line has no date now");
  if (change.start) parts.push(`the line's days are now ${rangeLabel(change.start, change.end ?? change.start)}`);
  if (change.units != null) parts.push(`${parts.length ? "it" : "the line"} is for ${change.units} now`);
  if (change.feet != null) parts.push(`${parts.length ? "it" : "the line"} is for ${change.feet} ft now`);
  if (change.size) parts.push(`${parts.length ? "it" : "the line"} is ${lineSizeText(change.size)} now`);
  return parts.join(", and ");
}

/**
 * The lines that share one calculation (the same product, variant and function, and size for a mandap charged by area):
 * how many there are, how many structures they add up to (for lines priced by the piece or of one size; one otherwise),
 * their quantities added up (the running feet of a barricade) and the longest hire. Mirrors the backend's lineChange.
 */
export function sharedLines(
  lines: { productId?: string | number | null; variantId?: string | number | null; functionName?: string | null; quantity: string | number; rentalDays: string | number; size?: LineSize }[],
  of: { productId: string | number; variantId?: string | number | null; functionName?: string | null; size?: LineSize },
  byPiece: boolean,
): { count: number; units: number; total: number; rentalDays: number } {
  const same = lines.filter(
    (l) =>
      l.productId != null &&
      String(l.productId) === String(of.productId) &&
      String(l.variantId ?? "") === String(of.variantId ?? "") &&
      (l.functionName?.trim() ?? "") === (of.functionName?.trim() ?? "") &&
      (!of.size || sameLineSize(l.size, of.size)),
  );
  const whole = (n: string | number) => Math.max(0, Math.floor(Number(n) || 0));
  const total = same.reduce((sum, l) => sum + whole(l.quantity), 0);
  return {
    count: same.length,
    units: of.size ? Math.max(1, same.length) : byPiece ? Math.max(1, total) : 1,
    total,
    rentalDays: Math.max(1, ...same.map((l) => whole(l.rentalDays))),
  };
}
