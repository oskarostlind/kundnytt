import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeOrgNumber } from "./orgNumber.ts";
import {
  buildNoticeUrl,
  dedupeNotices,
  parseTedDate,
  pickTitle,
  toProcurementHit,
  type RawTedNotice,
} from "./tedNotice.ts";

const LP_BYGG = normalizeOrgNumber("556541-5097")!;

function notice(overrides: Partial<RawTedNotice> = {}): RawTedNotice {
  return {
    "publication-number": "370779-2026",
    "publication-date": "2026-06-01+02:00",
    "notice-type": "can-standard",
    "winner-identifier": ["5565415097", "556549-0876"],
    "notice-title": {
      swe: "Sverige – Delar av eller kompletta bygg- och anläggningsarbeten – Hantverkstjänster",
      eng: "Sweden – Works for complete or part construction – Hantverkstjänster",
      hun: "Svédország – Teljes vagy részleges magas- és mélyépítési munka – Hantverkstjänster",
    },
    "organisation-name-buyer": { swe: ["Sollentunahem AB"] },
    // Utfallet avgörs av anbudsgivarna och vinnarnamnen — se tedOutcome.ts.
    "organisation-identifier-tenderer": ["5565415097", "556549-0876"],
    "organisation-name-tenderer": { swe: ["LP Bygg AB", "Annan Bygg AB"] },
    "winner-name": { swe: ["LP Bygg AB"] },
    "winner-selection-status": ["selec-w"],
    ...overrides,
  };
}

test("TED:s datumformat är ogiltigt för new Date och måste tolkas", () => {
  assert.equal(Number.isNaN(new Date("2026-06-01+02:00").getTime()), true);

  assert.equal(parseTedDate("2026-06-01+02:00")?.toISOString(), "2026-06-01T00:00:00.000Z");
  assert.equal(parseTedDate("2023-11-27Z")?.toISOString(), "2023-11-27T00:00:00.000Z");
  assert.equal(parseTedDate("2026-06-01")?.toISOString(), "2026-06-01T00:00:00.000Z");
  assert.equal(parseTedDate(undefined), null);
  assert.equal(parseTedDate("i förrgår"), null);
});

test("rubriken tas på svenska, inte på det språk som råkar ligga först", () => {
  // TED skickar rubriken på tjugofyra språk i samma svar. Fel val ger ett
  // morgonmejl på ungerska.
  assert.equal(
    pickTitle(notice()["notice-title"]),
    "Delar av eller kompletta bygg- och anläggningsarbeten – Hantverkstjänster",
  );

  // Utan svenska duger engelska.
  assert.equal(
    pickTitle({ eng: "Sweden – Surgical laser – Laser för urologi" }),
    "Surgical laser – Laser för urologi",
  );
  assert.equal(pickTitle(undefined), null);
});

test("landsledet tas bort, men rubriken styckas inte i delar", () => {
  // Upphandlingsnamn innehåller tankstreck. Splittar man på dem och tar sista
  // biten tappar man halva namnet på var femte notis.
  assert.equal(
    pickTitle({ swe: "Sverige – Städtjänster – Lokalvård – Etapp 2" }),
    "Städtjänster – Lokalvård – Etapp 2",
  );
});

test("en notis där bolaget inte vann blir ingen nyhet", () => {
  // Skillnaden mellan "vann" och "lade anbud" är hela skillnaden. Läser vi fel
  // fält mejlar vi kunden att deras kund vunnit ett kontrakt de förlorat —
  // och `winner-identifier` är just det felaktiga fältet (se tedOutcome.ts).
  const lost = notice({ "winner-name": { swe: ["Annan Bygg AB"] } });

  assert.equal(toProcurementHit(lost, LP_BYGG), null);
  assert.equal(
    toProcurementHit(notice({ "organisation-identifier-tenderer": undefined }), LP_BYGG),
    null,
  );
});

test("vinnaren känns igen oavsett hur TED skrivit numret", () => {
  const hyphenated = notice({ "organisation-identifier-tenderer": ["556541-5097", "556549-0876"] });
  const plain = notice({ "organisation-identifier-tenderer": ["5565415097", "556549-0876"] });

  assert.notEqual(toProcurementHit(hyphenated, LP_BYGG), null);
  assert.notEqual(toProcurementHit(plain, LP_BYGG), null);
});

test("träffen är läsbar för en account manager, inte för en utvecklare", () => {
  const hit = toProcurementHit(notice(), LP_BYGG)!;

  assert.equal(
    hit.title,
    "Tilldelad offentlig upphandling: Delar av eller kompletta bygg- och anläggningsarbeten – Hantverkstjänster",
  );
  assert.equal(
    hit.snippet,
    "Upphandlande myndighet: Sollentunahem AB. Publicerad i TED, notis 370779-2026.",
  );
  assert.equal(hit.url, "https://ted.europa.eu/sv/notice/-/detail/370779-2026");
  assert.equal(hit.publishedAt?.toISOString(), "2026-06-01T00:00:00.000Z");
  assert.equal(hit.sourceDomain, "ted.europa.eu");
});

test("saknad köpare tystar den meningen i stället för att skriva 'null'", () => {
  const hit = toProcurementHit(notice({ "organisation-name-buyer": undefined }), LP_BYGG)!;

  assert.equal(hit.snippet, "Publicerad i TED, notis 370779-2026.");
});

test("utan publiceringsnummer finns ingen stabil URL, alltså ingen nyhet", () => {
  // URL:en är dedupliceringsnyckeln. En notis utan stabil adress skulle mejlas
  // om och om igen.
  assert.equal(toProcurementHit(notice({ "publication-number": undefined }), LP_BYGG), null);
  assert.equal(toProcurementHit(notice({ "notice-title": undefined }), LP_BYGG), null);
});

test("URL:en byggs av publiceringsnumret och kan därför inte glida", () => {
  assert.equal(
    buildNoticeUrl("719501-2023"),
    "https://ted.europa.eu/sv/notice/-/detail/719501-2023",
  );
});

test("samma notis från två frågor räknas en gång", () => {
  // Vi frågar TED en gång per skrivsätt av organisationsnumret, så överlappet
  // är regel och inte undantag.
  const deduped = dedupeNotices([
    notice(),
    notice(),
    notice({ "publication-number": "719501-2023" }),
    notice({ "publication-number": undefined }),
  ]);

  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((n) => n["publication-number"]),
    ["370779-2026", "719501-2023"],
  );
});
