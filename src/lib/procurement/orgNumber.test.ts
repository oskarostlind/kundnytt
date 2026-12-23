import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatOrgNumber,
  isSameOrgNumber,
  normalizeOrgNumber,
  orgNumberQueryVariants,
} from "./orgNumber.ts";

const LP_BYGG = "556541-5097";
const ALVORA = "5560009994";

test("samma nummer i olika skrivsätt blir samma nyckel", () => {
  const a = normalizeOrgNumber(LP_BYGG);
  const b = normalizeOrgNumber("5565415097");
  const c = normalizeOrgNumber("16556541-5097"); // sekelprefix förekommer i register

  assert.equal(a, "5565415097");
  assert.equal(b, "5565415097");
  assert.equal(c, "5565415097");
});

test("nummer som inte kan vara ett organisationsnummer avvisas", () => {
  // Ett nummer vi inte förstår ska inte bli en gissning — det blir annars en
  // sökfråga som i värsta fall ger *fel bolags* träffar.
  assert.equal(normalizeOrgNumber(null), null);
  assert.equal(normalizeOrgNumber(""), null);
  assert.equal(normalizeOrgNumber("   "), null);
  assert.equal(normalizeOrgNumber("12345"), null);
  assert.equal(normalizeOrgNumber("556541-50971"), null);
  assert.equal(normalizeOrgNumber("Alvora Sverige AB"), null);
});

test("kontrollsiffran fångar en omkastad siffra", () => {
  // Det vanligaste felet på vägen från en jobbannons är inte skräp, det är en
  // siffra som bytt plats. Ett sådant nummer är fortfarande tio siffror.
  assert.notEqual(normalizeOrgNumber(ALVORA), null);
  assert.equal(normalizeOrgNumber("5569173032"), null); // 23 -> 32
  assert.equal(normalizeOrgNumber("5569173024"), null); // sista siffran fel
});

test("båda skrivsätten frågas, med bindestreck först", () => {
  const orgNumber = normalizeOrgNumber(LP_BYGG)!;

  assert.deepEqual(orgNumberQueryVariants(orgNumber), [
    "556541-5097",
    "5565415097",
  ]);
  assert.equal(formatOrgNumber(orgNumber), "556541-5097");
});

test("jämförelsen bryr sig inte om skrivsätt", () => {
  // TED skriver numren som uppgiftslämnaren gjorde, och kan ha olika format på
  // samma notis.
  assert.equal(isSameOrgNumber("556541-5097", "5565415097"), true);
  assert.equal(isSameOrgNumber("16556541-5097", "556541-5097"), true);
  assert.equal(isSameOrgNumber("556541-5097", "5560009994"), false);
  assert.equal(isSameOrgNumber(null, "5565415097"), false);
  assert.equal(isSameOrgNumber("skräp", "skräp"), false);
});
