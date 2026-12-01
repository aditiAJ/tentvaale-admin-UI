import assert from "node:assert/strict";
import { test } from "node:test";
import { describeContents, rowsOf, setFigures, setStockStatus, setsLabel } from "./setRows.ts";

test("a set's lines become one row where the first stands, and two sets stay apart", () => {
  const lines = [{ n: 1 }, { n: 2, set: "a" }, { n: 3, set: "b" }, { n: 4, set: "a" }, { n: 5 }];
  assert.deepEqual(
    rowsOf(lines, (line) => line.set).map((row) => row.map((line) => line.n)),
    [[1], [2, 4], [3], [5]],
  );
});

test("contents are worded by what is counted", () => {
  assert.equal(
    describeContents([
      { name: "Golden Pillar", quantity: 8, rateType: "Qty" },
      { name: "Carpet", quantity: 120, rateType: "SqFt" },
      { name: "Drape", quantity: 40, rateType: "RFT" },
    ]),
    "8 × Golden Pillar, 120 sq ft Carpet, 40 running ft Drape",
  );
});

test("the row's total and rate for one set a day, to the paisa", () => {
  assert.deepEqual(setFigures([4432, 4000], 2, 2), { total: 8432, ratePerSetDay: 2108 });
  assert.deepEqual(setFigures([0.1, 0.2], 1, 1), { total: 0.3, ratePerSetDay: 0.3 });
  assert.deepEqual([1, 2].map(setsLabel), ["1 set", "2 sets"]);
});

test("a set is only as available as its worst item, which is named", () => {
  const part = (name, status, needed = 8, free = 8) => ({ name, status, needed, free });
  assert.deepEqual(setStockStatus([part("Pillar", "AVAILABLE"), part("Stage", "AVAILABLE")]), { status: "AVAILABLE", short: [] });
  assert.deepEqual(setStockStatus([part("Pillar", "PARTIAL", 8, 5), part("Stage", "AVAILABLE")]), {
    status: "PARTIAL",
    short: [{ name: "Pillar", missing: 3, free: 5 }],
  });
  const worst = setStockStatus([part("Pillar", "PARTIAL", 8, 5), part("Stage", "UNAVAILABLE", 2, 0)]);
  assert.equal(worst.status, "UNAVAILABLE");
  assert.deepEqual(worst.short.map((s) => s.name), ["Pillar", "Stage"]);
  assert.equal(setStockStatus([part("Pillar", "NO_DATE"), part("Stage", "AVAILABLE")]).status, "NO_DATE");
});
