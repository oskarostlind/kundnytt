import assert from "node:assert/strict";
import test from "node:test";

import { buildCompanyStatus, lookupLinks, meningsfullaAnstallda, splitByAge } from "./companyFacts.ts";

const NOW = new Date("2026-11-30T07:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

test("en artikel från 2016 hamnar aldrig bland de senaste", () => {
  const items = [2016, 2020, 2024].map((year) => ({
    id: String(year),
    publishedAt: new Date(`${year}-05-01T00:00:00Z`),
    createdAt: NOW,
  }));
  const fresh = { id: "ny", publishedAt: ago(40), createdAt: ago(40) };
  const { recent, older } = splitByAge([...items, fresh], NOW, 365);

  assert.deepEqual(recent.map((item) => item.id), ["ny"]);
  assert.deepEqual(older.map((item) => item.id), ["2016", "2020", "2024"]);
});

test("Läget just nu räknar vunna, förlorade och övriga för sig", () => {
  const status = buildCompanyStatus({
    recentNews: [{ publishedAt: ago(3), createdAt: ago(3) }, { publishedAt: ago(30), createdAt: ago(30) }],
    jobAds: [
      { deadline: ago(-5), publishedAt: ago(2) },
      { deadline: ago(5), publishedAt: ago(20) },
    ],
    recentProcurements: [{ outcome: "WON" }, { outcome: "LOST" }, { outcome: null }, { outcome: "UNKNOWN" }],
    employeeSizeClass: "20–49 anställda",
    now: NOW,
  });

  assert.equal(status.latestNews?.getTime(), ago(3).getTime());
  assert.equal(status.activeJobAds, 1);
  assert.equal(status.expiredJobAds, 1);
  assert.deepEqual(status.procurement, { won: 1, lost: 1, other: 2 });
  assert.equal(status.employees, "20–49 anställda");
});

test("tomt bolag: inget att visa i stället för nollor", () => {
  const status = buildCompanyStatus({
    recentNews: [],
    jobAds: [],
    recentProcurements: [],
    employeeSizeClass: "0 anställda",
    now: NOW,
  });

  assert.equal(status.latestNews, null);
  assert.equal(status.procurement, null);
  assert.equal(status.employees, null);
  assert.equal(meningsfullaAnstallda("Uppgift saknas"), null);
});

test("uppslagslänkarna byggs bara av namn och org.nr", () => {
  const links = lookupLinks("Sterners Specialfabrik AB", "5567316764");

  assert.deepEqual(links.map((link) => link.label), ["Allabolag", "LinkedIn", "Google"]);
  assert.equal(links[0].href, "https://www.allabolag.se/what/556731-6764");
  assert.match(links[1].href, /keywords=Sterners%20Specialfabrik%20AB$/);
  assert.equal(lookupLinks("Ett Bolag AB", null)[0].href, "https://www.allabolag.se/what/Ett%20Bolag%20AB");
});
