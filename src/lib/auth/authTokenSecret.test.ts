import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describeAuthTokenFailure,
  generateTokenSecret,
  generateVerificationCode,
  hashTokenSecret,
  hashVerificationCode,
  RESEND_COOLDOWN_MS,
  resendCooldownRemainingMs,
} from "./authTokenSecret.ts";

/**
 * Bara de delar som går att pröva utan databas. `createAuthToken` och
 * `consumeAuthToken` kräver Prisma och verifieras i produktion i stället.
 */

test("hemligheten är URL-säker och tillräckligt lång", () => {
  // En länk som radbryts i en mejlklient är en länk som inte går att klicka
  // på, och tecken som måste procentkodas är precis det som orsakar det.
  for (let i = 0; i < 50; i += 1) {
    const secret = generateTokenSecret();

    assert.equal(secret.length, 32);
    assert.match(secret, /^[A-Za-z0-9_-]+$/, `"${secret}" är inte URL-säker`);
  }
});

test("två hemligheter är aldrig lika", () => {
  const secrets = new Set(
    Array.from({ length: 500 }, () => generateTokenSecret()),
  );

  assert.equal(secrets.size, 500);
});

test("samma hemlighet ger samma hash", () => {
  // Uppslagningen slår på hashen, så den måste vara deterministisk. Ett salt
  // här hade gjort tokens omöjliga att hitta.
  const secret = generateTokenSecret();

  assert.equal(hashTokenSecret(secret), hashTokenSecret(secret));
});

test("olika hemligheter ger olika hash", () => {
  assert.notEqual(
    hashTokenSecret(generateTokenSecret()),
    hashTokenSecret(generateTokenSecret()),
  );
});

test("hashen avslöjar inte hemligheten", () => {
  // Kärnan i skyddet: den som får läsa tabellen ska inte kunna logga in som
  // någon annan. Samma skäl som att lösenord inte lagras i klartext.
  const secret = generateTokenSecret();
  const hash = hashTokenSecret(secret);

  assert.notEqual(hash, secret);
  assert.equal(hash.includes(secret), false);
  assert.match(hash, /^[A-Za-z0-9_-]+$/);
});

test("varje utfall har ett begripligt besked", () => {
  // Beskeden skiljer på "länken är slut" och "länken var aldrig giltig",
  // eftersom råden är olika.
  const beskrivningar = (
    ["saknas", "ogiltig", "utgangen", "forbrukad"] as const
  ).map(describeAuthTokenFailure);

  for (const text of beskrivningar) {
    assert.ok(text.length > 0);
    // Inga tekniska termer läcker ut till användaren.
    assert.doesNotMatch(text, /token|hash|null|undefined/i);
  }

  assert.equal(new Set(beskrivningar).size, 4, "beskeden ska skilja sig åt");
});

test("verifieringskoden är alltid sex siffror, nollpaddad", () => {
  // "007123" ska inte bli "7123" — formuläret och mejlet visar samma sträng.
  for (let i = 0; i < 200; i += 1) {
    const code = generateVerificationCode();

    assert.equal(code.length, 6);
    assert.match(code, /^[0-9]{6}$/, `"${code}" är inte sex siffror`);
  }
});

test("verifieringskoden varierar", () => {
  const codes = new Set(
    Array.from({ length: 200 }, () => generateVerificationCode()),
  );

  // Utrymmet är bara en miljon möjliga koder, så ett äkta krockprov är inte
  // meningsfullt — men 200 dragningar som alla blir samma tal vore ett tecken
  // på en trasig slumpkälla, inte otur.
  assert.ok(codes.size > 100, `bara ${codes.size} unika av 200 dragningar`);
});

test("samma kod ger samma hash, olika koder ger olika hash", () => {
  assert.equal(hashVerificationCode("123456"), hashVerificationCode("123456"));
  assert.notEqual(hashVerificationCode("123456"), hashVerificationCode("654321"));
});

test("kodens hash avslöjar inte koden", () => {
  const hash = hashVerificationCode("042017");

  assert.notEqual(hash, "042017");
  assert.equal(hash.includes("042017"), false);
});

test("cooldownen räknar ner och stannar på noll", () => {
  const now = new Date("2026-08-14T12:00:00.000Z");

  const nyss = new Date(now.getTime() - 5_000);
  assert.equal(
    resendCooldownRemainingMs(nyss, now),
    RESEND_COOLDOWN_MS - 5_000,
  );

  const gammal = new Date(now.getTime() - RESEND_COOLDOWN_MS - 1_000);
  assert.equal(resendCooldownRemainingMs(gammal, now), 0);

  const precisNu = now;
  assert.equal(resendCooldownRemainingMs(precisNu, now), RESEND_COOLDOWN_MS);
});
