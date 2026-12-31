import type { LineSize } from "./calcs";
import type { InfraItemType } from "./items";

export interface InfraWarehouseStock {
  warehouseId: number;
  warehouseName: string;
  quantity: number;
}

/** A product (or variant) described for the calculators, with its stock in active warehouses. */
export interface InfraItem {
  id: number;
  productId: number;
  productName?: string;
  sku?: string;
  variantId?: number;
  variantName?: string;
  /** False when the product has been deleted since; the item can then only be deleted. */
  productFound: boolean;
  productActive: boolean;
  itemType: InfraItemType;
  sizeLabel: string;
  lengthFt?: number;
  widthFt?: number;
  heightFt?: number;
  profile?: string;
  interlocking?: boolean;
  legsEach?: number;
  hframesEach?: number;
  diameterFt?: number;
  arcsPerCircle?: number;
  stock: number;
  /** A barricade's stock in running feet, as its product keeps it; `stock` is then whole barricades. */
  stockFeet?: number | null;
  /** How its product is charged and its stock kept: a cloth in running feet or in square feet. */
  rateType?: "QTY" | "RFT" | "SQFT" | null;
  warehouses: InfraWarehouseStock[];
}

export type InfraRuleKind = "DECIMAL" | "INTEGER" | "BOOLEAN" | "FIXED";

/** One calculator rule (D1 to D15) and whether the client has confirmed it. */
export interface InfraRule {
  key: string;
  code: string;
  label: string;
  description: string;
  kind: InfraRuleKind;
  value: string;
  defaultValue: string;
  min?: string;
  max?: string;
  unit?: string;
  note?: string;
  editable: boolean;
  confirmed: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

/** What one product gives a requirement line. */
export interface StockSource {
  productId: number;
  variantId?: number;
  label?: string;
  fromSelectedWarehouse: number;
  fromOtherWarehouses: number;
  availableToTransfer: number;
  ownedInSelectedWarehouse: number;
  ownedInOtherWarehouses: number;
  freeOverWindow: number;
  peakHeld: number;
  busiestDay?: string;
}

export interface StockLine {
  key: string;
  itemType?: string;
  sizeLabel?: string;
  structuralUse?: string;
  required: number;
  fromSelectedWarehouse: number;
  fromOtherWarehouses: number;
  toOutsource: number;
  availableToTransfer: number;
  ownedInSelectedWarehouse: number;
  ownedInOtherWarehouses: number;
  freeOverWindow: number;
  peakHeld: number;
  busiestDay?: string;
  note?: string;
  sources: StockSource[];
}

export interface StockResult {
  eventStart: string;
  eventEnd: string;
  windowStart: string;
  windowEnd: string;
  daysBefore: number;
  daysAfter: number;
  warehouseId: number;
  warehouseName: string;
  useOtherWarehouses: boolean;
  unconfirmedRules: string[];
  notes: string[];
  lines: StockLine[];
  /** For a truss: how each pillar and run is built. */
  pieces?: TrussPieces | null;
}

export type PieceSource = "SELECTED" | "OTHER" | "OUTSIDE" | "CUSTOM";

export interface TrussPieces {
  outsideFt: number;
  otherWarehousesFt: number;
  pieces: number;
  joints: number;
  /** Builds alike (same use, length and pieces) once, with how many there are. */
  builds: { use: string; lengthFt: number; count: number; pieces: { lengthFt: number; source: PieceSource }[] }[];
}

export interface RequirementLine {
  key: string;
  type: string;
  sizeFt: number;
  sizeLabel: string;
  structuralUse: string;
  quantity: number;
}

export interface MandapLayout {
  key: string;
  label: string;
  spanAlongLength: number;
  spanAlongWidth: number;
  baysAlongLength: number;
  baysAlongWidth: number;
  grids: number;
  pillars: number;
  peripheryPillars: number;
  beamsAlongLength: number;
  beamsAlongWidth: number;
  crossSupports: number;
  beamTotals: Record<string, number>;
  /** One for each grid. Not on a calculation saved before ceilings were counted, and neither is their fabric. */
  ceilings?: number;
  /** The ceilings' cloth: the flat area, the area with the allowance, and what that takes of the cloth. */
  fabric?: { areaSqFt: number; allowancePercent: number; neededSqFt: number; rollWidthFt?: number | null; quantity: number; unit: "ft" | "sq ft" };
  lines: RequirementLine[];
  rulesUsed?: string[];
}

export interface StageTile {
  x: number;
  y: number;
  alongLength: number;
  alongWidth: number;
  size: string;
}

export interface StageLayout {
  key: string;
  label: string;
  family: string;
  platforms: number;
  platformCounts: Record<string, number>;
  support: "LEGS" | "H_FRAMES";
  supportHeightFt: number;
  supports: number;
  legStepAlongLength: number;
  legStepAlongWidth: number;
  tiles: StageTile[];
  lines: RequirementLine[];
  rulesUsed: string[];
}

export interface StageInputs {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  interlocking: boolean;
  support: "LEGS" | "H_FRAMES";
  supportHeightFt?: number;
}

export interface StagePreview {
  linkLabel?: string;
  /** No support of the wanted height in the item master: the nearest lower and higher to choose from. */
  heightChoice?: { wanted: number; lower?: number | null; higher?: number | null; available: number[] };
  layouts: { layout: StageLayout; stock: StockResult; unconfirmedRules: string[] }[];
}

export interface PanellingLayout {
  key: string;
  label: string;
  best: boolean;
  beams15PerRow: number;
  beams20PerRow: number;
  beamsPerRow: number;
  rows: number;
  totalBeams: number;
  nominalFt: number;
  jointsPerRow: number;
  overlapFt: number;
  overlapPerRowFt: number;
  coveredFt: number;
  spareFt: number;
  runFt: number;
  pillars: number;
  spacingFt: number;
  crossSupports: number;
  lines: RequirementLine[];
  rulesUsed: string[];
}

export interface PanellingInputs {
  /** The length worked out: the quotation line's running feet, unless staff changed it. */
  runFt: number;
  /** On a saved calculation: the running feet its quotation line had then. */
  lineFt?: number | null;
  pillarHeightFt: number;
  beams: "15" | "20" | "BOTH";
  spacingFt?: number;
  pillarCount?: number;
  /** The infra item that is the cloth; none while no cloth is under Infra items. */
  fabricItemId?: number | null;
}

export interface PanellingPreview {
  linkLabel?: string;
  layouts: { layout: PanellingLayout; stock: StockResult; unconfirmedRules: string[] }[];
}

export type TrussStyle = "STANDARD" | "LEHARIYA";
export type TrussCentre = "NONE" | "POLE" | "BOX";

export interface TrussInputs {
  style: TrussStyle;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  profile: "9X9" | "12X12";
  /** Left out: the supports stand evenly. */
  supportsAlongLength?: number[] | null;
  supportsAlongWidth?: number[] | null;
  centre?: TrussCentre;
  centreHeightFt?: number | null;
  boxLengthFt?: number | null;
  boxWidthFt?: number | null;
  /** arcsPerCircle left out for 8 ft and 15 ft circles, which take 4. */
  circles?: { diameterFt: number; arcsPerCircle?: number | null; count: number }[];
}

export interface TrussLayout {
  key: string;
  label: string;
  style: TrussStyle;
  profile: string;
  pillars: number;
  pillarHeightFt: number;
  horizontalFt: number;
  verticalFt: number;
  supportsAlongLength: number[];
  supportsAlongWidth: number[];
  centre: TrussCentre;
  components: { use: string; lengthFt: number; count: number }[];
  /** Piece ("15 ft", "custom 0.5 ft") to count: the fewest pieces with unlimited stock. */
  idealPieces: Record<string, number>;
  arcs: number;
  lines: RequirementLine[];
  rulesUsed: string[];
  safetyNote: string;
}

export interface TrussPreview {
  linkLabel?: string;
  layouts: { layout: TrussLayout; stock: StockResult; unconfirmedRules: string[] }[];
}

export interface BarricadeInputs {
  /** The quotation line's running feet. */
  runFt: number;
  /** The length of one barricade. */
  lengthFt: number;
}

export interface BarricadeLayout {
  key: string;
  label: string;
  runFt: number;
  lengthFt: number;
  pieces: number;
  coveredFt: number;
  spareFt: number;
  lines: RequirementLine[];
  rulesUsed: string[];
}

export interface BarricadePreview {
  linkLabel?: string;
  layouts: { layout: BarricadeLayout; stock: StockResult; unconfirmedRules: string[] }[];
}

export interface PreviewLayout {
  layout: MandapLayout;
  stock: StockResult;
  unconfirmedRules: string[];
}

export interface MandapPreview {
  linkLabel?: string;
  layouts: PreviewLayout[];
}

export interface MandapInputs {
  lengthFt: number;
  widthFt: number;
  grid: "15x15" | "15x20";
  pillarHeightFt: number;
  grouted: boolean;
  /** The infra item that is the ceilings' cloth; none while there is none it could be. */
  fabricItemId?: number | null;
  /** On a saved calculation: the size its quotation line had then, when that is charged by area. */
  lineLengthFt?: number | null;
  lineWidthFt?: number | null;
  lineArea?: number | null;
}

export interface EventSetupInput {
  eventStart: string;
  eventEnd: string;
  warehouseId: number;
  useOtherWarehouses: boolean;
  quotationId?: string;
  orderId?: string;
  /** How many of the structure (a quotation line's quantity); every material is multiplied by it. */
  units?: number;
}

/** The quotation line a calculation is for (ADR-024), with its size (see LineSize) when a mandap is charged by area. */
export interface CalculationLine extends Partial<LineSize> {
  productId: number;
  variantId?: number | null;
  functionName?: string | null;
}

export interface CalculationSummary {
  id: number;
  calcType: string;
  title: string;
  status: "SAVED" | "ALLOCATED" | "RELEASED";
  eventStart: string;
  eventEnd: string;
  warehouseId: number;
  warehouseName: string;
  quotationId?: string;
  orderId?: string;
  toOutsource: number;
  /** The fabric to source outside, apart from the pieces in toOutsource, and what it is counted in. */
  fabricToOutsource: number;
  fabricUnit?: "ft" | "sq ft" | null;
  /** The linked quotation's or order's event date moved after this was saved. */
  eventDateChanged: boolean;
  createdAt: string;
  createdBy?: string;
  lineProductId?: number | null;
  lineVariantId?: number | null;
  lineFunction?: string | null;
  units: number;
  /** "Quotation Q-000012" or "Order SO-000004". */
  linkLabel?: string | null;
  /** The quotation line it is for: "Mandap 60 x 120 · Wedding". */
  lineLabel?: string | null;
  lineChange?: LineChange | null;
  /** The calculation that replaced this one when it was recalculated. */
  replacedById?: number | null;
  /** A mandap charged by area: the size of the quotation line it goes with now. */
  lineSize?: LineSize | null;
}

/**
 * What moved on the quotation line since the calculation was saved (ADR-024): the line is gone, or its days or its
 * quantity are now these. Shown, never followed: the calculation keeps its own until it is recalculated.
 */
export interface LineChange {
  gone: boolean;
  start?: string | null;
  end?: string | null;
  units?: number | null;
  /** The quotation and the line have no date any more. */
  undated?: boolean;
  /** A barricade or panelling line's running feet now, when they changed. */
  feet?: number | null;
  /** A mandap line's size now, when it changed. */
  size?: LineSize | null;
}

export interface AllocationLine {
  id: number;
  requirementLineId?: number;
  productId?: number;
  variantId?: number;
  itemType: string;
  sizeLabel: string;
  structuralUse?: string;
  source: "SELECTED_WH" | "OTHER_WH" | "EXTERNAL";
  warehouseId?: number;
  qty: number;
}

export interface Reservation {
  productId: number;
  variantId?: number;
  warehouseId?: number;
  quantity: number;
  from: string;
  to: string;
  reference: string;
}

export interface CalculationDetail {
  id: number;
  calcType: string;
  title: string;
  status: "SAVED" | "ALLOCATED" | "RELEASED";
  quotationId?: string;
  orderId?: string;
  linkLabel?: string;
  warehouseId: number;
  warehouseName: string;
  useOtherWarehouses: boolean;
  eventStart: string;
  eventEnd: string;
  /** MandapInputs for a plain mandap, StageInputs for a stage: see calcType. */
  inputs: MandapInputs | StageInputs | PanellingInputs | TrussInputs | BarricadeInputs;
  layout: MandapLayout | StageLayout | PanellingLayout | TrussLayout | BarricadeLayout;
  requirement: { id: number; key: string; itemType: string; sizeLabel: string; structuralUse?: string; required: number }[];
  allocation: AllocationLine[];
  reserved: Reservation[];
  currentStock?: StockResult;
  stockProblem?: string;
  planChanged: boolean;
  unconfirmedRules: string[];
  sameEvent: { id: number; title: string; status: string }[];
  createdAt: string;
  createdBy?: string;
  allocatedAt?: string;
  releasedAt?: string;
  releaseReason?: string;
  shortage: LineShortage[];
  /** Set when the linked quotation's or order's event date moved after this was saved. */
  eventDateChange?: { savedWith: string; now?: string | null };
  /** It holds no stock and nothing of it reached a supplier. */
  deletable: boolean;
  /** What happened when its quotation became an order: held automatically, or why not (ADR-024). */
  holdNote?: string | null;
  lineProductId?: number | null;
  lineVariantId?: number | null;
  lineFunction?: string | null;
  units: number;
  lineLabel?: string | null;
  lineChange?: LineChange | null;
  replacedById?: number | null;
  outsourcing: { id: number; docNumber: string; status: OutsourcingStatus; supplierName?: string; requirementChanged: boolean }[];
}

export interface AllocationOutcome {
  allocated: boolean;
  message: string;
  calculation: CalculationDetail;
}

export type OutsourcingStatus = "DRAFT" | "SENT" | "RESPONDED" | "ACCEPTED" | "REJECTED" | "CANCELLED";

export interface OutsourcingItem {
  id: number;
  requirementLineId?: number | null;
  itemType: string;
  sizeLabel: string;
  structuralUse?: string;
  profile?: string;
  shortageQty: number;
  requestedQty: number;
  offeredQty?: number | null;
  /** Hidden (null) for whoever cannot see financials. */
  supplierRate?: number | null;
  acceptedQty: number;
  openShortage: number;
}

export interface OutsourcingQuotation {
  id: number;
  docNumber: string;
  status: OutsourcingStatus;
  calculationId: number;
  calculationTitle: string;
  supplierId?: number;
  supplierName?: string;
  supplierEmail?: string;
  supplierPhone?: string;
  supplierContact?: string;
  neededFrom: string;
  neededTo: string;
  deliveryAddress?: string;
  notes?: string;
  requirementChanged: boolean;
  splitAllowed: boolean;
  sentAt?: string;
  sentByEmail?: boolean;
  respondedAt?: string;
  acceptedAt?: string;
  closedAt?: string;
  closeReason?: string;
  items: OutsourcingItem[];
  others: { id: number; docNumber: string; supplierName?: string; status: OutsourcingStatus; items: OutsourcingItem[] }[];
  createdAt: string;
  createdBy?: string;
}

export interface OutsourcingSummary {
  id: number;
  docNumber: string;
  status: OutsourcingStatus;
  calculationId: number;
  calculationTitle?: string;
  supplierName?: string;
  neededFrom: string;
  neededTo: string;
  requirementChanged: boolean;
  requested: number;
  accepted: number;
  createdAt: string;
}

export interface LineShortage {
  key: string;
  /** Not set for a truss piece, which the allocator plans by length. */
  requirementLineId?: number | null;
  itemType: string;
  sizeLabel: string;
  structuralUse?: string;
  shortage: number;
  accepted: number;
  open: number;
}

/** A product's (or one variant's) calculator settings, with the input as it would be used now (ADR-024). */
export interface ProductCalculator {
  id: number;
  /** Null for the product itself. */
  variantId?: number | null;
  variantName?: string | null;
  calcType: "PLAIN_MANDAP" | "STAGE" | "PANELLING" | "TRUSS" | "BARRICADE";
  settings: Record<string, unknown>;
  /** The calculator's input, size filled in from the product (or the variant's own size). */
  inputs: Record<string, unknown>;
  /** Size fields still unknown because the product has no such dimension. */
  missing: string[];
}

export interface ProductCalculators {
  productId: number;
  /** The product's length, width and height in feet; null when it has none. */
  size?: { lengthFt?: number | null; widthFt?: number | null; heightFt?: number | null } | null;
  presets: ProductCalculator[];
}

/** A product or variant with a calculator, so a quotation line knows to offer one (ADR-024). */
export interface ListedCalculator {
  productId: number;
  variantId?: number | null;
  calcType: ProductCalculator["calcType"];
}

/** The calculator input for a product or variant, ready to use. */
export interface ResolvedCalculator {
  presetId: number;
  variantId?: number | null;
  calcType: ProductCalculator["calcType"];
  source: "PRODUCT" | "VARIANT";
  inputs: Record<string, unknown>;
  missing: string[];
}
