import assert from "node:assert/strict";
import { test } from "node:test";
import { dayTotal, groupBySection, orderBySection, sectionSuggestions } from "./bundles.ts";

test("lines are saved section by section, then those in none, keeping duplicates", () => {
  const lines = [
    { id: "loose", sectionKey: "" },
    { id: "booth-light", sectionKey: "b" },
    { id: "gate-light", sectionKey: "a" },
    { id: "gate-light-again", sectionKey: "a" },
    { id: "unnamed", sectionKey: "c" },
  ];
  const sections = [
    { key: "a", name: " Entry Gate " },
    { key: "b", name: "Photo Booth" },
    { key: "c", name: "  " },
  ];
  assert.deepEqual(
    orderBySection(lines, sections).map((line) => [line.id, line.sectionName]),
    [
      ["gate-light", "Entry Gate"],
      ["gate-light-again", "Entry Gate"],
      ["booth-light", "Photo Booth"],
      ["unnamed", undefined],
      ["loose", undefined],
    ],
  );
});

test("saved lines group under their section, with lines in none last", () => {
  const groups = groupBySection([
    { id: 1, sectionName: null },
    { id: 2, sectionName: "Seating" },
    { id: 3, sectionName: "Entry Gate" },
    { id: 4, sectionName: "Seating" },
  ]);
  assert.deepEqual(
    groups.map((group) => [group.name, group.lines.map((line) => line.id)]),
    [
      ["Seating", [2, 4]],
      ["Entry Gate", [3]],
      [null, [1]],
    ],
  );
  assert.deepEqual(groupBySection([]), []);
});

test("suggestions add custom names used elsewhere and drop what the form has", () => {
  const suggestions = sectionSuggestions(["Mandap", "mandap", "entry gate", ""], ["Seating"]);
  assert.ok(suggestions.includes("Entry Gate"));
  assert.ok(!suggestions.includes("Seating"));
  assert.deepEqual(suggestions.filter((name) => name.toLowerCase() === "mandap"), ["Mandap"]);
  assert.equal(suggestions.filter((name) => name.toLowerCase() === "entry gate").length, 1);
});

test("the form's one-day sum adds rate times quantity, and gives up when a rate is unknown", () => {
  const rate = (amount) => ({ amount, currency: "INR" });
  assert.deepEqual(
    dayTotal([
      { rate: rate("0.1"), quantity: "3" },
      { rate: rate(15), quantity: "1000" },
      { rate: rate(36), quantity: "" },
    ]),
    { amount: 15000.3, currency: "INR" },
  );
  assert.equal(dayTotal([]), null);
  assert.equal(dayTotal([{ rate: rate(1), quantity: "1" }, { rate: undefined, quantity: "1" }]), null);
});
