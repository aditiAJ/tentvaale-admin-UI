import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleDiscountTotal, wholeNumber } from "./miniSets.ts";

test("each group's percentage comes off that group's sum", () => {
  assert.equal(
    bundleDiscountTotal([
      { groupId: "a", percent: 10, amount: 1200 },
      { groupId: "a", percent: 10, amount: 2700 },
      { groupId: "b", percent: 50, amount: 100 },
      { groupId: null, percent: null, amount: 999 },
    ]),
    440,
  );
});

test("rounds a group once, half-up, not line by line", () => {
  assert.equal(
    bundleDiscountTotal([
      { groupId: "a", percent: 10, amount: 0.02 },
      { groupId: "a", percent: 10, amount: 0.03 },
    ]),
    0.01,
  );
});

test("only a whole number of at least one counts", () => {
  assert.deepEqual(["3", "0", "", "1.5", "-2", "x"].map(wholeNumber), [3, null, null, null, null, null]);
});
