// Pure helpers for the infra item master: no imports, so Node's test runner can read this file directly.

export const ITEM_TYPES = ["PILLAR", "BEAM", "PLATFORM", "LEG", "H_FRAME", "TRUSS", "TRUSS_ARC", "BARRICADE", "FABRIC"] as const;
export type InfraItemType = (typeof ITEM_TYPES)[number];

export const ITEM_TYPE_LABELS: Record<InfraItemType, string> = {
  PILLAR: "Pillar",
  BEAM: "Beam",
  PLATFORM: "Platform",
  LEG: "Leg",
  H_FRAME: "H-frame",
  TRUSS: "Truss",
  TRUSS_ARC: "Truss arc",
  BARRICADE: "Barricade",
  FABRIC: "Fabric",
};

export const PROFILES = ["9X9", "12X12"] as const;
export const profileLabel = (profile: string) => `${profile.replace("X", "×")} in`;

/** The fields a type uses, in the order the form shows them. Only these are sent; the server keeps nothing else. */
export type SpecField =
  | "heightFt"
  | "lengthFt"
  | "widthFt"
  | "profile"
  | "interlocking"
  | "legsEach"
  | "hframesEach"
  | "diameterFt"
  | "arcsPerCircle";

export function fieldsFor(type: InfraItemType, interlocking: boolean): SpecField[] {
  switch (type) {
    case "PILLAR":
    case "LEG":
    case "H_FRAME":
      return ["heightFt"];
    case "BEAM":
    case "BARRICADE":
      return ["lengthFt"];
    case "PLATFORM":
      return interlocking ? ["lengthFt", "widthFt", "interlocking"] : ["lengthFt", "widthFt", "interlocking", "legsEach", "hframesEach"];
    case "TRUSS":
      return ["profile", "lengthFt"];
    case "TRUSS_ARC":
      return ["profile", "diameterFt", "arcsPerCircle"];
    // Cloth is counted by length or area. Its width matters only to cover ceilings with cloth kept in running feet.
    case "FABRIC":
      return ["widthFt"];
  }
}

/** The form's values, all as typed. */
export interface SpecDraft {
  itemType: InfraItemType;
  heightFt: string;
  lengthFt: string;
  widthFt: string;
  profile: string;
  interlocking: boolean;
  legsEach: string;
  hframesEach: string;
  diameterFt: string;
  arcsPerCircle: string;
}

export interface SpecBody {
  itemType: InfraItemType;
  heightFt?: number;
  lengthFt?: number;
  widthFt?: number;
  profile?: string;
  interlocking?: boolean;
  legsEach?: number;
  hframesEach?: number;
  diameterFt?: number;
  arcsPerCircle?: number;
}

const FEET = /^\d{1,3}(\.\d{1,2})?$/;
const WHOLE = /^\d{1,3}$/;

/**
 * Checks what the type needs and builds the request body, or returns the problems by field. The server checks the same
 * rules and has the last word; this only saves a round trip.
 */
export function buildSpec(draft: SpecDraft): { body: SpecBody } | { errors: Partial<Record<SpecField, string>> } {
  const errors: Partial<Record<SpecField, string>> = {};
  const body: SpecBody = { itemType: draft.itemType };
  const feet = (field: "heightFt" | "lengthFt" | "widthFt" | "diameterFt", label: string) => {
    const raw = draft[field].trim();
    if (!raw) return void (errors[field] = `Enter the ${label}`);
    if (!FEET.test(raw)) return void (errors[field] = "Feet, like 12 or 2.5");
    const value = Number(raw);
    if (value <= 0 || value > 500) return void (errors[field] = "More than 0 and at most 500 ft");
    body[field] = value;
  };
  const whole = (field: "legsEach" | "hframesEach" | "arcsPerCircle", label: string, min: number, max: number, optional = false) => {
    const raw = draft[field].trim();
    if (!raw) return optional ? undefined : void (errors[field] = `Enter the ${label}`);
    if (!WHOLE.test(raw) || Number(raw) < min || Number(raw) > max) return void (errors[field] = `From ${min} to ${max}`);
    body[field] = Number(raw);
  };

  for (const field of fieldsFor(draft.itemType, draft.interlocking)) {
    if (field === "heightFt") feet("heightFt", "height");
    // A barricade left without a length is as long as its product; the server reads it.
    if (field === "lengthFt" && !(draft.itemType === "BARRICADE" && !draft.lengthFt.trim())) {
      feet("lengthFt", draft.itemType === "PLATFORM" ? "long side" : "length");
    }
    if (field === "widthFt" && !(draft.itemType === "FABRIC" && !draft.widthFt.trim())) {
      feet("widthFt", draft.itemType === "FABRIC" ? "roll width" : "short side");
    }
    if (field === "diameterFt") feet("diameterFt", "circle diameter");
    if (field === "interlocking") body.interlocking = draft.interlocking;
    if (field === "legsEach") whole("legsEach", "legs per platform", 1, 20);
    if (field === "hframesEach") whole("hframesEach", "H-frames per platform", 0, 20, true);
    if (field === "arcsPerCircle") whole("arcsPerCircle", "arcs per circle", 1, 32);
    if (field === "profile") {
      if (!(PROFILES as readonly string[]).includes(draft.profile)) errors.profile = "Choose the profile";
      else body.profile = draft.profile;
    }
  }
  if (draft.itemType === "TRUSS" && body.lengthFt !== undefined && (body.lengthFt * 2) % 1 !== 0) {
    errors.lengthFt = "Whole half feet, like 2.5 or 15";
  }
  if (draft.itemType === "PLATFORM" && body.lengthFt !== undefined && body.widthFt !== undefined && body.widthFt > body.lengthFt) {
    errors.widthFt = "The short side cannot be longer than the long side";
  }
  return Object.keys(errors).length ? { errors } : { body };
}

/**
 * The cloths a calculator can use, never the quoted product itself. A panelling is a run, of a cloth kept in running feet;
 * a mandap's ceilings are an area, of a cloth kept in square feet or of one whose roll width is known. Mirrors
 * InfraCalculationService.cloth.
 */
export function usableFabrics<
  T extends { itemType: string; productFound: boolean; productId: number; rateType?: string | null; widthFt?: number | null },
>(items: T[], calcType: "PANELLING" | "PLAIN_MANDAP", quotedProductId: number): T[] {
  return items.filter(
    (item) =>
      item.itemType === "FABRIC" &&
      item.productFound &&
      item.productId !== quotedProductId &&
      (item.rateType === "RFT" ? calcType === "PANELLING" || item.widthFt != null : calcType === "PLAIN_MANDAP" && item.rateType === "SQFT"),
  );
}

/** A number the server sent (2.50) as the form shows it (2.5). */
export const feetText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(Number(value)));
