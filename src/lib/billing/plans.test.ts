import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  effectiveCompanyLimit,
  isActiveSubscription,
  isPlanId,
  isTrialActive,
  KAMPANJKOD,
  normalizeKampanjkod,
  planCompanyLimit,
  PLANS,
  TRIAL_BOLAG,
  trialEndsAtFrom,
} from "@/lib/billing/plans";

describe("planCompanyLimit", () => {
  it("ger planens tak vid aktiv prenumeration", () => {
    assert.equal(planCompanyLimit("START", "active"), 50);
    assert.equal(planCompanyLimit("PROFFS", "active"), 200);
  });

  it("ger 0 utan plan — ingen permanent gratisnivå", () => {
    assert.equal(planCompanyLimit(null, null), 0);
    assert.equal(planCompanyLimit(undefined, "active"), 0);
  });

  it("ger 0 när prenumerationen upphört", () => {
    assert.equal(planCompanyLimit("PROFFS", "canceled"), 0);
    assert.equal(planCompanyLimit("START", "unpaid"), 0);
    assert.equal(planCompanyLimit("START", null), 0);
  });

  it("släpper igenom past_due — kortproblem ska ge påminnelse, inte tyst stopp", () => {
    assert.equal(planCompanyLimit("START", "past_due"), 50);
  });
});

describe("provperioden", () => {
  const nu = new Date("2026-08-10T12:00:00Z");

  it("trialEndsAtFrom lägger 14 dagar på startdatumet", () => {
    const slut = trialEndsAtFrom(nu);
    assert.equal(slut.getTime() - nu.getTime(), 14 * 24 * 60 * 60 * 1000);
  });

  it("en löpande trial ger provperiodens tak trots att plan saknas", () => {
    const slut = new Date(nu.getTime() + 1000);
    assert.equal(effectiveCompanyLimit(null, null, slut, nu), TRIAL_BOLAG);
  });

  it("en utgången trial ger 0 — pausad, inte gratis för alltid", () => {
    const slut = new Date(nu.getTime() - 1000);
    assert.equal(effectiveCompanyLimit(null, null, slut, nu), 0);
    assert.equal(isTrialActive(slut, nu), false);
  });

  it("utan trialEndsAt finns ingen trial", () => {
    assert.equal(isTrialActive(null, nu), false);
    assert.equal(effectiveCompanyLimit(null, null, null, nu), 0);
  });

  it("en aktiv prenumeration vinner över trialen — även en utgången sådan", () => {
    const slut = new Date(nu.getTime() - 1000);
    assert.equal(effectiveCompanyLimit("PROFFS", "active", slut, nu), 200);
  });

  it("en avslutad prenumeration väcker inte trialen till liv igen", () => {
    const slut = new Date(nu.getTime() - 1000);
    assert.equal(effectiveCompanyLimit("START", "canceled", slut, nu), 0);
  });
});

describe("isActiveSubscription", () => {
  it("räknar active, trialing och past_due som aktiva", () => {
    for (const status of ["active", "trialing", "past_due"]) {
      assert.equal(isActiveSubscription(status), true, status);
    }
  });

  it("räknar allt annat som inaktivt, även okända statusar", () => {
    for (const status of ["canceled", "unpaid", "paused", "nonsens", null]) {
      assert.equal(isActiveSubscription(status), false, String(status));
    }
  });
});

describe("normalizeKampanjkod", () => {
  it("accepterar koden oavsett skiftläge och blanksteg", () => {
    assert.equal(normalizeKampanjkod("forst50"), KAMPANJKOD);
    assert.equal(normalizeKampanjkod("  FORST50  "), KAMPANJKOD);
  });

  it("avvisar andra koder och icke-strängar", () => {
    assert.equal(normalizeKampanjkod("RABATT"), null);
    assert.equal(normalizeKampanjkod(""), null);
    assert.equal(normalizeKampanjkod(null), null);
    assert.equal(normalizeKampanjkod(42), null);
  });
});

describe("PLANS", () => {
  it("kampanjpriset är ordinarie pris minus ett runt avdrag i hela kronor", () => {
    // Kupongerna i Stripe är amount_off i ören. Bryts sambandet här har
    // setup-scriptet och sidan olika uppfattning om vad kampanjen kostar.
    assert.equal(PLANS.START.prisSek - PLANS.START.kampanjPrisSek, 100);
    assert.equal(PLANS.PROFFS.prisSek - PLANS.PROFFS.kampanjPrisSek, 200);
  });

  it("isPlanId känner igen exakt planerna", () => {
    assert.equal(isPlanId("START"), true);
    assert.equal(isPlanId("PROFFS"), true);
    assert.equal(isPlanId("start"), false);
    assert.equal(isPlanId(null), false);
  });
});
