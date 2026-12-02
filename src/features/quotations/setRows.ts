/**
 * How the lines of a Mini Bundle's sets are shown (ADR-017). The quotation a customer receives has one row for the whole
 * group; staff screens put a heading over its items. The figures only restate the saved lines.
 */

/** The lines as rows, in order: each ordinary line alone, and a set's lines together where the first of them stands. */
export function rowsOf<T>(lines: T[], setIdOf: (line: T) => string | null | undefined): T[][] {
  const rows: T[][] = [];
  const groups = new Map<string, T[]>();
  for (const line of lines) {
    const id = setIdOf(line);
    if (!id) {
      rows.push([line]);
      continue;
    }
    const row = groups.get(id);
    if (row) {
      row.push(line);
    } else {
      const started = [line];
      groups.set(id, started);
      rows.push(started);
    }
  }
  return rows;
}

export interface SetContent {
  name: string;
  /** For all the sets, counted as `rateType` says ("Qty" or "QTY" is pieces). */
  quantity: number;
  rateType?: string | null;
}

const contentText = ({ name, quantity, rateType }: SetContent) => {
  const kind = rateType?.toUpperCase();
  return kind === "SQFT" ? `${quantity} sq ft ${name}` : kind === "RFT" ? `${quantity} running ft ${name}` : `${quantity} × ${name}`;
};

/** "8 × Golden Pillar, 2 × Stage", the same words the server prints on the invoice. */
export const describeContents = (contents: SetContent[]) => contents.map(contentText).join(", ");

/** A set row's total and one set for one day, added up in whole paise so nothing drifts. */
export function setFigures(lineTotals: number[], sets: number, days: number): { total: number; ratePerSetDay: number } {
  const paise = lineTotals.reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  return { total: paise / 100, ratePerSetDay: Math.round(paise / (sets * days)) / 100 };
}

export const setsLabel = (sets: number) => `${sets} ${sets === 1 ? "set" : "sets"}`;

/** What the stock check says of one item of a set. */
export interface SetPartStock {
  name: string;
  status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE" | "NO_DATE";
  needed: number;
  free: number;
}

/**
 * A set is only as available as its worst item. `short` names every item that cannot be given in full, so staff see
 * which one holds the set back.
 */
export function setStockStatus(parts: SetPartStock[]): {
  status: SetPartStock["status"];
  short: { name: string; missing: number; free: number }[];
} {
  const short = parts
    .filter((part) => part.status === "PARTIAL" || part.status === "UNAVAILABLE")
    .map((part) => ({ name: part.name, missing: Math.max(part.needed - part.free, 0), free: part.free }));
  const status = parts.some((part) => part.status === "UNAVAILABLE")
    ? "UNAVAILABLE"
    : short.length
      ? "PARTIAL"
      : parts.some((part) => part.status === "NO_DATE")
        ? "NO_DATE"
        : "AVAILABLE";
  return { status, short };
}
