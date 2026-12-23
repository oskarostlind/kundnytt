import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  emptySeries,
  fillSeries,
  SERIES_LENGTH,
  startOfStockholmDay,
  stockholmDay,
} from "./contract.ts";
import { tokensMatch, verifyStatsToken } from "./auth.ts";
import {
  aggregateBalanceTransactions,
  buildRevenueBlock,
  computeMrr,
  type BalanceTxLike,
} from "./revenue-stripe.ts";

// Hjälparna bakom `collectStats` (ARCHITECTURE.md §3.6). Själva insamlingen
// kräver databasen och testas med curl mot den driftsatta rutten.

const NU = new Date("2026-10-23T10:00:00Z"); // sommartid, UTC+2

test("stockholmDay räknar dagen i Stockholm, inte i UTC", () => {
  assert.equal(stockholmDay(new Date("2026-10-23T21:59:00Z")), "2026-10-23");
  assert.equal(stockholmDay(new Date("2026-10-23T22:00:00Z")), "2026-10-24");
  // Vintertid: UTC+1.
  assert.equal(stockholmDay(new Date("2026-01-15T22:59:00Z")), "2026-01-15");
  assert.equal(stockholmDay(new Date("2026-01-15T23:00:00Z")), "2026-01-16");
});

test("startOfStockholmDay ger lokal midnatt i UTC, över sommartidsbytet", () => {
  assert.equal(startOfStockholmDay("2026-10-23").toISOString(), "2026-10-22T22:00:00.000Z");
  assert.equal(startOfStockholmDay("2026-10-25").toISOString(), "2026-10-24T22:00:00.000Z");
  assert.equal(startOfStockholmDay("2026-10-26").toISOString(), "2026-10-25T23:00:00.000Z");
  assert.equal(startOfStockholmDay("2026-03-29").toISOString(), "2026-03-28T23:00:00.000Z");
  assert.equal(startOfStockholmDay("2026-03-30").toISOString(), "2026-03-29T22:00:00.000Z");
});

test("addDays går över månads- och årsskiften", () => {
  assert.equal(addDays("2026-10-01", -1), "2026-09-30");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2024-03-01", -1), "2024-02-29");
});

test("emptySeries har exakt 31 stigande noll-dagar som slutar idag", () => {
  const points = emptySeries(NU);
  assert.equal(points.length, SERIES_LENGTH);
  assert.equal(points[0].day, "2026-09-23");
  assert.equal(points[30].day, "2026-10-23");
  assert.ok(points.every((p) => p.value === 0));
  // Över sommartidsbytet blir det ändå 31 unika dagar.
  const dst = emptySeries(new Date("2026-11-05T12:00:00Z"));
  assert.equal(new Set(dst.map((p) => p.day)).size, 31);
});

test("fillSeries lägger in räkningar och ignorerar dagar utanför fönstret", () => {
  const points = fillSeries(
    [
      { day: "2026-10-23", n: 3 },
      { day: "2026-09-23", n: 1 },
      { day: "2026-09-22", n: 99 },
      { day: "2026-10-24", n: 99 },
    ],
    NU,
  );
  assert.equal(points.length, 31);
  assert.equal(points[30].value, 3);
  assert.equal(points[0].value, 1);
  assert.equal(points.reduce((a, p) => a + p.value, 0), 4);
});

const bt = (
  type: string,
  amount: number,
  net: number,
  iso: string,
  currency = "sek",
): BalanceTxLike =>
  ({
    type,
    amount,
    net,
    currency,
    created: Math.floor(new Date(iso).getTime() / 1000),
  }) as BalanceTxLike;

test("Stripe: intäkter och återbetalningar per Stockholm-dag, övrigt ignoreras", () => {
  const { perDay, warnings } = aggregateBalanceTransactions([
    bt("charge", 11900, 11500, "2026-10-22T08:00:00Z"),
    bt("payment", 19900, 19300, "2026-10-22T21:30:00Z"), // 23:30 i Stockholm
    bt("charge", 11900, 11500, "2026-10-22T22:30:00Z"), // 00:30 den 23:e
    bt("refund", -11900, -11900, "2026-10-23T09:00:00Z"),
    bt("payout", -50000, -50000, "2026-10-23T09:00:00Z"),
    bt("stripe_fee", -500, -500, "2026-10-23T09:00:00Z"),
    bt("charge", 1000, 900, "2026-10-23T09:00:00Z", "eur"),
  ]);

  assert.deepEqual(perDay["2026-10-22"], { gross: 31800, net: 30800 });
  assert.deepEqual(perDay["2026-10-23"], { gross: 0, net: -400 });
  assert.deepEqual(warnings, ["stripe: valuta eur räknas inte"]);

  const block = buildRevenueBlock({ perDay, mrr: 0, active: 0 }, NU);
  assert.equal(block.gross31d, 31800);
  assert.equal(block.net31d, 30400);
  assert.equal(block.bySource[0].source, "stripe");
  for (const s of block.series) {
    assert.equal(s.points.length, 31);
    assert.equal(s.unit, "minor");
    assert.ok(s.points.every((p) => Number.isInteger(p.value)));
  }
  assert.deepEqual(
    block.series.map((s) => s.key),
    ["revenue_gross", "revenue_net", "revenue_stripe"],
  );
});

test("Stripe utan data: tom källa, noll-fyllda serier", () => {
  const block = buildRevenueBlock(null, NU);
  assert.deepEqual(block.bySource, []);
  assert.equal(block.mrr, null);
  assert.equal(block.net31d, null);
  assert.equal(block.gross31d, 0);
  assert.equal(block.series[0].points.length, 31);
});

const sub = (
  status: string,
  items: { amount: number | null; qty?: number; interval?: string; count?: number; currency?: string }[],
) => ({
  status,
  items: {
    data: items.map((i) => ({
      quantity: i.qty ?? 1,
      price: {
        unit_amount: i.amount,
        currency: i.currency ?? "sek",
        recurring: {
          interval: (i.interval ?? "month") as "month",
          interval_count: i.count ?? 1,
        },
      },
    })),
  },
});

test("MRR normaliseras till månad, trialing räknas som aktiv men 0 kr", () => {
  const r = computeMrr([
    sub("active", [{ amount: 11900 }]), // START
    sub("active", [{ amount: 19900, qty: 3 }]), // team, tre platser
    sub("active", [{ amount: 120000, interval: "year" }]), // 1 000 kr/mån
    sub("trialing", [{ amount: 11900 }]),
    sub("canceled", [{ amount: 11900 }]),
    sub("active", [{ amount: 500, currency: "usd" }]),
  ]);
  assert.equal(r.mrr, 11900 + 59700 + 10000);
  assert.equal(r.active, 5);
  assert.deepEqual(r.warnings, ["stripe: prenumeration i usd räknas inte i MRR"]);
});

test("verifyStatsToken: bara rätt Bearer släpps igenom, saknad env stänger", () => {
  const req = (auth?: string) =>
    new Request("https://x.test/api/stats?secret=hemlig", {
      headers: auth ? { authorization: auth } : {},
    });
  assert.equal(verifyStatsToken(req("Bearer hemlig"), "hemlig"), true);
  assert.equal(verifyStatsToken(req("bearer hemlig"), "hemlig"), true);
  assert.equal(verifyStatsToken(req("Bearer fel"), "hemlig"), false);
  assert.equal(verifyStatsToken(req(), "hemlig"), false); // ?secret= räknas inte
  assert.equal(verifyStatsToken(req("Bearer hemlig"), undefined), false);
  assert.equal(verifyStatsToken(req("Bearer "), ""), false);
  assert.equal(tokensMatch("abc", "abcd"), false);
});
