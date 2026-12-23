import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCompanyName } from "./companyName.ts";

/**
 * Visningsnamnet. Rör aldrig organisationsnumret — bara ordbilden.
 */

test("SCB:s versaler blir läsbara", () => {
  assert.equal(
    formatCompanyName("NORCON NORDIC AKTIEBOLAG"),
    "Norcon Nordic Aktiebolag",
  );
  assert.equal(formatCompanyName("ALVORA SVERIGE AB"), "Alvora Sverige AB");
});

test("namn med eget skiftläge lämnas ifred", () => {
  // Ett enda gement tecken räcker: någon har redan bestämt hur namnet skrivs.
  assert.equal(formatCompanyName("norcon AB"), "norcon AB");
  assert.equal(formatCompanyName("iZettle AB"), "iZettle AB");
});

test("bolagsformen står kvar i versaler", () => {
  assert.equal(formatCompanyName("NORDBYGG HB"), "Nordbygg HB");
  assert.equal(formatCompanyName("SVENSK VVS AB"), "Svensk VVS AB");
  assert.equal(formatCompanyName("VOLVO GMBH"), "Volvo GmbH");
});

test("småord mitt i namnet skrivs gement", () => {
  assert.equal(
    formatCompanyName("BRÖDERNA OLSSON OCH SÖNER AB"),
    "Bröderna Olsson och Söner AB",
  );
  // Men inte först — där inleder de namnet.
  assert.equal(formatCompanyName("DE FEM AB"), "De Fem AB");
});

test("avdelare får versal efter sig", () => {
  assert.equal(formatCompanyName("NORD-SYD LOGISTIK AB"), "Nord-Syd Logistik AB");
  assert.equal(formatCompanyName("O'BRIEN CONSULTING"), "O'Brien Consulting");
});

test("siffror och tecken passerar orörda", () => {
  assert.equal(formatCompanyName("TESTBOLAG 12 AB"), "Testbolag 12 AB");
  assert.equal(formatCompanyName("BYGG & BO AB"), "Bygg & Bo AB");
});

test("svenska tecken behåller sitt skiftläge", () => {
  assert.equal(formatCompanyName("ÅKERI ÖSTLIND AB"), "Åkeri Östlind AB");
});

test("tomt och blankt ger tomt, aldrig ett undantag", () => {
  assert.equal(formatCompanyName(""), "");
  assert.equal(formatCompanyName("   "), "");
  assert.equal(formatCompanyName("  DUBBLA   MELLANSLAG AB "), "Dubbla Mellanslag AB");
});
