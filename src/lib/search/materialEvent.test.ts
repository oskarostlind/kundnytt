import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyMaterialEvent } from "./materialEvent.ts";

test("förvärv räknas som materiell händelse", () => {
  const result = classifyMaterialEvent(
    "Hyundai förvärvar svensk laddbolag för 2 miljarder",
  );
  assert.equal(result.isMaterial, true);
  assert.deepEqual(result.categories, ["forvarv"]);
});

test("varsel räknas som materiell händelse", () => {
  const result = classifyMaterialEvent(
    "Hyundai varslar 200 anställda vid fabriken i Vietnam",
  );
  assert.equal(result.isMaterial, true);
  assert.ok(result.categories.includes("personal"));
});

test("konkurs räknas som materiell händelse", () => {
  const result = classifyMaterialEvent(
    "Återförsäljaren i konkurs efter svikande försäljning",
  );
  assert.equal(result.isMaterial, true);
  assert.ok(result.categories.includes("konkurs"));
});

test("vd-byte räknas, men avdelning gör det inte", () => {
  const vdByte = classifyMaterialEvent("Hyundai byter vd efter sju år");
  assert.equal(vdByte.isMaterial, true);
  assert.ok(vdByte.categories.includes("ledning"));

  const avdelning = classifyMaterialEvent(
    "Ny avdelning öppnar på huvudkontoret",
  );
  assert.equal(avdelning.categories.includes("ledning"), false);
});

test("större order räknas, även hopskrivet", () => {
  const result = classifyMaterialEvent("Hyundai får jätteorder från SL");
  assert.equal(result.isMaterial, true);
  assert.ok(result.categories.includes("affar"));
});

test("nyemission räknas som materiell händelse", () => {
  const result = classifyMaterialEvent("Bolaget gör nyemission på 500 miljoner");
  assert.equal(result.isMaterial, true);
  assert.ok(result.categories.includes("kapital"));
});

test("expansion räknas som materiell händelse", () => {
  const result = classifyMaterialEvent("Hyundai etablerar sig i Norrland");
  assert.equal(result.isMaterial, true);
  assert.ok(result.categories.includes("expansion"));
});

test("produkt- och kampanjnyheter filtreras bort", () => {
  const productLaunch = classifyMaterialEvent(
    "Hyundai Ioniq 6 N – galet kul eller bara fånig?",
  );
  assert.equal(productLaunch.isMaterial, false);

  const leaseCampaign = classifyMaterialEvent(
    "Hyundai's $199 Elantra Lease Gives the Toyota Corolla a Real Fight",
  );
  assert.equal(leaseCampaign.isMaterial, false);

  const consumerTest = classifyMaterialEvent(
    "Hyundai Kona vs Toyota C-HR: vilken hybrid-SUV vinner testet",
  );
  assert.equal(consumerTest.isMaterial, false);
});

test("sportreferat filtreras bort", () => {
  const result = classifyMaterialEvent(
    "Jeonbuk Hyundai Motors FC: mål per 90, räddningar per match",
  );
  assert.equal(result.isMaterial, false);
});

test("matchning är skiftlägesokänslig", () => {
  const result = classifyMaterialEvent("BOLAGET GÅR I KONKURS");
  assert.equal(result.isMaterial, true);
});
