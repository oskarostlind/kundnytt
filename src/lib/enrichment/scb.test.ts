import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isScbConfigured,
  parseScbFacts,
  rankScbCandidates,
  SCB_FIELDS,
  SCB_NAME_SEARCH_SUPPORTED,
} from "./scb.ts";

/**
 * Grinden och parsern. Anropet självt går inte att testa utan certifikat —
 * och ett test som kräver ett certifikat är ett test som aldrig körs.
 */

function withEnv(vars: Record<string, string | undefined>, run: () => void) {
  const saved = new Map<string, string | undefined>();

  for (const [key, value] of Object.entries(vars)) {
    saved.set(key, process.env[key]);

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    run();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test("halvt konfigurerat är inte konfigurerat", () => {
  // En pfx utan lösenord går inte att låsa upp, och ett lösenord utan pfx är
  // ingenting. Båda krävs, annars ska modulen ligga tyst.
  withEnv({ SCB_CERT_PFX_BASE64: undefined, SCB_CERT_PASSWORD: undefined }, () =>
    assert.equal(isScbConfigured(), false),
  );
  withEnv({ SCB_CERT_PFX_BASE64: "abc", SCB_CERT_PASSWORD: undefined }, () =>
    assert.equal(isScbConfigured(), false),
  );
  withEnv({ SCB_CERT_PFX_BASE64: undefined, SCB_CERT_PASSWORD: "hemlis" }, () =>
    assert.equal(isScbConfigured(), false),
  );
  withEnv({ SCB_CERT_PFX_BASE64: "abc", SCB_CERT_PASSWORD: "hemlis" }, () =>
    assert.equal(isScbConfigured(), true),
  );
});

test("tomma strängar räknas inte som konfiguration", () => {
  withEnv({ SCB_CERT_PFX_BASE64: "", SCB_CERT_PASSWORD: "" }, () =>
    assert.equal(isScbConfigured(), false),
  );
});

test("parsern läser ett skarpt SCB-svar", () => {
  const facts = parseScbFacts([
    {
      PeOrgNr: "165560009994",
      OrgNr: "5560009994",
      Företagsnamn: "Alvora Sverige AB",
      PostOrt: "UMEÅ",
      "Säteskommun, kod": "2480",
      Säteskommun: "Umeå",
      "Säteslän, kod": "24",
      Säteslän: "Västerbotten",
      "Antal arbetsställen": "1   ",
      "Stkl, kod": "8 ",
      Storleksklass: "200-499 anställda",
      Företagsstatus: "Är verksam",
      "Juridisk form": "Övriga aktiebolag",
      "Bransch_1, kod": "96990",
      Bransch_1: "Diverse övriga konsumenttjänster",
    },
  ]);

  assert.equal(facts.employeeSizeClass, "200-499 anställda");
  assert.equal(facts.workplaceCount, 1);
  assert.equal(facts.municipality, "Umeå");
  assert.equal(facts.county, "Västerbotten");
  assert.equal(facts.sniCode, "96990");
  assert.equal(facts.sniText, "Diverse övriga konsumenttjänster");
});

test("blanktecken i SCB:s värden följer inte med in", () => {
  // "Antal arbetsställen" kommer som "1   " och "Stkl, kod" som "8 ".
  const facts = parseScbFacts([
    { "Antal arbetsställen": "12  ", Säteskommun: " Strömsund " },
  ]);

  assert.equal(facts.workplaceCount, 12);
  assert.equal(facts.municipality, "Strömsund");
});

test("parsern hittar raden i de vanliga omslagen", () => {
  const rad = { Storleksklass: "1-4 anställda", Säteskommun: "Ljusdal" };

  for (const svar of [[rad], { Foretag: [rad] }, { data: rad }]) {
    const facts = parseScbFacts(svar);

    assert.equal(facts.employeeSizeClass, "1-4 anställda");
    assert.equal(facts.municipality, "Ljusdal");
  }
});

test("skiftläget i SCB:s fältnamn avgör inte utfallet", () => {
  const facts = parseScbFacts([
    { storleksklass: "5-9 anställda", säteskommun: "Umeå" },
  ]);

  assert.equal(facts.employeeSizeClass, "5-9 anställda");
  assert.equal(facts.municipality, "Umeå");
});

test("okänd svarsform ger tomma fält, aldrig ett undantag", () => {
  // Fältnamnen är verifierade i dag, men septemberbytet kan ändra dem. Tar
  // kartan fel ska rutan bli tom — inte fylld med något påhittat, och inte
  // en kraschad berikning.
  for (const svar of [null, undefined, "", 42, {}, [], { helt: "annat" }]) {
    const facts = parseScbFacts(svar);

    assert.equal(facts.employeeSizeClass, null);
    assert.equal(facts.workplaceCount, null);
    assert.equal(facts.municipality, null);
  }
});

test("arbetsställen som siffersträng blir ett tal", () => {
  assert.equal(
    parseScbFacts([{ "Antal arbetsställen": "12" }]).workplaceCount,
    12,
  );
  assert.equal(
    parseScbFacts([{ "Antal arbetsställen": "" }]).workplaceCount,
    null,
  );
  assert.equal(
    parseScbFacts([{ "Antal arbetsställen": "n/a" }]).workplaceCount,
    null,
  );
});

test("fältkartan är verifierad mot ett skarpt svar", () => {
  // Motsatsen till testet som stod här innan kartan var läst. Faller den här
  // har någon lagt till ett fält utan att kontrollera namnet mot tjänsten.
  for (const [namn, falt] of Object.entries(SCB_FIELDS)) {
    assert.equal(falt.verified, true, `${namn} är inte verifierat`);
    assert.ok(falt.aliases.length > 0);
  }
});

test("namnsökning stöds — variabeln Namn med operatorn Innehaller", () => {
  assert.equal(SCB_NAME_SEARCH_SUPPORTED, true);
});

/**
 * Kandidatlistan för den manuella org.nr-väljaren.
 */

function rad(
  namn: string,
  orgNr: string,
  kommun = "Strömsund",
  status = "Är verksam",
) {
  return {
    OrgNr: orgNr,
    Företagsnamn: namn,
    Säteskommun: kommun,
    Företagsstatus: status,
  };
}

test("exakt namnträff hamnar först", () => {
  const rankad = rankScbCandidates(
    [
      rad("norcon Sweden AB", "5567913289"),
      rad("NORCON NORDIC AKTIEBOLAG", "5564056835"),
      rad("norcon AB", "5566471727"),
    ],
    "norcon AB",
  );

  assert.equal(rankad[0].namn, "norcon AB");
  assert.equal(rankad[0].orgNr, "5566471727");
});

test("börjar-med går före innehåller", () => {
  const rankad = rankScbCandidates(
    [
      // Innehåller "alvora" men börjar inte med det — den trubbiga träffen.
      rad("Kalvora Bygg AB", "5560000001"),
      rad("Alvora Sverige Holding AB", "5591508782"),
    ],
    "Alvora",
  );

  assert.equal(rankad[0].namn, "Alvora Sverige Holding AB");
  assert.equal(rankad[1].namn, "Kalvora Bygg AB");
});

test("verksamma bolag går före avregistrerade inom samma steg", () => {
  const rankad = rankScbCandidates(
    [
      rad("Nordbygg AB", "5560000002", "Umeå", "Avregistrerad"),
      rad("Nordbygg AB", "5560000003", "Umeå", "Är verksam"),
    ],
    "Nordbygg AB",
  );

  assert.equal(rankad[0].orgNr, "5560000003");
  assert.equal(rankad[0].aktiv, true);
  assert.equal(rankad[1].aktiv, false);
});

test("kortaste namnet först när allt annat är lika — oftast moderbolaget", () => {
  const rankad = rankScbCandidates(
    [
      rad("norcon Shared Service Center AB", "5569922650"),
      rad("norcon Real Estate AB", "5566875570"),
    ],
    "norcon",
  );

  assert.equal(rankad[0].namn, "norcon Real Estate AB");
});

test("listan kapas till taket", () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    rad(`Testbolag ${i} AB`, String(5560000000 + i)),
  );

  assert.equal(rankScbCandidates(many, "Testbolag").length, 10);
  assert.equal(rankScbCandidates(many, "Testbolag", 3).length, 3);
});

test("rader utan namn eller nummer tas bort tyst", () => {
  const rankad = rankScbCandidates(
    [
      { OrgNr: "5560000004" },
      { Företagsnamn: "Utan nummer AB" },
      rad("Riktig AB", "5560000005"),
    ],
    "Riktig",
  );

  assert.equal(rankad.length, 1);
  assert.equal(rankad[0].namn, "Riktig AB");
});

test("saknad status räknas inte som verksam", () => {
  // "Vi vet inte" får aldrig visas som "bolaget lever" — samma regel som
  // resten av faktarutan följer.
  const [kandidat] = rankScbCandidates(
    [{ OrgNr: "5560000006", Företagsnamn: "Okänd AB", Säteskommun: "Umeå" }],
    "Okänd AB",
  );

  assert.equal(kandidat.status, null);
  assert.equal(kandidat.aktiv, false);
});

test("icke-array ger en tom lista, inte ett undantag", () => {
  for (const svar of [null, undefined, {}, "", 42]) {
    assert.deepEqual(rankScbCandidates(svar, "Något"), []);
  }
});
