import assert from "node:assert/strict";
import test from "node:test";

import {
  buildFilterOptions,
  filterCompanies,
  hasActiveFilters,
  MISSING,
  parseCompanyFilters,
  serializeCompanyFilters,
  type CompanyFilterRow,
} from "./companyFilters.ts";

function row(
  name: string,
  municipality: string | null,
  county: string | null,
  industry: string | null,
  flags: Partial<CompanyFilterRow["flags"]> = {},
  orgNumber: string | null = null,
): CompanyFilterRow {
  return {
    name,
    orgNumber,
    municipality,
    county,
    industry,
    place: null,
    flags: {
      nyheter: false,
      rekryterar: false,
      upphandling: false,
      vunnit: false,
      forlorat: false,
      ...flags,
    },
  };
}

const ROWS = [
  row("AX Bolagen AB", "Skövde", "Västra Götalands län", "Avfallshantering", { nyheter: true, rekryterar: true }, "5567000004"),
  row("Ekens Byggnadsfirma AB", "Hagfors", "Värmlands län", "Byggverksamhet", { nyheter: true }),
  row("Älvsbyns Hus AB", "Älvsbyn", "Norrbottens län", "Byggverksamhet", { rekryterar: true }),
  row("Luleå Energi AB", "Luleå", "Norrbottens län", null, { upphandling: true, vunnit: true }),
  row("Piteå Plåt AB", "Piteå", "Norrbottens län", null, { upphandling: true, forlorat: true }),
  row("Gammal Rad AB", "Piteå", "Norrbottens län", null, { upphandling: true }),
  row("Okänt Bolag AB", null, null, null),
];

test("menyerna listar bara förekommande värden, med antal, A–Ö och Saknas sist", () => {
  const options = buildFilterOptions(ROWS);

  assert.deepEqual(
    options.kommuner.map((option) => [option.label, option.count]),
    [["Hagfors", 1], ["Luleå", 1], ["Piteå", 2], ["Skövde", 1], ["Älvsbyn", 1], ["Saknas", 1]],
  );
  assert.deepEqual(options.lan.map((option) => [option.label, option.count]), [
    ["Norrbottens län", 4],
    ["Värmlands län", 1],
    ["Västra Götalands län", 1],
    ["Saknas", 1],
  ]);
  assert.deepEqual(options.branscher.map((option) => option.label), [
    "Avfallshantering",
    "Byggverksamhet",
    "Saknas",
  ]);
  assert.deepEqual(options.visa, {
    nyheter: 2,
    rekryterar: 2,
    upphandling: 3,
    vunnit: 1,
    forlorat: 1,
  });
});

test("en meny utan ett enda värde försvinner", () => {
  assert.deepEqual(buildFilterOptions([row("A AB", null, null, null)]).lan, []);
});

test("filtren kombineras med OCH", () => {
  const result = filterCompanies(ROWS, {
    ...parseCompanyFilters({ lan: "Norrbottens län", visa: "rekryterar" }),
  });

  assert.deepEqual(result.map((r) => r.name), ["Älvsbyns Hus AB"]);
  assert.deepEqual(
    filterCompanies(ROWS, parseCompanyFilters({ bransch: "Byggverksamhet", q: "hag" })).map(
      (r) => r.name,
    ),
    ["Ekens Byggnadsfirma AB"],
  );
});

test("vunnit och förlorat skiljs åt; äldre rader utan utfall bara under Upphandling", () => {
  const names = (visa: string) =>
    filterCompanies(ROWS, parseCompanyFilters({ visa })).map((r) => r.name);

  assert.deepEqual(names("vunnit"), ["Luleå Energi AB"]);
  assert.deepEqual(names("forlorat"), ["Piteå Plåt AB"]);
  assert.deepEqual(names("upphandling"), ["Luleå Energi AB", "Piteå Plåt AB", "Gammal Rad AB"]);
});

test("Saknas hittar bolagen utan värde", () => {
  assert.deepEqual(
    filterCompanies(ROWS, parseCompanyFilters({ kommun: MISSING })).map((r) => r.name),
    ["Okänt Bolag AB"],
  );
});

test("fritexten matchar namn, kommun, län och org.nr", () => {
  const names = (q: string) =>
    filterCompanies(ROWS, parseCompanyFilters({ q })).map((r) => r.name);

  assert.deepEqual(names("ekens"), ["Ekens Byggnadsfirma AB"]);
  assert.deepEqual(names("skövde"), ["AX Bolagen AB"]);
  assert.deepEqual(names("norrbotten"), [
    "Älvsbyns Hus AB",
    "Luleå Energi AB",
    "Piteå Plåt AB",
    "Gammal Rad AB",
  ]);
  assert.deepEqual(names("556700-0004"), ["AX Bolagen AB"]);
  // En siffra i ett namn är inte en nummersökning.
  assert.deepEqual(names("Bygg 2"), []);
});

test("adressen läses och skrivs symmetriskt", () => {
  const filters = parseCompanyFilters(
    new URLSearchParams("q=bygg&kommun=Lule%C3%A5&visa=upphandling,okant,nyheter"),
  );

  assert.deepEqual(filters.visa, ["nyheter", "upphandling"]);
  assert.equal(
    serializeCompanyFilters(filters),
    "q=bygg&kommun=Lule%C3%A5&visa=nyheter%2Cupphandling",
  );
  assert.deepEqual(parseCompanyFilters(new URLSearchParams(serializeCompanyFilters(filters))), filters);
  assert.equal(hasActiveFilters(parseCompanyFilters({})), false);
  assert.equal(hasActiveFilters(filters), true);
});
