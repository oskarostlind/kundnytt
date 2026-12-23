import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/**
 * Ägargrinden, kontrollerad i källan.
 *
 * Serveråtgärderna går inte att anropa i en testkörning: de kräver en
 * request-kontext med kakor, och en fil med `"use server"` behöver en
 * bundler. Det som *går* att kontrollera — och som är hela risken — är att
 * varje exporterad åtgärd faktiskt frågar vem som ringer innan den gör något.
 *
 * En serveråtgärd i Next är en publik HTTP-slutpunkt med ett stabilt id. Att
 * väljaren bara syns på bolagets egen sida skyddar därför ingenting. Den som
 * lägger till en åtgärd i filen och glömmer `companyBelongsToUser` har öppnat
 * andras bevakningar för hela internet — och gjort vårt SCB-certifikat till
 * en gratis sökmotor. Det här testet faller den dagen.
 */

const ACTIONS_PATH = "src/lib/companies/orgNumberActions.ts";
const WRITE_PATH = "src/lib/companies/orgNumber.ts";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

/** Kroppen för en exporterad funktion, från signaturen till nästa export. */
function bodyOf(text: string, name: string): string {
  const start = text.indexOf(`export async function ${name}`);
  assert.notEqual(start, -1, `${name} saknas i ${ACTIONS_PATH}`);

  const next = text.indexOf("\nexport ", start + 1);

  return text.slice(start, next === -1 ? text.length : next);
}

test("varje exporterad serveråtgärd kontrollerar ägarskapet", () => {
  const text = source(ACTIONS_PATH);
  const names = [...text.matchAll(/export async function (\w+)/g)].map(
    (match) => match[1],
  );

  assert.ok(names.length >= 2, "förväntade minst två åtgärder");

  for (const name of names) {
    const body = bodyOf(text, name);

    assert.ok(
      body.includes("getRequiredUserId()"),
      `${name} frågar inte vem som är inloggad`,
    );
    assert.ok(
      body.includes("companyBelongsToUser("),
      `${name} kontrollerar inte att användaren äger bolaget`,
    );
  }
});

test("skrivningen ligger utanför use server-filen", () => {
  // `applyOrgNumber` skriver org.nr utan att fråga någon om lov — den är
  // avsiktligt oskyddad, eftersom åtgärden ovanför redan har frågat. Låg den
  // i en `"use server"`-fil vore den en publik slutpunkt, och då hade
  // ägarkontrollen intill varit meningslös.
  const actions = source(ACTIONS_PATH);
  const write = source(WRITE_PATH);

  // Direktivet räknas bara som direktiv först i filen. `orgNumber.ts` nämner
  // strängen i sin egen kommentar — det är prosa, inte en deklaration.
  assert.ok(actions.trimStart().startsWith('"use server"'));
  assert.ok(!write.trimStart().startsWith('"use server"'));
  assert.ok(write.includes("export async function applyOrgNumber"));
  assert.ok(!actions.includes("export async function applyOrgNumber"));
});

test("åtgärden som söker läcker inte att bolaget finns", () => {
  // Ett nekat ägarskap ska ge samma svar som "SCB är inte påslaget" — den som
  // gissar ett bolags-id ska inte kunna skilja de två fallen åt.
  const body = bodyOf(source(ACTIONS_PATH), "searchOrgNumberCandidates");
  const guard = body.slice(body.indexOf("companyBelongsToUser("));

  assert.ok(
    guard.slice(0, 200).includes('state: "unavailable"'),
    "nekat ägarskap svarar inte med samma tysta nej som saknad konfiguration",
  );
});
