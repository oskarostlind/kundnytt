import assert from "node:assert/strict";
import { test } from "node:test";
import {
  andel,
  arRiksmedium,
  isoDag,
  K_MIN_BOLAG,
  K_MIN_HANDELSER,
  KALLALIAS,
  kallaNamn,
  klararK,
  langtDatum,
  procent,
  redovisaGrupper,
  RIKSMEDIA,
  RIKSMEDIA_NYCKLAR,
  tal,
} from "@/lib/publikStatistik/klassning";

/** sv-SE använder hårt mellanslag (U+00A0) som tusentalsavgränsare. */
const mellanslag = (s: string) => s.replace(/ /g, " ");

test("riksmedielistan är kort, unik och står med domän", () => {
  assert.equal(RIKSMEDIA.length, 8);
  assert.equal(new Set(RIKSMEDIA_NYCKLAR).size, RIKSMEDIA.length);
  for (const m of RIKSMEDIA) {
    assert.match(m.doman, /\.se$/);
    // Nyckeln är domänen utan toppdomän — samma tvätt som SQL:en gör.
    assert.equal(m.doman.replace(/\.se$/, ""), m.nyckel);
  }
});

test("regionala tidningar och finanssajter är inte riksmedia", () => {
  for (const nyckel of ["gp", "sydsvenskan", "nwt", "placera", "börsvärlden", "affärsvärlden", "efn"]) {
    assert.equal(arRiksmedium(nyckel), false, nyckel);
  }
  for (const nyckel of ["di", "svt", "sverigesradio", "tv4"]) {
    assert.equal(arRiksmedium(nyckel), true, nyckel);
  }
});

test("alias pekar aldrig på sig själva och har tvättad vänstersida", () => {
  const franNycklar = new Set<string>();
  for (const [fran, till] of KALLALIAS) {
    assert.notEqual(fran, till);
    assert.equal(fran, fran.toLowerCase(), `${fran} ska vara gemener`);
    assert.doesNotMatch(fran, /\.(se|nu|com)$/, `${fran} ska sakna toppdomän`);
    assert.ok(!franNycklar.has(fran), `${fran} står två gånger`);
    franNycklar.add(fran);
  }
  // Ett alias får inte peka på något som självt är ett alias (ingen kedja).
  for (const [, till] of KALLALIAS) {
    assert.ok(!franNycklar.has(till), `${till} är både mål och alias`);
  }
});

test("varje riksmedium nås också under sitt fulla namn", () => {
  const mal = new Map(KALLALIAS);
  assert.equal(mal.get("dagens industri"), "di");
  assert.equal(mal.get("svt nyheter"), "svt");
  assert.equal(mal.get("sveriges radio"), "sverigesradio");
  assert.equal(mal.get("tv4 nyheterna"), "tv4");
});

test("kallaNamn: känd nyckel får vårt namn, annars tvättad råstavning", () => {
  assert.equal(kallaNamn("di", "di.se"), "Dagens industri");
  assert.equal(kallaNamn("motormagasinet", "https://www.motormagasinet.se/"), "motormagasinet.se");
  assert.equal(kallaNamn("feber", "Feber"), "Feber");
  assert.equal(kallaNamn("okand", null), "okand");
});

test("k-regeln kräver både bolag och händelser", () => {
  assert.equal(klararK({ handelser: K_MIN_HANDELSER, bolag: K_MIN_BOLAG }), true);
  assert.equal(klararK({ handelser: K_MIN_HANDELSER - 1, bolag: 50 }), false);
  assert.equal(klararK({ handelser: 500, bolag: K_MIN_BOLAG - 1 }), false);
});

test("redovisaGrupper: små namngivna rader går till Övriga", () => {
  const r = redovisaGrupper([
    { grupp: "Stockholms län", handelser: 92, bolag: 15 },
    { grupp: "Gotlands län", handelser: 5, bolag: 1 },
    { grupp: "Värmlands län", handelser: 35, bolag: 15 },
    { grupp: null, handelser: 183, bolag: 53 },
  ]);
  assert.deepEqual(
    r.synliga.map((g) => g.grupp),
    ["Stockholms län", "Värmlands län"],
  );
  assert.deepEqual(r.ovriga, { grupp: null, handelser: 188, bolag: 53 });
  assert.equal(r.ejRedovisade, 0);
});

test("redovisaGrupper: Övriga som själv är för liten visas inte", () => {
  const r = redovisaGrupper([
    { grupp: "WON", handelser: 48, bolag: 27 },
    { grupp: "UNKNOWN", handelser: 3, bolag: 1 },
    { grupp: null, handelser: 6, bolag: 4 },
  ]);
  assert.equal(r.synliga.length, 1);
  assert.equal(r.ovriga, null);
  assert.equal(r.ejRedovisade, 9);
});

test("redovisaGrupper: unika bolag summeras aldrig, golvet används", () => {
  // Två små grupper med 9 bolag var kan vara samma 9 bolag.
  const r = redovisaGrupper([
    { grupp: "A", handelser: 15, bolag: 9 },
    { grupp: "B", handelser: 15, bolag: 9 },
  ]);
  assert.equal(r.ovriga, null);
  assert.equal(r.ejRedovisade, 30);
});

test("andel och procent", () => {
  assert.equal(andel(1, 0), null);
  assert.equal(andel(5, 10), 0.5);
  assert.equal(procent(null), "–");
  assert.equal(mellanslag(procent(65 / 1431)), "4,5 %");
  assert.equal(mellanslag(procent(1366 / 1431)), "95 %");
  assert.equal(mellanslag(procent(0)), "0 %");
  assert.equal(mellanslag(procent(1)), "100 %");
});

test("tal i svenskt format", () => {
  assert.equal(mellanslag(tal(1540)), "1 540");
  assert.equal(tal(752), "752");
});

test("datum i Stockholmstid", () => {
  assert.equal(isoDag("2026-12-01T23:30:00.000Z"), "2026-12-02");
  assert.equal(langtDatum("2026-12-01T23:30:00.000Z"), "2 december 2026");
});
