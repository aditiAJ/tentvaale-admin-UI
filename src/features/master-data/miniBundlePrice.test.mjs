import assert from "node:assert/strict";
import { test } from "node:test";
import { miniBundlePrice } from "./miniBundlePrice.ts";

test("one set is the items for a day, less the discount", () => {
  const lines = [
    { rate: 100, quantity: 5 },
    { rate: 1000, quantity: 1 },
    { rate: 75, quantity: 2 },
  ];
  assert.deepEqual(miniBundlePrice(lines, 10), { total: 1650, discounted: 1485 });
  assert.deepEqual(miniBundlePrice(lines, 0), { total: 1650, discounted: 1650 });
});

test("paise do not drift and a half paisa rounds up", () => {
  assert.deepEqual(
    miniBundlePrice(
      [
        { rate: 0.1, quantity: 1 },
        { rate: 0.2, quantity: 1 },
      ],
      0,
    ),
    { total: 0.3, discounted: 0.3 },
  );
  // 0.05 less 10% is 0.045.
  assert.equal(miniBundlePrice([{ rate: 0.05, quantity: 1 }], 10).discounted, 0.05);
  // 999.99 less 12.5% is 874.99125.
  assert.equal(miniBundlePrice([{ rate: 999.99, quantity: 1 }], 12.5).discounted, 874.99);
});

test("no items is nothing", () => {
  assert.deepEqual(miniBundlePrice([], 20), { total: 0, discounted: 0 });
});
