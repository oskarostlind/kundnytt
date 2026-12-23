import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildImportPreview,
  guessNameColumn,
  type ExistingCompany,
} from "./buildImportPreview.ts";

const HEADER = ["Kundnr", "Företagsnamn", "Ort"];

function preview(
  dataRows: string[][],
  existingNames: string[] = [],
  columnIndex = 1,
) {
  return buildImportPreview({
    rows: [HEADER, ...dataRows],
    columnIndex,
    hasHeaderRow: true,
    existing: existingNames.map((name) => ({ name, orgNumber: null })),
  });
}

/** Rubrik och rader med en nummerkolumn — org.nr sist. */
const ORG_HEADER = ["Kundnr", "Företagsnamn", "Organisationsnummer"];

function orgPreview(dataRows: string[][], existing: ExistingCompany[] = []) {
  return buildImportPreview({
    rows: [ORG_HEADER, ...dataRows],
    columnIndex: 1,
    orgNumberColumnIndex: 2,
    hasHeaderRow: true,
    existing,
  });
}

test("bolagsform gör inte samma bolag till två bevakningar", () => {
  const result = preview([
    ["1", "Bergas i Ljusdal AB", "Ljusdal"],
    ["2", "Bergas i Ljusdal", "Ljusdal"],
  ]);

  assert.equal(result.counts.ok, 1);
  assert.equal(result.counts["duplicate-in-file"], 1);
});

test("bolag som redan bevakas flaggas mot portföljen", () => {
  const result = preview([["1", "Ericsson AB", "Stockholm"]], ["Ericsson"]);

  assert.equal(result.rows[0].status, "already-watched");
  assert.equal(result.counts.ok, 0);
});

test("radnumret pekar på raden användaren ser i Excel", () => {
  // Rubriken är rad 1, så första dataraden är rad 2. Ett avstämningsfel här
  // gör felrapporten obrukbar på en fil med 150 rader.
  const result = preview([
    ["1", "Bergas i Ljusdal AB", "Ljusdal"],
    ["2", "", ""],
  ]);

  assert.equal(result.rows[0].lineNumber, 2);
  assert.equal(result.rows[1].lineNumber, 3);
});

test("summeringsrader och inklistrade rubriker blir inte bevakningar", () => {
  const result = preview([
    ["1", "Bergas i Ljusdal AB", "Ljusdal"],
    ["", "Företagsnamn", ""],
    ["", "Summa", ""],
    ["", "-", ""],
  ]);

  assert.equal(result.counts.ok, 1);
  assert.equal(result.counts.implausible, 3);
});

test("förhandsgranskningen rapporterar per rad med skäl", () => {
  const result = preview([["1", "", ""]]);

  assert.equal(result.rows[0].status, "empty");
  assert.match(result.rows[0].reason, /Tom cell/);
});

test("städning av citat och hårda mellanslag ändrar inte namnet i sak", () => {
  const result = preview([["1", '  "Bergas  i Ljusdal AB"  ', ""]]);

  assert.equal(result.rows[0].name, "Bergas i Ljusdal AB");
  assert.equal(result.rows[0].status, "ok");
});

/**
 * Organisationsnumret ur filen.
 */

test("numret ur filen följer med raden", () => {
  const result = orgPreview([["1", "Alvora Sverige AB", "556000-9994"]]);

  assert.equal(result.rows[0].status, "ok");
  assert.equal(result.rows[0].orgNumber, "5560009994");
  assert.equal(result.rows[0].orgNumberNote, null);
  assert.equal(result.orgNumberCount, 1);
});

test("sekelprefix och bindestreck är samma nummer", () => {
  const result = orgPreview([
    ["1", "Alvora Sverige AB", "165560009994"],
    ["2", "Norcon Nordic AB", "5564056835"],
  ]);

  assert.equal(result.rows[0].orgNumber, "5560009994");
  assert.equal(result.rows[1].orgNumber, "5564056835");
});

test("ett trasigt nummer stoppar aldrig bolaget", () => {
  const result = orgPreview([["1", "Bergas i Ljusdal AB", "1234567890"]]);

  assert.equal(result.rows[0].status, "ok");
  assert.equal(result.rows[0].orgNumber, null);
  assert.match(result.rows[0].orgNumberNote ?? "", /går inte att läsa/);
  assert.equal(result.counts.ok, 1);
});

test("tom nummercell ger varken nummer eller anmärkning", () => {
  const result = orgPreview([["1", "Bergas i Ljusdal AB", ""]]);

  assert.equal(result.rows[0].status, "ok");
  assert.equal(result.rows[0].orgNumber, null);
  assert.equal(result.rows[0].orgNumberNote, null);
});

test("samma nummer på två rader används bara på den första", () => {
  const result = orgPreview([
    ["1", "Nordbygg AB", "5560009994"],
    ["2", "Sydbygg AB", "5560009994"],
  ]);

  assert.equal(result.rows[0].orgNumber, "5560009994");
  assert.equal(result.rows[1].orgNumber, null);
  assert.match(result.rows[1].orgNumberNote ?? "", /rad 2/);
  // Och båda bolagen importeras ändå.
  assert.equal(result.counts.ok, 2);
});

test("ett nummer som redan sitter på ett annat bolag flyttas inte", () => {
  const result = orgPreview(
    [["1", "Sydbygg AB", "5560009994"]],
    [{ name: "Alvora Sverige AB", orgNumber: "5560009994" }],
  );

  assert.equal(result.rows[0].status, "ok");
  assert.equal(result.rows[0].orgNumber, null);
  assert.match(result.rows[0].orgNumberNote ?? "", /Alvora Sverige AB/);
});

test("en bevakning utan nummer får sitt ur filen", () => {
  // Vägen tillbaka för den som redan importerat listan utan nummer: samma fil
  // en gång till, och bolagen får sina nummer utan att något görs om.
  const result = orgPreview(
    [["1", "Alvora Sverige AB", "556000-9994"]],
    [{ name: "Alvora Sverige AB", orgNumber: null }],
  );

  assert.equal(result.rows[0].status, "already-watched");
  assert.equal(result.backfill.length, 1);
  assert.equal(result.backfill[0].orgNumber, "5560009994");
  assert.match(result.rows[0].orgNumberNote ?? "", /fylls i/);
});

test("en bevakning som redan har ett nummer rörs inte", () => {
  const result = orgPreview(
    [["1", "Alvora Sverige AB", "5564056835"]],
    [{ name: "Alvora Sverige AB", orgNumber: "5560009994" }],
  );

  assert.equal(result.backfill.length, 0);
  assert.equal(result.rows[0].orgNumber, null);
});

test("utan nummerkolumn bär ingen rad ett nummer", () => {
  const result = preview([["1", "Bergas i Ljusdal AB", "Ljusdal"]]);

  assert.equal(result.rows[0].orgNumber, null);
  assert.equal(result.orgNumberCount, 0);
  assert.equal(result.backfill.length, 0);
});

test("kolumngissningen hittar namnkolumnen även med tillägg i rubriken", () => {
  assert.equal(guessNameColumn(["Kundnr", "Företagsnamn", "Ort"]), 1);
  assert.equal(guessNameColumn(["Id", "Kundnamn (juridiskt)", "Ort"]), 1);
  assert.equal(guessNameColumn(["Kolumn A", "Kolumn B"]), 0);
});
