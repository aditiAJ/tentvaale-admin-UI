import assert from "node:assert/strict";
import { test } from "node:test";
import { addMiniBundleItem } from "./miniBundleItems.ts";

const sofa = { productId: "1", variantId: undefined, quantity: 2 };

test("a new product is added at the end", () => {
  assert.deepEqual(addMiniBundleItem([sofa], "2", 3), [sofa, { productId: "2", variantId: undefined, quantity: 3 }]);
});

test("the same product again raises its line's quantity and leaves the list passed in alone", () => {
  const before = [sofa];
  assert.deepEqual(addMiniBundleItem(before, "1", 3), [{ ...sofa, quantity: 5 }]);
  assert.deepEqual(before, [sofa]);
});

test("another variant of the same product is its own line", () => {
  assert.equal(addMiniBundleItem([{ productId: "1", variantId: "7", quantity: 1 }], "1", 1, "8").length, 2);
});
