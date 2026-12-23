import assert from "node:assert/strict";
import { test } from "node:test";
import { antalOrd, lankmal, renText, svensktDatum } from "./text.ts";

test("renText tar bort fetstil och länkmarkering men behåller texten", () => {
  assert.equal(
    renText("Prova **14 dagar** — se [villkoren](/villkor)."),
    "Prova 14 dagar — se villkoren.",
  );
});

test("renText lämnar vanlig text och otillåtna länkar som text", () => {
  assert.equal(renText("Ingen markering här."), "Ingen markering här.");
  assert.equal(renText("[klicka](javascript:x)"), "klicka");
});

test("lankmal plockar ut länkmålen i ordning", () => {
  assert.deepEqual(
    lankmal("Se [priser](/priser) och [Google](https://www.google.se)."),
    ["/priser", "https://www.google.se"],
  );
  assert.deepEqual(lankmal("Ingen länk."), []);
});

test("antalOrd räknar ord i den rena texten, inte tankstreck", () => {
  assert.equal(antalOrd("Kundnytt **mejlar** dig — varje [morgon](/)."), 5);
});

test("svensktDatum skriver datumet på svenska och avvisar skräp", () => {
  assert.equal(svensktDatum("2026-12-01"), "1 december 2026");
  assert.equal(svensktDatum("inte ett datum"), null);
});
