import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/**
 * Skrivningen av upphandlingsrader, kontrollerad i källan — berikningen
 * kräver databas och TED, och det som kan gå tyst fel här är villkoren.
 */
const source = readFileSync("src/lib/enrichment/enrichCompany.ts", "utf8");
const tedBlock = source.slice(source.indexOf("// --- TED"), source.indexOf("// --- webbplats"));

test("varje sparad notis får sitt klassade utfall", () => {
  assert.match(tedBlock, /const tedOutcome = classifyTedOutcome\(notice, orgNumber\)/);
  assert.match(tedBlock, /create: \{ companyId, \.\.\.row, outcome: tedOutcome \}/);
  // Ingen gammal "bara vinster"-spärr kvar: förlorade sparas också.
  assert.doesNotMatch(tedBlock, /!== "WON"\) \{\s*continue;/);
});

test("en befintlig rad får utfall bara om det saknas eller är okänt, och bara utfallet skrivs", () => {
  assert.match(tedBlock, /OR: \[\{ outcome: null \}, \{ outcome: "UNKNOWN" \}\]/);
  assert.match(tedBlock, /data: \{ outcome: tedOutcome \}/);
  // createdAt styr vad morgonmejlet räknar som nytt och får aldrig skrivas här.
  assert.doesNotMatch(tedBlock, /createdAt\s*:/);
  assert.match(tedBlock, /update: \{\}/);
});

test("omklassningen skriver bara outcome, bara där det är NULL, bara före mejlspärren", () => {
  const repo = readFileSync("src/lib/procurement/outcomeBackfillRepo.ts", "utf8");

  assert.match(repo, /where: \{ id, outcome: null \}/);
  assert.match(repo, /data: \{ outcome \}/);
  assert.match(repo, /createdAt: \{ lt: options\.mailableSince \}/);
  assert.match(repo, /publishedAt: \{ gte: publishedSince \}/);
  assert.doesNotMatch(repo.slice(repo.indexOf("setOutcome")), /createdAt\s*:/);
});

test("rutten släpper in hemligheten eller en admin-session — inget annat, och inget läses före", () => {
  const route = readFileSync("src/app/api/admin/procurement-outcome/route.ts", "utf8");
  const body = route.slice(route.indexOf("export async function GET"));

  const secret = body.indexOf("verifyCronSecret(request)");
  const admin = body.indexOf("requireAdminApi()");
  const denied = body.indexOf("isAdminDenied(actor)");
  const firstRead = body.indexOf("prismaOutcomeBackfillRepo(");

  assert.ok(secret > -1 && admin > secret && denied > admin, "grinden saknas eller i fel ordning");
  assert.ok(firstRead > denied, "rutten läser data före grinden");
});

test("adminknappens åtgärd kräver admin innan den gör något", () => {
  const action = readFileSync("src/lib/admin/procurementOutcomeActions.ts", "utf8");
  const body = action.slice(action.indexOf("export async function checkProcurementOutcomesAction"));

  assert.ok(body.indexOf("requireAdminAction()") > -1);
  assert.ok(body.indexOf("requireAdminAction()") < body.indexOf("prismaOutcomeBackfillRepo("));
  assert.match(action, /^"use server";/);
});
