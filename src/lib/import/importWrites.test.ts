import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/**
 * De två skrivningarna som inte går att köra i ett test, kontrollerade i
 * källan.
 *
 * `commitImport` är en serveråtgärd och berikningskön en cron-slutpunkt: båda
 * kräver en databas, och ett test som kräver en databas är ett test som aldrig
 * körs. Det som *går* att kontrollera är villkoren — och det är villkoren som
 * är hela risken här. Båda buggarna nedan var tysta: de gav inget fel, bara
 * uteblivna uppgifter dagar senare.
 */

const IMPORT_ACTIONS = "src/lib/import/actions.ts";
const ENRICH_CRON = "src/app/api/cron/enrich/route.ts";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

/** Kroppen för en funktion, från signaturen till nästa deklaration på toppnivå. */
function bodyOf(text: string, name: string): string {
  const start = text.indexOf(`async function ${name}`);
  assert.notEqual(start, -1, `${name} saknas`);

  const next = text.indexOf("\n/**", start + 1);

  return text.slice(start, next === -1 ? text.length : next);
}

test("påfyllnaden skriver bara där numret saknas", () => {
  // Villkoret ligger i frågan och inte i koden ovanför, med flit: mellan
  // läsningen och skrivningen kan någon ha satt numret för hand via väljaren
  // på bolagssidan. Faller det här testet kan en uppladdad fil skriva över ett
  // nummer en människa valt — och ett fel org.nr förorenar varje efterföljande
  // registerhämtning.
  const body = bodyOf(source(IMPORT_ACTIONS), "fillMissingOrgNumber");

  assert.ok(body.includes("updateMany"), "påfyllnaden är inte villkorad i frågan");
  assert.match(body, /orgNumber: null/);
  assert.match(body, /orgNumberSource: null/);
});

test("numret ur en fil märks som import", () => {
  const text = source(IMPORT_ACTIONS);

  assert.match(text, /const IMPORT_SOURCE = "import"/);
  // Spårbarhet, inte logik — men den skiljer ett nummer ur en uppladdad fil
  // från ett läst ur en jobbannons den dagen ett nummer visar sig vara fel.
  assert.ok(text.includes("orgNumberSource: IMPORT_SOURCE"));
});

test("id:n läses tillbaka på namn, som är unikt per konto", () => {
  // `createMany` lämnar inga id:n. Utan återläsningen finns ingen väg från
  // raden i filen till profilen som ska bära numret. Skrivningen bor i
  // `commitEntries`, som både filimporten och inklistringen går genom.
  const body = bodyOf(source(IMPORT_ACTIONS), "commitEntries");

  assert.ok(body.includes("companyProfile.createMany"));
  assert.match(body, /name: \{ in: withNumber\.map/);
});

test("berikningskön tar även profiler som aldrig berikats", () => {
  // Den tysta fällan: en import med organisationsnummer skriver en profilrad,
  // och då är bolaget varken `profile: null` eller gammalt nog för
  // stale-frågan — `enrichedAt < x` är i SQL aldrig sant för NULL. Utan den
  // här grenen berikas ett importerat bolag aldrig, trots att det är det
  // enklaste av alla att berika: numret är redan känt.
  const text = source(ENRICH_CRON);

  assert.ok(text.includes("{ profile: null }"), "nya bolag utan profil saknas i kön");
  assert.ok(
    text.includes("{ profile: { is: { enrichedAt: null } } }"),
    "profiler utan enrichedAt faller ur kön",
  );
});
