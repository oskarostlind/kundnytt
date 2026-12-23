import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NOTE_MAX_LENGTH,
  isMutableDomain,
  isMutedUrl,
  isReportReason,
  normalizeNote,
  offersMute,
  sourceDomainOf,
} from "./reportPolicy.ts";

test("domänen normaliseras utan www och i gemener", () => {
  assert.equal(sourceDomainOf("https://WWW.Norran.se/artikel/1"), "norran.se");
  assert.equal(sourceDomainOf("https://sub.norran.se/x"), "sub.norran.se");
});

test("en oläslig adress ger null i stället för att kasta", () => {
  // Adresserna kommer ur externa flöden. En trasig sådan får inte ta ner
  // rapportpanelen för en artikel som ändå ska gå att rapportera.
  assert.equal(sourceDomainOf("inte-en-url"), null);
});

test("news.google.com erbjuds aldrig som tystbar källa", () => {
  // Bakom adressen ligger varje svensk tidning — se NEVER_MUTABLE_DOMAINS.
  assert.equal(isMutableDomain("news.google.com"), false);
  assert.equal(isMutableDomain("norran.se"), true);
  assert.equal(isMutableDomain(null), false);
});

test("bara anledningar som pekar på källan erbjuder tystning", () => {
  assert.equal(offersMute("SPAM_SOURCE", "norran.se"), true);
  assert.equal(offersMute("WRONG_COMPANY", "norran.se"), true);
  assert.equal(offersMute("BROKEN_LINK", "norran.se"), true);

  // "Ointressant" säger ingenting om sajten: samma tidning skriver om varsel
  // och om hundutställningar.
  assert.equal(offersMute("NOT_RELEVANT", "norran.se"), false);
  assert.equal(offersMute("OLD_NEWS", "norran.se"), false);
  assert.equal(offersMute("OTHER", "norran.se"), false);
});

test("en tystbar anledning på en otystbar domän erbjuder ändå ingenting", () => {
  // Ett erbjudande som inte går att uppfylla är värre än inget: användaren
  // kryssar i rutan och tror att något hänt.
  assert.equal(offersMute("SPAM_SOURCE", "news.google.com"), false);
});

test("skräp i anledningsfältet passerar inte", () => {
  assert.equal(isReportReason("SPAM_SOURCE"), true);
  assert.equal(isReportReason("HÄRLIGT"), false);
  assert.equal(isReportReason(undefined), false);
  assert.equal(isReportReason(null), false);
});

test("tom fritext blir null, inte tom sträng", () => {
  // Adminvyn frågar "finns det något att läsa här". "" svarar ja varje gång.
  assert.equal(normalizeNote("   "), null);
  assert.equal(normalizeNote(""), null);
  assert.equal(normalizeNote(undefined), null);
  assert.equal(normalizeNote("  fel bolag  "), "fel bolag");
});

test("fritexten kapas i stället för att avvisas", () => {
  const long = "a".repeat(NOTE_MAX_LENGTH + 500);
  const saved = normalizeNote(long);

  // Kapning och inte fel: den som skrev för mycket ska inte förlora allt.
  assert.equal(saved?.length, NOTE_MAX_LENGTH);
});

test("en tystad domän tystar också sina underdomäner", () => {
  const muted = new Set(["norran.se"]);

  // Den som tystar norran.se menar tidningen, inte värdnamnet. En användare
  // som fortsätter få träffar från en källa de tystat drar rimligen
  // slutsatsen att funktionen är trasig.
  assert.equal(isMutedUrl("https://www.norran.se/a", muted), true);
  assert.equal(isMutedUrl("https://sport.norran.se/a", muted), true);
});

test("tystningen svepar inte uppåt", () => {
  const muted = new Set(["sport.norran.se"]);

  // Det smalare valet ska gå att göra utan att ta med resten av tidningen.
  assert.equal(isMutedUrl("https://sport.norran.se/a", muted), true);
  assert.equal(isMutedUrl("https://norran.se/a", muted), false);
});

test("en domän som bara slutar likadant är inte tystad", () => {
  // "vinorran.se" slutar på "norran.se" som sträng men är en annan sajt.
  // Punkten i suffixmatchningen är hela skyddet mot det.
  assert.equal(
    isMutedUrl("https://vinorran.se/a", new Set(["norran.se"])),
    false,
  );
});

test("utan tystade källor svarar filtret utan att tolka adressen", () => {
  // Vanliga fallet, och det körs en gång per artikel i varje leverans.
  assert.equal(isMutedUrl("inte-en-url", new Set()), false);
});

test("en otolkbar adress tystas aldrig av misstag", () => {
  assert.equal(isMutedUrl("inte-en-url", new Set(["norran.se"])), false);
});
