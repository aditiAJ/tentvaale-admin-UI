// Run with `npm test`. Node's own test runner reads the TypeScript module directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  QUOTE_MAX_COUNT,
  QUOTE_MAX_LENGTH,
  capacityLabel,
  isDuplicateQuote,
  normaliseQuote,
  quoteKey,
  remainingQuotes,
} from "./loadingQuotes.ts";

test("the limits match the server's", () => {
  assert.equal(QUOTE_MAX_LENGTH, 200);
  assert.equal(QUOTE_MAX_COUNT, 100);
});

test("a quote is trimmed and its white space tidied, as the server stores it", () => {
  assert.equal(normaliseQuote("  Plan   well,\tcelebrate \n better.  "), "Plan well, celebrate better.");
  assert.equal(normaliseQuote("   "), "");
  assert.equal(normaliseQuote("One."), "One.");
});

test("two quotes are the same when only case or spacing differs", () => {
  assert.equal(quoteKey("  Dream   BIG "), quoteKey("dream big"));
  assert.notEqual(quoteKey("dream big"), quoteKey("dream bigger"));
});

test("a duplicate is another quote with the same words, never the quote itself", () => {
  const others = [
    { id: 1, text: "Dream big." },
    { id: 2, text: "Every detail matters." },
  ];
  assert.equal(isDuplicateQuote("dream   BIG.", others), true);
  assert.equal(isDuplicateQuote("Something new.", others), false);
  assert.equal(isDuplicateQuote("Dream big.", others, 1), false, "editing a quote keeps its own words");
  assert.equal(isDuplicateQuote("Dream big.", others, 2), true, "but not another quote's");
  assert.equal(isDuplicateQuote("   ", others), false, "an empty quote is a different problem");
});

test("the count against the limit, and what room is left", () => {
  assert.equal(capacityLabel(12, 100), "12 / 100");
  assert.equal(remainingQuotes(12, 100), 88);
  assert.equal(remainingQuotes(100, 100), 0);
  assert.equal(remainingQuotes(101, 100), 0);
});
