// Run with `npm test`. Node's own test runner reads the TypeScript module directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSpec, feetText, fieldsFor, profileLabel } from "./items.ts";

const draft = (over) => ({
  itemType: "BEAM", heightFt: "", lengthFt: "", widthFt: "", profile: "", interlocking: true,
  legsEach: "", hframesEach: "", diameterFt: "", arcsPerCircle: "", ...over,
});

test("each type asks only for its own sizes", () => {
  assert.deepEqual(fieldsFor("PILLAR", true), ["heightFt"]);
  assert.deepEqual(fieldsFor("BEAM", true), ["lengthFt"]);
  assert.deepEqual(fieldsFor("PLATFORM", true), ["lengthFt", "widthFt", "interlocking"]);
  assert.deepEqual(fieldsFor("PLATFORM", false), ["lengthFt", "widthFt", "interlocking", "legsEach", "hframesEach"]);
  assert.deepEqual(fieldsFor("TRUSS", true), ["profile", "lengthFt"]);
  assert.deepEqual(fieldsFor("TRUSS_ARC", true), ["profile", "diameterFt", "arcsPerCircle"]);
});

test("a body carries only what the type uses", () => {
  assert.deepEqual(buildSpec(draft({ itemType: "PILLAR", heightFt: "12", lengthFt: "20" })), { body: { itemType: "PILLAR", heightFt: 12 } });
  assert.deepEqual(buildSpec(draft({ itemType: "PLATFORM", lengthFt: "8", widthFt: "4", interlocking: false, legsEach: "6" })), {
    body: { itemType: "PLATFORM", lengthFt: 8, widthFt: 4, interlocking: false, legsEach: 6 },
  });
  assert.deepEqual(buildSpec(draft({ itemType: "TRUSS", profile: "12X12", lengthFt: "2.5" })), {
    body: { itemType: "TRUSS", profile: "12X12", lengthFt: 2.5 },
  });
});

test("a barricade without a length is as long as its product, which the server reads", () => {
  assert.deepEqual(buildSpec(draft({ itemType: "BARRICADE" })), { body: { itemType: "BARRICADE" } });
  assert.deepEqual(buildSpec(draft({ itemType: "BARRICADE", lengthFt: "10" })), { body: { itemType: "BARRICADE", lengthFt: 10 } });
  assert.ok(buildSpec(draft({ itemType: "BARRICADE", lengthFt: "0" })).errors.lengthFt);
});

test("fabric has no size to give", () => {
  assert.deepEqual(buildSpec(draft({ itemType: "FABRIC", heightFt: "12" })), { body: { itemType: "FABRIC" } });
});

test("missing or wrong sizes are named by field", () => {
  assert.deepEqual(Object.keys(buildSpec(draft({ itemType: "BEAM" })).errors), ["lengthFt"]);
  assert.ok(buildSpec(draft({ itemType: "BEAM", lengthFt: "0" })).errors.lengthFt);
  assert.ok(buildSpec(draft({ itemType: "BEAM", lengthFt: "501" })).errors.lengthFt);
  assert.ok(buildSpec(draft({ itemType: "LEG", heightFt: "2.555" })).errors.heightFt);
  assert.ok(buildSpec(draft({ itemType: "TRUSS", profile: "12X12", lengthFt: "7.3" })).errors.lengthFt);
  assert.ok(buildSpec(draft({ itemType: "TRUSS", lengthFt: "5" })).errors.profile);
  assert.ok(buildSpec(draft({ itemType: "PLATFORM", lengthFt: "4", widthFt: "8" })).errors.widthFt);
  assert.ok(buildSpec(draft({ itemType: "PLATFORM", lengthFt: "8", widthFt: "4", interlocking: false })).errors.legsEach);
  assert.ok(buildSpec(draft({ itemType: "TRUSS_ARC", profile: "9X9", diameterFt: "8" })).errors.arcsPerCircle);
});

test("numbers read as the team writes them", () => {
  assert.equal(feetText(2.5), "2.5");
  assert.equal(feetText(20.0), "20");
  assert.equal(feetText(null), "");
  assert.equal(profileLabel("12X12"), "12×12 in");
});
