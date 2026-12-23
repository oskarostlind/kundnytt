import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAdminEmailIn,
  OWNER_EMAIL,
  parseAdminEmails as parseFromEnv,
} from "./adminEmails.ts";

/** Next gör NODE_ENV obligatorisk i ProcessEnv; testerna anger bara admin-variablerna. */
const parseAdminEmails = (env: Record<string, string>) =>
  parseFromEnv(env as NodeJS.ProcessEnv);

/**
 * Grinden till adminpanelen. Testerna här är de enda som står mellan ett
 * stavfel i en miljövariabel och en panel som släpper in fel person — eller
 * som låser ute rätt person. Båda felen är dyra, så båda riktningarna prövas.
 */

test("ägaren är admin även utan miljövariabler", () => {
  // Panelen ska gå att nå direkt efter en deploy, innan någon variabel satts.
  assert.equal(isAdminEmailIn(parseAdminEmails({}), OWNER_EMAIL), true);
});

test("den gamla ADMIN_EMAIL fungerar oförändrad", () => {
  const lista = parseAdminEmails({ ADMIN_EMAIL: "chef@kundnytt.se" });

  assert.equal(isAdminEmailIn(lista, "chef@kundnytt.se"), true);
});

test("ADMIN_EMAILS tar flera adresser", () => {
  const lista = parseAdminEmails({
    ADMIN_EMAILS: "a@x.se, b@y.se;c@z.se",
  });

  assert.equal(isAdminEmailIn(lista, "a@x.se"), true);
  assert.equal(isAdminEmailIn(lista, "b@y.se"), true);
  assert.equal(isAdminEmailIn(lista, "c@z.se"), true);
});

test("skiftläge och blanksteg avgör inte behörigheten", () => {
  const lista = parseAdminEmails({ ADMIN_EMAILS: "  Chef@Kundnytt.SE  " });

  assert.equal(isAdminEmailIn(lista, "chef@kundnytt.se"), true);
  assert.equal(isAdminEmailIn(lista, " CHEF@KUNDNYTT.SE "), true);
});

test("en främmande adress släpps aldrig in", () => {
  const lista = parseAdminEmails({ ADMIN_EMAIL: "chef@kundnytt.se" });

  assert.equal(isAdminEmailIn(lista, "angripare@example.com"), false);
});

test("tomt, null och odefinierat är inte admin", () => {
  const lista = parseAdminEmails({ ADMIN_EMAILS: "a@x.se" });

  // Den viktigaste raden i filen: en utloggad besökare har ingen adress, och
  // det får aldrig råka matcha en tom post i listan.
  assert.equal(isAdminEmailIn(lista, null), false);
  assert.equal(isAdminEmailIn(lista, undefined), false);
  assert.equal(isAdminEmailIn(lista, ""), false);
  assert.equal(isAdminEmailIn(lista, "   "), false);
});

test("skräp i variabeln blir inte en post som matchar", () => {
  // En halv rad utan @ ska slängas, inte bli en adress någon kan träffa.
  const lista = parseAdminEmails({ ADMIN_EMAILS: ",,  ,inte-en-adress, ," });

  assert.deepEqual(lista, [OWNER_EMAIL]);
  assert.equal(isAdminEmailIn(lista, "inte-en-adress"), false);
});

test("samma adress i båda variablerna ger inte en dubblett", () => {
  const lista = parseAdminEmails({
    ADMIN_EMAIL: "chef@kundnytt.se",
    ADMIN_EMAILS: "CHEF@kundnytt.se",
  });

  assert.equal(lista.filter((e) => e === "chef@kundnytt.se").length, 1);
});
