import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compCompanyLimit,
  isCompActive,
  resolveCompUntil,
} from "./compPremium.ts";
import { PLANS } from "../billing/plans.ts";

const NU = new Date("2026-08-27T10:00:00Z");
const IGAR = new Date("2026-08-26T10:00:00Z");
const IMORGON = new Date("2026-08-28T10:00:00Z");

test("utan compPlan finns ingen gratis premium", () => {
  assert.equal(isCompActive(null, null, NU), false);
  assert.equal(isCompActive(null, IMORGON, NU), false);
  assert.equal(compCompanyLimit(null, null, NU), 0);
});

test("compPlan utan slutdatum gäller tills vidare", () => {
  // Regelns hela poäng: en kompad partner ska inte tyst sluta fungera en
  // morgon för att någon glömde förlänga.
  assert.equal(isCompActive("PROFFS", null, NU), true);
  assert.equal(compCompanyLimit("PROFFS", null, NU), PLANS.PROFFS.bolag);
});

test("ett slutdatum i framtiden gäller, ett i dåtid gör det inte", () => {
  assert.equal(isCompActive("START", IMORGON, NU), true);
  assert.equal(isCompActive("START", IGAR, NU), false);
  assert.equal(compCompanyLimit("START", IGAR, NU), 0);
});

test("taket är planens tak, inte ett eget tal", () => {
  assert.equal(compCompanyLimit("START", IMORGON, NU), PLANS.START.bolag);
  assert.equal(compCompanyLimit("PROFFS", IMORGON, NU), PLANS.PROFFS.bolag);
});

test("månadsval landar på samma dag i månaden", () => {
  const om3 = resolveCompUntil("3", null, NU);

  assert.ok(om3 instanceof Date);
  assert.equal(om3.getUTCMonth(), 10); 
  assert.equal(om3.getUTCDate(), 27);
});

test('"tills vidare" ger null, inte undefined', () => {
  // Skillnaden bär hela betydelsen: null = för alltid, undefined = otolkbart.
  assert.equal(resolveCompUntil("tills-vidare", null, NU), null);
});

test("eget datum utan datum är otolkbart, inte 'för alltid'", () => {
  // Utan den här regeln hade ett tomt fält gett ett komp som gäller för
  // alltid — motsatsen till vad som begärdes.
  assert.equal(resolveCompUntil("eget-datum", null, NU), undefined);
  assert.equal(resolveCompUntil("eget-datum", "", NU), undefined);
  assert.equal(resolveCompUntil("eget-datum", "inte-ett-datum", NU), undefined);
});

test("eget datum i dåtid avvisas", () => {
  assert.equal(resolveCompUntil("eget-datum", "2026-08-01", NU), undefined);
});

test("eget datum gäller till dygnets slut", () => {
  const till = resolveCompUntil("eget-datum", "2026-12-31", NU);

  assert.ok(till instanceof Date);
  assert.equal(till.getUTCFullYear(), 2026);
  assert.equal(till.getUTCMonth(), 11);
  assert.equal(till.getUTCDate(), 31);
  assert.equal(isCompActive("PROFFS", till, new Date("2026-12-31T12:00:00Z")), true);
});
