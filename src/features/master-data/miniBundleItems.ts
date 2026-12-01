/** One product line of a Mini Bundle as the form is adding to it. */
export interface MiniBundleItemInput {
  productId: string;
  /** Set for a product that has variants. */
  variantId?: string;
  quantity: number;
}

/**
 * Adds `quantity` of a product to a Mini Bundle's item list.
 *
 * A Mini Bundle holds each product (and variant) at most once, so adding one it already contains raises that line's
 * quantity in place rather than appending a second line; anything else is appended at the end. The list passed in is
 * not changed. A normal bundle may list a product more than once, so this rule is the Mini Bundle's own.
 */
export function addMiniBundleItem(
  items: MiniBundleItemInput[],
  productId: string,
  quantity: number,
  variantId?: string,
): MiniBundleItemInput[] {
  const index = items.findIndex((item) => item.productId === productId && (item.variantId ?? "") === (variantId ?? ""));
  if (index === -1) return [...items, { productId, variantId, quantity }];
  return items.map((item, i) => (i === index ? { ...item, quantity: item.quantity + quantity } : item));
}
