import assert from "node:assert/strict";
import { test } from "node:test";
import {
  entitledUserOr,
  hasEntitlement,
  type EntitlementUser,
} from "./entitlement.ts";

/**
 * Rättighetsregeln — den som avgör om morgonkörningen arbetar för ett konto.
 *
 * Testerna finns framför allt för gratis premium: hela poängen med att kunna
 * dela ut den från panelen är att kontot **faktiskt** behandlas som premium av
 * körningen. Ett komp som syns i gränssnittet men inte i `hasEntitlement` hade
 * inte gett något fel — bara ett konto som tyst slutar få mejl, vilket är den
 * dyraste sortens bugg tjänsten kan ha.
 */

const NU = new Date("2026-08-27T10:00:00Z");
const IGAR = new Date("2026-08-26T10:00:00Z");
const IMORGON = new Date("2026-08-28T10:00:00Z");

function konto(overrides: Partial<EntitlementUser> = {}): EntitlementUser {
  return {
    email: "kund@foretag.se",
    teamId: null,
    subscriptionStatus: null,
    trialEndsAt: null,
    compPlan: null,
    compUntil: null,
    ...overrides,
  };
}

test("ett konto utan något alls har ingen rättighet", () => {
  assert.equal(hasEntitlement(konto(), NU, []), false);
});

test("aktiv prenumeration ger rättighet", () => {
  assert.equal(
    hasEntitlement(konto({ subscriptionStatus: "active" }), NU, []),
    true,
  );
});

test("löpande provperiod ger rättighet", () => {
  assert.equal(
    hasEntitlement(konto({ trialEndsAt: IMORGON }), NU, []),
    true,
  );
});

test("utgången provperiod ger det inte", () => {
  assert.equal(hasEntitlement(konto({ trialEndsAt: IGAR }), NU, []), false);
});

test("gratis premium utan slutdatum ger rättighet", () => {
  assert.equal(
    hasEntitlement(konto({ compPlan: "PROFFS" }), NU, []),
    true,
  );
});

test("gratis premium med framtida slutdatum ger rättighet", () => {
  assert.equal(
    hasEntitlement(konto({ compPlan: "START", compUntil: IMORGON }), NU, []),
    true,
  );
});

test("utgången gratis premium ger ingen rättighet", () => {
  assert.equal(
    hasEntitlement(konto({ compPlan: "START", compUntil: IGAR }), NU, []),
    false,
  );
});

test("gratis premium räddar ett konto vars provperiod tagit slut", () => {
  // Det vanligaste verkliga fallet: kunden hörde av sig när trialen gick ut.
  assert.equal(
    hasEntitlement(
      konto({ trialEndsAt: IGAR, compPlan: "PROFFS" }),
      NU,
      [],
    ),
    true,
  );
});

test("adminadresser har rättighet oavsett prenumeration", () => {
  assert.equal(
    hasEntitlement(konto({ email: "Chef@Kundnytt.se" }), NU, [
      "chef@kundnytt.se",
    ]),
    true,
  );
});

test("en teammedlem följer teamet, inte sitt eget komp", () => {
  // Kompet är en personlig väg, precis som trialen. En medlem vars team slutat
  // betala ska inte tyst räddas av något som ligger på det egna kontot — då är
  // teamets betalningsproblem osynligt för alla utom ägaren.
  assert.equal(
    hasEntitlement(
      konto({
        teamId: "team-1",
        compPlan: "PROFFS",
        teamSubscriptionStatus: "canceled",
      }),
      NU,
      [],
    ),
    false,
  );

  assert.equal(
    hasEntitlement(
      konto({ teamId: "team-1", teamSubscriptionStatus: "active" }),
      NU,
      [],
    ),
    true,
  );
});

test("where-klausulen har en gren för gratis premium", () => {
  // Regeln finns i två formuleringar — en i SQL, en i JavaScript — och det är
  // just sådana par som glider isär tyst. Det här är kontrollen att den nya
  // grenen faktiskt kom med i Prisma-varianten också.
  const grenar = entitledUserOr(NU, []);

  const komp = grenar.find(
    (gren) => "compPlan" in gren && gren.compPlan !== undefined,
  );

  assert.ok(komp, "ingen compPlan-gren i entitledUserOr");
  assert.deepEqual(komp, {
    teamId: null,
    compPlan: { not: null },
    OR: [{ compUntil: null }, { compUntil: { gt: NU } }],
  });
});

test("varje adminadress blir en egen gren i where-klausulen", () => {
  const grenar = entitledUserOr(NU, ["a@x.se", "b@y.se"]);
  const adminGrenar = grenar.filter((gren) => "email" in gren);

  assert.equal(adminGrenar.length, 2);
});
