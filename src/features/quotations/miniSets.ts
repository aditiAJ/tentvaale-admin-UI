/**
 * The estimate's side of bundles and Mini Bundle sets on the quotation form. The server works out the saved figures.
 */

export interface DiscountLine {
  /** Null for a line that is in no bundle. */
  groupId: string | null | undefined;
  percent: number | null | undefined;
  /** The line's total before the discount, in rupees. */
  amount: number;
}

/**
 * What the bundles' percentages take off: each group's lines added up, its percentage taken of that sum and rounded to
 * the paisa, half-up, as the server does it. Worked in whole paise so sums cannot drift.
 */
export function bundleDiscountTotal(lines: DiscountLine[]): number {
  const groups = new Map<string, { paise: number; percent: number }>();
  for (const line of lines) {
    if (!line.groupId || !line.percent) continue;
    const group = groups.get(line.groupId) ?? { paise: 0, percent: Number(line.percent) };
    group.paise += Math.round(line.amount * 100);
    groups.set(line.groupId, group);
  }
  let total = 0;
  for (const { paise, percent } of groups.values()) {
    // The percentage has at most two decimals, so the product below is a whole number.
    total += Math.round((paise * Math.round(percent * 100)) / 10_000);
  }
  return total / 100;
}

/** A whole number of at least 1 as typed, else null. */
export function wholeNumber(value: string): number | null {
  const number = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  return number >= 1 ? number : null;
}
