import assert from "node:assert/strict";
import test from "node:test";
import { describePortfolioLimit } from "@/lib/companies/portfolioCapacity";

test("utan prenumeration pekar texten mot prissidan", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 0,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 0,
  });

  assert.match(text, /prenumeration/i);
  assert.match(text, /prissidan/);
});

test("utgången provperiod säger paus, inte radering", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 12,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 0,
    access: "none",
  });

  assert.match(text, /provperiod/i);
  assert.match(text, /pausad/i);
  assert.match(text, /prissidan/);
});

test("full provperiod pekar mot att teckna en plan, inte uppgradera", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 50,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 50,
    access: "trial",
  });

  assert.match(text, /Provperioden rymmer 50 bolag/);
  assert.match(text, /teckna en plan/i);
});

test("full teampott räknar hela teamets bolag och pekar mot ägaren", () => {
  const text = describePortfolioLimit({
    limit: 1000,
    used: 40,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 600,
    access: "team",
    teamCompaniesUsed: 600,
  });

  assert.match(text, /Teamets pott rymmer 600 bolag/);
  assert.match(text, /600 tillsammans/);
  assert.match(text, /fler platser/i);
});

test("pausad teambetalning pekar mot ägaren, inte mot prissidan", () => {
  const text = describePortfolioLimit({
    limit: 1000,
    used: 40,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 0,
    access: "team",
  });

  assert.match(text, /teamets ägare/i);
  assert.doesNotMatch(text, /prissidan/);
});

test("full plan föreslår gallring eller uppgradering, inte DISCOVERY_CONCURRENCY", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 50,
    usedByOthers: 10,
    remaining: 0,
    planLimit: 50,
  });

  assert.match(text, /Din plan rymmer 50 bolag/);
  assert.match(text, /uppgradera/);
  assert.doesNotMatch(text, /DISCOVERY_CONCURRENCY/);
});

test("den som fyllt budgeten själv får ett råd hen kan följa", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 110,
    usedByOthers: 0,
    remaining: 0,
    planLimit: Number.POSITIVE_INFINITY,
  });

  // Rådet är att höra av sig — kapaciteten är drift, inget kontot själv
  // kan skruva på, och miljövariabler hör inte hemma i användartext.
  assert.match(text, /[Hh]ör av dig/);
  assert.doesNotMatch(text, /DISCOVERY_CONCURRENCY/);
});

test("är budgeten fylld av andra föreslås inte något användaren inte rår över", () => {
  // Det viktiga är vad texten *inte* säger. Att be någon ta bort sina egna
  // bevakningar när det är andra konton som fyllt körningen är ett råd som
  // inte hjälper, och användaren upptäcker det först efter att ha följt det.
  const text = describePortfolioLimit({
    limit: 110,
    used: 5,
    usedByOthers: 105,
    remaining: 0,
    planLimit: 200,
  });

  assert.doesNotMatch(text, /Ta bort/);
  assert.match(text, /full/);
});

test("texten räknar med hela belastningen, inte bara användarens egen", () => {
  const text = describePortfolioLimit({
    limit: 110,
    used: 5,
    usedByOthers: 105,
    remaining: 0,
    planLimit: 200,
  });

  assert.match(text, /110 bolag totalt och 110 bevakas redan/);
});
