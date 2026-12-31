// Run with `npm test`. Node's own test runner reads the TypeScript module directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CALCULATORS, lastDay, lineChangeText, matchesLine, sharedLines, missingSides, outsideText, startingRun, presetDraft, presetSettings, presetSummary, dayLabel, isFeet, mandapGeometry, panellingGeometry, parsePositions, platformSummary, rangeLabel, stageGeometry, stockTotals, suggestionsIn, trussGeometry } from "./calcs.ts";

test("suggestions are read from a refusal's body, and nothing else is taken for one", () => {
  const body = { detail: "does not fit", suggestions: [{ lengthFt: 45, widthFt: 100, label: "45 × 100 ft" }, { bad: 1 }] };
  assert.deepEqual(suggestionsIn(body), [{ lengthFt: 45, widthFt: 100, label: "45 × 100 ft" }]);
  assert.deepEqual(suggestionsIn({}), []);
  assert.deepEqual(suggestionsIn(undefined), []);
});

test("days read as calendar days", () => {
  assert.equal(dayLabel("2027-03-12"), "12 Mar 2027");
  assert.equal(rangeLabel("2027-03-12", "2027-03-12"), "12 Mar 2027");
  assert.equal(rangeLabel("2027-03-12", "2027-03-14"), "12 Mar 2027 to 14 Mar 2027");
  assert.equal(dayLabel(null), "");
});

test("feet must be a positive number with at most two decimals", () => {
  assert.ok(isFeet("60"));
  assert.ok(isFeet("60.5"));
  assert.ok(!isFeet("0"));
  assert.ok(!isFeet("60.555"));
  assert.ok(!isFeet("abc"));
});

test("a 4 × 6 bay mandap draws 35 pillars, 20 of them at the edge, and 12 beam lines", () => {
  const g = mandapGeometry(4, 6, 15, 20, { width: 320, height: 240, pad: 20 });
  assert.equal(g.pillars.length, 35);
  assert.equal(g.pillars.filter((p) => p.edge).length, 20);
  assert.equal(g.beams.length, 7 + 5);
  assert.ok(g.frame.width <= 280.001 && g.frame.height <= 200.001);
  // To scale: 60 ft across and 120 ft down keep their 1 : 2 proportion.
  assert.ok(Math.abs(g.frame.height / g.frame.width - 2) < 1e-9);
});

test("stock totals add up every column", () => {
  assert.deepEqual(
    stockTotals([
      { required: 35, fromSelectedWarehouse: 30, fromOtherWarehouses: 0, toOutsource: 5 },
      { required: 30, fromSelectedWarehouse: 20, fromOtherWarehouses: 5, toOutsource: 5 },
    ]),
    { required: 65, selected: 50, others: 5, outside: 10 },
  );
});

test("a 4 × 20 stage draws its three platforms to scale and 12 shared legs", () => {
  const tiles = [
    { x: 0, y: 0, alongLength: 4, alongWidth: 8, size: "4x8" },
    { x: 0, y: 8, alongLength: 4, alongWidth: 8, size: "4x8" },
    { x: 0, y: 16, alongLength: 4, alongWidth: 4, size: "4x4" },
  ];
  const g = stageGeometry(tiles, 4, 20, { alongLength: 4, alongWidth: 4 }, { width: 300, height: 220, pad: 20 });
  assert.equal(g.rects.length, 3);
  assert.equal(g.supports.length, 12);
  assert.ok(Math.abs(g.rects[0].height / g.rects[2].height - 2) < 1e-9, "a 4x8 is twice as long as a 4x4");
  assert.equal(stageGeometry(tiles, 4, 20, { alongLength: 0, alongWidth: 0 }, { width: 300, height: 220, pad: 20 }).supports.length, 0);
});

test("platform counts read as people write sizes", () => {
  assert.equal(platformSummary({ "4x8": 27, "4x4": 3 }), "27 of 4 × 8 · 3 of 4 × 4");
});

test("90 ft of panelling: five 20 ft beams overlapping 2.5 ft end exactly at the run, seven pillars ends included", () => {
  const g = panellingGeometry(90, [20, 20, 20, 20, 20], 2.5, 7, { width: 400, height: 120, pad: 20 });
  assert.equal(g.bars.length, 5);
  const last = g.bars[4];
  assert.ok(Math.abs(last.x + last.width - (20 + g.run.width)) < 1e-9, "the last beam ends at the end of the run");
  assert.equal(g.posts.length, 7);
  assert.ok(Math.abs(g.posts[6].x - (20 + g.run.width)) < 1e-9, "the last pillar stands at the end");
  assert.notEqual(g.bars[0].y, g.bars[1].y, "neighbours sit at different heights so the joint shows");
});

test("a standard truss has a pillar at every support point; a Lehariya one round the edge, with its centre box", () => {
  const box = { width: 300, height: 200, pad: 10 };
  const standard = trussGeometry([0, 30, 60], [0, 30], false, { kind: "NONE" }, box);
  assert.equal(standard.pillars.length, 6);
  assert.equal(standard.runs.length, 2 + 3);
  assert.equal(standard.centreBox, null);
  const lehariya = trussGeometry([0, 30, 60, 90, 120], [0, 30, 60, 90, 120], true, { kind: "BOX", lengthFt: 15, widthFt: 15 }, box);
  assert.equal(lehariya.pillars.length, 16, "2 × 5 + 2 × 5 − 4");
  assert.equal(lehariya.runs.length, 4);
  assert.ok(lehariya.centreBox && Math.abs(lehariya.centreBox.width - lehariya.frame.width / 8) < 1e-9);
});

test("support positions are feet from one end; empty means even", () => {
  assert.deepEqual(parsePositions(""), {});
  assert.deepEqual(parsePositions("0, 25, 60"), { positions: [0, 25, 60] });
  assert.deepEqual(parsePositions("0 25.5 60"), { positions: [0, 25.5, 60] });
  assert.ok(parsePositions("0, x, 60").error);
  assert.ok(parsePositions("60").error);
  assert.ok(CALCULATORS.every((c) => c.ready));
});

test("a product's calculator settings: own fields only, a size only for a variant, one line to show it", () => {
  const mandap = presetDraft("PLAIN_MANDAP");
  mandap.size.lengthFt = "60";
  assert.deepEqual(presetSettings(mandap, false), { settings: { grid: "15x15", grouted: true } }, "the product's size is read");
  assert.deepEqual(presetSettings({ ...mandap, size: { lengthFt: "36", widthFt: "", pillarHeightFt: "12.5" } }, true), {
    errors: { pillarHeightFt: "Whole feet, more than 0" },
  });
  const truss = { ...presetDraft("TRUSS"), style: "STANDARD", centre: "BOX", boxLengthFt: "15" };
  assert.deepEqual(presetSettings(truss, false), { settings: { style: "STANDARD", profile: "12X12" } }, "a centre only for Lehariya");
  const saved = presetDraft("PANELLING", { beams: "20", pillarCount: 7 });
  assert.equal(saved.pillarsBy, "count");
  assert.deepEqual(presetSettings(saved, false), { settings: { beams: "20", pillarCount: 7 } });

  assert.equal(presetSummary("PLAIN_MANDAP", { lengthFt: 60, widthFt: 120, pillarHeightFt: 12, grid: "15x20", grouted: true }),
    "60 × 120 ft, 15 × 20 ft grid, 12 ft pillars");
  assert.equal(presetSummary("STAGE", { heightFt: 3, interlocking: true, support: "LEGS" }), "? × ? ft, 3 ft high, interlocking, on legs");
  assert.equal(missingSides("STAGE", ["lengthFt", "widthFt"]), "length and width");
  assert.equal(missingSides("PANELLING", ["pillarHeightFt"]), "height");

  assert.deepEqual(presetSettings(presetDraft("PANELLING"), false), { settings: { beams: "BOTH", spacingFt: 15 } }, "a new one starts at 15 ft");
  assert.deepEqual(presetSettings(presetDraft("PANELLING", { beams: "20" }), false), { settings: { beams: "20" } }, "a saved one keeps what it has");
  assert.equal(presetSummary("PANELLING", { pillarHeightFt: 12, beams: "20", spacingFt: 15 }),
    "running feet from the quotation line, 12 ft pillars, 20 ft beams, pillars every 15 ft");
  assert.match(presetSummary("PANELLING", { pillarHeightFt: 12, beams: "20" }, ["runFt"]), /^\? ft run, 12 ft pillars/);

  assert.deepEqual(presetSettings(presetDraft("BARRICADE"), false), { settings: {} }, "a barricade has only its length, the product's own");
  assert.deepEqual(presetSettings({ ...presetDraft("BARRICADE"), size: { lengthFt: "8" } }, true), { settings: { lengthFt: 8 } });
  assert.equal(presetSummary("BARRICADE", { lengthFt: 10 }), "10 ft each, running feet from the quotation line");
  assert.equal(missingSides("BARRICADE", ["lengthFt"]), "length");
});

test("a saved calculation belongs to its quotation line by product, variant and function; the line's last day", () => {
  const calc = { lineProductId: 63, lineVariantId: 63, lineFunction: "Wedding" };
  assert.ok(matchesLine(calc, { productId: "63", variantId: "", functionName: "Wedding" }), "no variant chosen on the form");
  assert.ok(matchesLine(calc, { productId: "63", variantId: "63", functionName: " Wedding " }));
  assert.ok(!matchesLine(calc, { productId: "63", variantId: "64", functionName: "Wedding" }));
  assert.ok(!matchesLine(calc, { productId: "63", functionName: "Reception" }));
  assert.ok(!matchesLine({ lineProductId: null }, { productId: "63" }), "a calculation not made from a line");
  assert.equal(lastDay("2027-02-27", 3), "2027-03-01");
  assert.equal(lastDay("2027-02-27", 1), "2027-02-27");
});

test("what moved on a calculation's quotation line, in words", () => {
  assert.equal(lineChangeText({ gone: true }), "its quotation line is no longer on the quotation");
  assert.equal(lineChangeText({ gone: false, units: 3 }), "the line is for 3 now");
  assert.equal(lineChangeText({ gone: false, feet: 125 }), "the line is for 125 ft now");
  assert.match(lineChangeText({ gone: false, start: "2027-03-05", end: "2027-03-07", units: 3 }), /^the line's days are now .+, and it is for 3 now$/);
});

test("lines of the same product, variant and function share one calculation: quantities add up, the longest hire", () => {
  const lines = [
    { productId: "63", variantId: "", functionName: "Wedding", quantity: "2", rentalDays: "1" },
    { productId: "63", variantId: "", functionName: " Wedding ", quantity: 3, rentalDays: 2 },
    { productId: "63", variantId: "", functionName: "Reception", quantity: 5, rentalDays: 1 },
    { productId: "64", variantId: "", functionName: "Wedding", quantity: 7, rentalDays: 4 },
  ];
  const of = { productId: "63", variantId: "", functionName: "Wedding" };
  assert.deepEqual(sharedLines(lines, of, true), { count: 2, units: 5, total: 5, rentalDays: 2 });
  assert.deepEqual(sharedLines(lines, of, false), { count: 2, units: 1, total: 5, rentalDays: 2 }, "running feet add up too");
});

test("a panelling starts from the line's feet, and staff's own length stays until the line asks for other feet", () => {
  assert.equal(startingRun("PANELLING", { spacingFt: 15 }, 90, false), 90);
  assert.equal(startingRun("PANELLING", { runFt: 95, lineFt: 90 }, 90, true), 95, "the line is as it was: keep the staff's length");
  assert.equal(startingRun("PANELLING", { runFt: 95, lineFt: 90 }, 120, true), 120, "the line changed");
  assert.equal(startingRun("PANELLING", { runFt: 95 }, 90, true), 90, "saved before the line's feet were kept");
  assert.equal(startingRun("PANELLING", { runFt: 30 }, undefined, false), 30, "priced by the piece: the product's length");
  assert.equal(startingRun("BARRICADE", { runFt: 100 }, 120, true), 120);
});

test("fabric is in feet: it is shown beside the pieces, never added to them", () => {
  const line = (itemType, required, toOutsource) => ({ itemType, required, fromSelectedWarehouse: required - toOutsource, fromOtherWarehouses: 0, toOutsource });
  assert.deepEqual(stockTotals([line("PILLAR", 7, 0), line("BEAM", 5, 2), line("FABRIC", 90, 30)]), { required: 12, selected: 10, others: 0, outside: 2 });
  assert.equal(outsideText({ toOutsource: 2, fabricToOutsource: 30 }), "2 pieces and 30 ft of fabric");
  assert.equal(outsideText({ toOutsource: 1, fabricToOutsource: 30 }), "1 piece and 30 ft of fabric");
  assert.equal(outsideText({ toOutsource: 3 }), "3");
  assert.equal(outsideText({ toOutsource: 0, fabricToOutsource: 30 }), "30 ft of fabric");
  assert.equal(outsideText({ toOutsource: 0, fabricToOutsource: 0 }), "");
});
