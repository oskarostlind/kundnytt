import assert from "node:assert/strict";
import { test } from "node:test";
import { beslutaMorgonfonster, stockholmTimme } from "./morningWindow.ts";

/**
 * Testerna är skrivna i UTC med flit. Det är den enda tid Vercel känner till,
 * och hela poängen med modulen är att översättningen till svensk tid inte ska
 * behöva göras i huvudet av den som läser cron-uttrycket.
 */

test("sommartid: 05 UTC är morgonen, 06 UTC är för sent", () => {
  assert.equal(stockholmTimme(new Date("2026-07-01T05:00:00Z")), 7);
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T05:00:00Z")).run, true);
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T06:00:00Z")).run, false);
});

test("vintertid: samma två uttryck byter roll, utan att schemat ändras", () => {
  assert.equal(stockholmTimme(new Date("2026-11-01T05:00:00Z")), 6);
  assert.equal(beslutaMorgonfonster(new Date("2026-11-01T05:00:00Z")).run, false);
  assert.equal(beslutaMorgonfonster(new Date("2026-11-01T06:00:00Z")).run, true);
});

test("omställningsdygnet får exakt en morgon, inte noll och inte två", () => {
  const dagen = ["2026-10-25T05:00:00Z", "2026-10-25T06:00:00Z"];
  const korningar = dagen.filter(
    (tid) => beslutaMorgonfonster(new Date(tid)).run,
  );

  assert.deepEqual(korningar, ["2026-10-25T06:00:00Z"]);
});

test("varje dygn under ett helt år ger exakt en körning", () => {
  // Ett år räcker för att fånga båda omställningarna. Skulle någon senare
  // ändra schemat till en enda timme fallerar det här testet i stället för
  // produktionen.
  let dygnMedEnKorning = 0;
  const start = Date.UTC(2026, 0, 1);

  for (let dag = 0; dag < 365; dag += 1) {
    const dygn = start + dag * 86_400_000;
    const traffar = [5, 6].filter(
      (utcTimme) =>
        beslutaMorgonfonster(new Date(dygn + utcTimme * 3_600_000)).run,
    );

    assert.equal(traffar.length, 1, `fel antal körningar dag ${dag}`);
    dygnMedEnKorning += 1;
  }

  assert.equal(dygnMedEnKorning, 365);
});

test("en okänd timme kör hellre en gång för mycket", () => {
  // Saknar körtidsmiljön tidszonsdata är en extra no-op billigare än en
  // utebliven morgon.
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T05:00:00Z"), 99).run, false);
  assert.equal(stockholmTimme(new Date("inte ett datum")), null);
  assert.equal(beslutaMorgonfonster(new Date("inte ett datum")).run, true);
});

test("varje dygn ger exakt ett reservförsök, timmen efter morgonen", () => {
  const start = Date.UTC(2026, 0, 1);

  for (let dag = 0; dag < 365; dag += 1) {
    const dygn = start + dag * 86_400_000;
    const beslut = [5, 6, 7].map((utcTimme) =>
      beslutaMorgonfonster(new Date(dygn + utcTimme * 3_600_000)),
    );
    const morgon = beslut.findIndex((b) => b.run);
    const reserv = beslut.findIndex((b) => b.reserve);

    assert.equal(beslut.filter((b) => b.run).length, 1, `morgnar dag ${dag}`);
    assert.equal(beslut.filter((b) => b.reserve).length, 1, `reserver dag ${dag}`);
    assert.equal(reserv, morgon + 1, `reservförsöket ska vara timmen efter, dag ${dag}`);
  }
});

test("vintertid: 07 UTC är reservförsöket, sommartid 06 UTC", () => {
  assert.equal(beslutaMorgonfonster(new Date("2026-12-01T07:00:00Z")).reserve, true);
  assert.equal(beslutaMorgonfonster(new Date("2026-12-01T06:00:00Z")).reserve, false);
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T06:00:00Z")).reserve, true);
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T07:00:00Z")).reserve, false);
  assert.equal(beslutaMorgonfonster(new Date("2026-07-01T07:00:00Z")).run, false);
});
