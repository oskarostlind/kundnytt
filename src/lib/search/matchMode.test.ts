import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MATCH_MODE, isMatchMode, parseMatchMode } from "./matchMode.ts";

test("kända värden känns igen", () => {
  assert.equal(isMatchMode("BRED"), true);
  assert.equal(isMatchMode("SKARPT"), true);
  assert.equal(isMatchMode("bred"), false);
  assert.equal(isMatchMode("HÄRLIGT"), false);
  assert.equal(isMatchMode(undefined), false);
});

test("skräp från ett formulär blir förvalet, inte ett undantag", () => {
  assert.equal(parseMatchMode("HÄRLIGT"), DEFAULT_MATCH_MODE);
  assert.equal(parseMatchMode(undefined), DEFAULT_MATCH_MODE);
  assert.equal(parseMatchMode("SKARPT"), "SKARPT");
});
