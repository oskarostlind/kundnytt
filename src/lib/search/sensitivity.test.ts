import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SENSITIVITY,
  parseSensitivityLevel,
  resolveSensitivity,
} from "./sensitivity.ts";

test("bolagets egen nivå vinner över kontots förval", () => {
  assert.equal(resolveSensitivity("OPEN", "STRICT"), "OPEN");
});

test("utan egen nivå gäller kontots förval", () => {
  // Hela poängen med att bolagsnivån är nullbar: ett bolag som aldrig ställts
  // in ska följa med när förvalet ändras.
  assert.equal(resolveSensitivity(null, "STRICT"), "STRICT");
});

test("saknas båda faller vi tillbaka på förvalet", () => {
  assert.equal(resolveSensitivity(null, null), DEFAULT_SENSITIVITY);
});

test("skräp från ett formulär blir förvalet, inte ett undantag", () => {
  // En trasig POST ska inte kunna slå ut inställningssidan.
  assert.equal(parseSensitivityLevel("HÄRLIGT"), DEFAULT_SENSITIVITY);
  assert.equal(parseSensitivityLevel(undefined), DEFAULT_SENSITIVITY);
  assert.equal(parseSensitivityLevel("STRICT"), "STRICT");
});
