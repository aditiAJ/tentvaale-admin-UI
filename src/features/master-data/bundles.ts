/** The ready-made sections offered on the bundle form. An admin can also type any other name. */
export const BUNDLE_SECTION_PRESETS = [
  "Entry Gate",
  "Entry Passage",
  "Photo Booth",
  "Main Backdrop",
  "Seating",
  "Stage",
];

/**
 * The names offered as one-click sections: the ready-made ones, then the custom names already saved on other
 * bundles. A name the form already has is left out. Capitals are ignored when comparing.
 */
export function sectionSuggestions(used: string[], onForm: string[]): string[] {
  const seen = new Set(onForm.map((name) => name.trim().toLowerCase()));
  return [...BUNDLE_SECTION_PRESETS, ...used].filter((name) => {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The form's lines in the order they are saved, which is the order the storefront shows: section by section as the
 * form lists them, then the lines in no section. A section left without a name saves its lines as in none.
 */
export function orderBySection<T extends { sectionKey: string }>(
  lines: T[],
  sections: { key: string; name: string }[],
): (T & { sectionName?: string })[] {
  const inSections = sections.flatMap((section) =>
    lines
      .filter((line) => line.sectionKey === section.key)
      .map((line) => ({ ...line, sectionName: section.name.trim() || undefined })),
  );
  const rest = lines.filter((line) => !sections.some((section) => section.key === line.sectionKey));
  return [...inSections, ...rest.map((line) => ({ ...line, sectionName: undefined }))];
}

/** A saved bundle's lines under their section names, in order of first appearance, with lines in no section last. */
export function groupBySection<T extends { sectionName?: string | null }>(
  lines: T[],
): { name: string | null; lines: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const line of lines) {
    const name = line.sectionName || null;
    const group = groups.get(name);
    if (group) group.push(line);
    else groups.set(name, [line]);
  }
  return [...groups]
    .map(([name, grouped]) => ({ name, lines: grouped }))
    .sort((a, b) => Number(a.name === null) - Number(b.name === null));
}

/**
 * The one-day sum of day rate times quantity, for showing on the form while it is filled in; the backend works out the
 * saved price. Null when there is nothing to add up or a rate is unknown (a product no longer in the catalogue). A
 * quantity that is not yet a number counts as nothing.
 */
export function dayTotal(
  lines: { rate: { amount: number | string; currency: string } | undefined; quantity: string }[],
): { amount: number; currency: string } | null {
  let paise = 0;
  for (const { rate, quantity } of lines) {
    if (!rate) return null;
    paise += Math.round(Number(rate.amount) * 100) * (Number(quantity) || 0);
  }
  return lines.length ? { amount: paise / 100, currency: lines[0].rate!.currency } : null;
}
