import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizeOrgNumber } from "./orgNumber.ts";
import { classifyTedOutcome, normalizeTenderName } from "./tedOutcome.ts";

const FIXTURES = JSON.parse(
  readFileSync(new URL("./__fixtures__/ted-tilldelningar.json", import.meta.url), "utf8"),
) as Record<string, Record<string, unknown>>;

const org = (raw: string) => normalizeOrgNumber(raw)!;

test("683787-2026: står i winner-identifier men förlorade", () => {
  const notice = FIXTURES["683787-2026"];

  // De tre som står i winner-name vann.
  assert.equal(classifyTedOutcome(notice, org("559164-6814")), "WON"); // Hörnhems
  assert.equal(classifyTedOutcome(notice, org("556697-9281")), "WON"); // Nya Eriksbo
  // Stångby, Trädgårdsgrossisten och Tönnersjö står i winner-identifier —
  // det gamla "vann"-villkoret — men fick ingen del.
  for (const loser of ["556197-5714", "556395-3016", "556242-5883"]) {
    assert.ok(
      (FIXTURES["683787-2026"]["winner-identifier"] as string[]).includes(loser),
    );
    assert.equal(classifyTedOutcome(notice, org(loser)), "LOST", loser);
  }
  // Verver Export (utländskt id) vann också — men vi klassar bara svenska
  // org.nr, så den prövas inte här.
  // Lambes trading och Nya Rutbo lade anbud utan att stå i winner-identifier.
  assert.equal(classifyTedOutcome(notice, org("556535-4791")), "LOST");
  assert.equal(classifyTedOutcome(notice, org("556641-5567")), "LOST");
});

test("675216-2026: ensam anbudsgivare och vinnare", () => {
  assert.equal(classifyTedOutcome(FIXTURES["675216-2026"], org("5563929578")), "WON");
});

test("675144-2026: avbruten (ingen del tilldelad) är okänt, inte förlorat", () => {
  assert.equal(classifyTedOutcome(FIXTURES["675144-2026"], org("556241-4366")), "UNKNOWN");
});

test("bolag som inte finns bland anbudsgivarna är okänt", () => {
  assert.equal(classifyTedOutcome(FIXTURES["683787-2026"], org("556000-9994")), "UNKNOWN");
});

test("listor som inte går att para ihop ger okänt", () => {
  const notice = {
    "organisation-identifier-tenderer": ["5565415097", "5565490876"],
    "organisation-name-tenderer": { swe: ["LP Bygg AB"] },
    "winner-name": { swe: ["LP Bygg AB"] },
    "winner-selection-status": ["selec-w"],
  };

  assert.equal(classifyTedOutcome(notice, org("5565415097")), "UNKNOWN");
  assert.equal(classifyTedOutcome({}, org("5565415097")), "UNKNOWN");
});

test("två anbudsgivare med samma namn kan inte skiljas åt", () => {
  const notice = {
    "organisation-identifier-tenderer": ["5565415097", "5565490876"],
    "organisation-name-tenderer": ["Bygg AB", "Bygg Aktiebolag"],
    "winner-name": ["Bygg AB"],
    "winner-selection-status": ["selec-w"],
  };

  assert.equal(classifyTedOutcome(notice, org("5565415097")), "UNKNOWN");
});

test("bolagsform och skrivsätt påverkar inte namnjämförelsen", () => {
  assert.equal(
    normalizeTenderName("Tönnersjö Plantskola Aktiebolag"),
    normalizeTenderName("tönnersjö plantskola AB"),
  );
  assert.notEqual(normalizeTenderName("Nya Eriksbo plantskola AB"), normalizeTenderName("Eriksbo AB"));
});
