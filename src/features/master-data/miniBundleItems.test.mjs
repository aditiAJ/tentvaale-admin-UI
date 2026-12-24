import assert from "node:assert/strict";
import { test } from "node:test";
import { addMiniBundleItem } from "./miniBundleItems.ts";

const sofa = { productId: "1", variantId: undefined, quantity: 2 };

test("a new product is added at the end", () => {
  assert.deepEqual(addMiniBundleItem([sofa], "2", 3), [sofa, { productId: "2", variantId: undefined, colourId: undefined, quantity: 3 }]);
});

test("the same product again raises its line's quantity and leaves the list passed in alone", () => {
  const before = [sofa];
  assert.deepEqual(addMiniBundleItem(before, "1", 3), [{ ...sofa, quantity: 5 }]);
  assert.deepEqual(before, [sofa]);
});

test("another variant of the same product is its own line", () => {
  assert.equal(addMiniBundleItem([{ productId: "1", variantId: "7", quantity: 1 }], "1", 1, "8").length, 2);
});

test("the same product in another colour is its own line, in the same colour it adds up", () => {
  const gold = [{ productId: "1", variantId: "7", colourId: "10", quantity: 5 }];
  assert.equal(addMiniBundleItem(gold, "1", 2, "7", "11").length, 2);
  assert.deepEqual(addMiniBundleItem(gold, "1", 2, "7", "10"), [{ ...gold[0], quantity: 7 }]);
});
