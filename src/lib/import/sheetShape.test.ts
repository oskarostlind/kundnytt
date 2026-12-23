import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildColumnChoices,
  detectHeaderRow,
  detectNameColumn,
  detectOrgNumberColumn,
  pickBestSheet,
} from "./sheetShape.ts";

test("en fil som börjar direkt med ett bolag har ingen rubrikrad", () => {
  // Det verkliga fallet: en kundlista utan rubriker. Med det gamla antagandet
  // "första raden är alltid rubrik" försvann Evva Scandinavia tyst ur listan.
  const rows = [
    ["Evva Scandinavia AB"],
    ["Mittel Fjärrvärme"],
    ["Exempel Svenska AB"],
  ];

  assert.equal(detectHeaderRow(rows), false);
});

test("kända rubrikord känns igen", () => {
  assert.equal(detectHeaderRow([["Kundnr", "Företagsnamn", "Ort"], ["1", "Volvo AB", "Göteborg"]]), true);
  assert.equal(detectHeaderRow([["Id", "Bolag (juridiskt)", "Ort"], ["1", "Volvo AB", "Göteborg"]]), true);
});

test("ett bolag som börjar på ett rubrikord är inte en rubrik", () => {
  // "Kundhuset" innehåller "kund". Med en delsträngsjämförelse hade raden
  // klassats som rubrik och bolaget tappats utan att visas någonstans.
  const rows = [["Kundhuset AB", "Malmö"], ["Volvo AB", "Göteborg"]];

  assert.equal(detectHeaderRow(rows), false);
});

test("rubriker vi inte har ord för fångas av att de inte ser ut som bolag", () => {
  const rows = [
    ["Motpart 2026", "Region"],
    ["Volvo AB", "Väst"],
    ["Bergas i Ljusdal AB", "Nord"],
    ["Exempel Svenska AB", "Syd"],
  ];

  // "Motpart 2026" är inget bolagsnamn vi kan bekräfta, medan raderna under är
  // det. Då är rad 1 en rubrik.
  assert.equal(detectHeaderRow(rows), true);
});

test("namnkolumnen hittas på innehållet när rubrik saknas", () => {
  const rows = [
    ["1001", "556036-0793", "Volvo AB", "info@volvo.se"],
    ["1002", "556016-0680", "Bergas i Ljusdal AB", "hej@bergas.se"],
    ["1003", "556037-7326", "Exempel Svenska AB", "kontakt@exempel.se"],
  ];

  assert.equal(detectNameColumn(rows, false), 2);
});

test("rubriken vinner över heuristiken när båda är rimliga", () => {
  const rows = [
    ["Ort", "Företagsnamn"],
    ["Ljusdal", "Bergas i Ljusdal AB"],
    ["Göteborg", "Volvo AB"],
  ];

  assert.equal(detectNameColumn(rows, true), 1);
});

test("bladet med flest bolag vinner över bladet med flest rader", () => {
  const sheets = [
    {
      rows: [
        ["Läs detta först"],
        ["Fyll i fliken Kunder"],
        ["Kontakta support vid frågor"],
        ["Version 3"],
      ],
    },
    { rows: [["Kunder"], ["Volvo AB"], ["Bergas i Ljusdal AB"]] },
  ];

  assert.equal(pickBestSheet(sheets), 1);
});

test("kolumnvalet får ett exempelvärde när rubrik saknas", () => {
  const choices = buildColumnChoices(
    [
      ["1001", "Volvo AB"],
      ["1002", "Bergas i Ljusdal AB"],
    ],
    false,
  );

  assert.equal(choices[1].label, "Kolumn 2");
  assert.equal(choices[1].sample, "Volvo AB");
});

/**
 * Nummerkolumnen.
 *
 * Två vägar fram, och `null` som ett fullgott svar. Ett påhittat
 * organisationsnummer skrivs in i profilen och styr därifrån varje
 * registerhämtning — hellre ingen kolumn än fel kolumn.
 */

test("rubriken pekar ut nummerkolumnen", () => {
  const rows = [
    ["Kundnr", "Företagsnamn", "Organisationsnummer"],
    ["1", "Alvora Sverige AB", "556000-9994"],
  ];

  assert.equal(detectOrgNumberColumn(rows, true, 1), 2);
});

test("rubrikens skrivsätt spelar ingen roll", () => {
  for (const rubrik of [
    "Org.nr",
    "OrgNr",
    "org nr",
    "Orgnummer",
    "Org.nr (kund)",
    "Organisationsnr",
    "Registration number",
  ]) {
    const rows = [
      ["Företagsnamn", rubrik],
      ["Alvora Sverige AB", "5560009994"],
    ];

    assert.equal(detectOrgNumberColumn(rows, true, 0), 1, rubrik);
  }
});

test("innehållet räcker när filen saknar rubriker", () => {
  // Exportfiler från affärssystem saknar ofta rubrikrad helt. Luhn och tio
  // siffror är signal nog att ensam få bestämma.
  const rows = [
    ["Alvora Sverige AB", "5560009994"],
    ["norcon Nordic AB", "5564056835"],
    ["norcon AB", "5566471727"],
  ];

  assert.equal(detectOrgNumberColumn(rows, false, 0), 1);
});

test("kundnummer är inte organisationsnummer", () => {
  // Tio siffror utan giltig kontrollsiffra ska aldrig tolkas som org.nr.
  const rows = [
    ["Alvora Sverige AB", "1234567890"],
    ["norcon Nordic AB", "1234567891"],
    ["norcon AB", "1002"],
  ];

  assert.equal(detectOrgNumberColumn(rows, false, 0), null);
});

test("en fil med bara namn har ingen nummerkolumn", () => {
  const rows = [["Företagsnamn", "Ort"], ["Alvora Sverige AB", "Umeå"]];

  assert.equal(detectOrgNumberColumn(rows, true, 0), null);
});

test("rubriken gäller även när numren under är trasiga", () => {
  // Att tiga vore att dölja att filen har fel. Kolumnen pekas ut, och
  // granskningen får säga rad för rad vilka nummer som inte gick att läsa.
  const rows = [
    ["Företagsnamn", "Organisationsnummer"],
    ["Alvora Sverige AB", "556917302"],
    ["norcon AB", "saknas"],
  ];

  assert.equal(detectOrgNumberColumn(rows, true, 0), 1);
});

test("namnkolumnen kan aldrig också vara nummerkolumn", () => {
  const rows = [
    ["Organisationsnummer", "Ort"],
    ["5560009994", "Umeå"],
    ["5564056835", "Strömsund"],
  ];

  assert.equal(detectOrgNumberColumn(rows, true, 0), null);
});

test("halva kolumnen räcker — en lista med luckor hittas ändå", () => {
  const rows = [
    ["Alvora Sverige AB", "5560009994"],
    ["norcon Nordic AB", "5564056835"],
    ["norcon AB", ""],
    ["Bergas i Ljusdal AB", "vet ej"],
  ];

  // Två giltiga av tre ifyllda: över tröskeln.
  assert.equal(detectOrgNumberColumn(rows, false, 0), 1);
});
