import assert from "node:assert/strict";
import { test } from "node:test";
import { CMS_SIDOR } from "./schema.ts";
import { fyllIn, rader, standardtext, tolkaInline } from "./text.ts";

test("schemat håller sig inom sitecms regler", () => {
  const monster = /^[a-z0-9][a-z0-9._-]*$/;
  const slugs = new Set<string>();
  for (const sida of CMS_SIDOR) {
    assert.match(sida.slug, monster, sida.slug);
    assert.ok(!slugs.has(sida.slug), `dubbel sida ${sida.slug}`);
    slugs.add(sida.slug);
    assert.ok(sida.blocks.length <= 200);
    const nycklar = new Set<string>();
    for (const falt of sida.blocks) {
      assert.match(falt.key, monster, `${sida.slug}/${falt.key}`);
      assert.ok(!nycklar.has(falt.key), `dubbel nyckel ${sida.slug}/${falt.key}`);
      nycklar.add(falt.key);
      assert.ok(falt.default, `${sida.slug}/${falt.key} saknar standardtext`);
    }
  }
  assert.ok(CMS_SIDOR.length <= 100);
});

test("standardtext hittar fältet och ger tom sträng för okända", () => {
  assert.equal(standardtext("priser", "intro.rubrik"), "Priser");
  assert.equal(standardtext("priser", "finns-inte"), "");
});

test("fyllIn byter kända platshållare och lämnar okända synliga", () => {
  assert.equal(
    fyllIn("Från {startPris} kr, {okand} kvar", { startPris: 119 }),
    "Från 119 kr, {okand} kvar",
  );
});

test("tolkaInline: fet, länk och vanlig text", () => {
  assert.deepEqual(tolkaInline("Prova **14 dagar** — se [villkoren](/villkor)."), [
    { typ: "text", text: "Prova " },
    { typ: "fet", text: "14 dagar" },
    { typ: "text", text: " — se " },
    { typ: "lank", text: "villkoren", href: "/villkor" },
    { typ: "text", text: "." },
  ]);
});

test("tolkaInline släpper inte igenom farliga länkar eller HTML", () => {
  assert.deepEqual(tolkaInline("[klicka](javascript:alert(1))"), [
    { typ: "text", text: "klicka" },
    { typ: "text", text: ")" },
  ]);
  assert.deepEqual(tolkaInline("[x](//evil.example)"), [{ typ: "text", text: "x" }]);
  assert.deepEqual(tolkaInline("<b>hej</b>"), [{ typ: "text", text: "<b>hej</b>" }]);
});

test("rader delar på radbrytning och hoppar över tomma", () => {
  assert.deepEqual(rader("a\r\n\n b \nc"), ["a", "b", "c"]);
});
