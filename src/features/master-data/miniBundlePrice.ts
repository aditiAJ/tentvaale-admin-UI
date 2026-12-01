/**
 * What one set comes to for a day, for the preview in the Mini Bundle form: each item's rate times its quantity per
 * set, less the discount, to the paisa and half-up as the server rounds it. The saved figures are the server's own.
 *
 * Worked in whole paise so that sums such as 0.1 + 0.2 cannot drift.
 */
export function miniBundlePrice(
  lines: { rate: number; quantity: number }[],
  discountPercent: number,
): { total: number; discounted: number } {
  const paise = lines.reduce((sum, line) => sum + Math.round(line.rate * 100) * line.quantity, 0);
  // The percentage has at most two decimals, so the product below is a whole number.
  const kept = 10_000 - Math.round(discountPercent * 100);
  return { total: paise / 100, discounted: Math.round((paise * kept) / 10_000) / 100 };
}
