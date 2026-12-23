import type Stripe from "stripe";
import { getStripe, stripeConfigured } from "@/lib/billing/stripe";
import {
  addDays,
  fillSeries,
  startOfStockholmDay,
  stockholmDay,
  sumPoints,
  type Day,
  type RevenueBlock,
} from "@/lib/stats/contract";

/**
 * Stripe-intäkter för Mission Control (ARCHITECTURE.md §3.4).
 *
 * Läser bara `amount/net/type/created/currency` ur balance transactions och
 * pris/antal ur prenumerationerna — aldrig kunduppgifter. Resultatet cachas i
 * processen en timme; vid fel visas cachat värde upp till ett dygn, annars
 * faller källan bort med en varning. Stripe får aldrig fälla hela svaret.
 */

/** Typer som är intäkt. */
const INCOME_TYPES = new Set<string>(["charge", "payment"]);

/** Typer som drar från intäkten (beloppen är redan negativa). */
const DEDUCTION_TYPES = new Set<string>([
  "refund",
  "payment_refund",
  "payment_failure_refund",
  "adjustment",
  "dispute",
]);

/** Max sidor à 100 innan vi slutar bläddra och varnar. */
const MAX_PAGES = 10;
const PAGE_SIZE = 100;

const FRESH_MS = 60 * 60 * 1000;
const STALE_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4000;
const TOTAL_TIMEOUT_MS = 4500;

type DayTotals = { gross: number; net: number };

export type BalanceTxLike = Pick<
  Stripe.BalanceTransaction,
  "amount" | "net" | "type" | "created" | "currency"
>;

/**
 * Summerar balance transactions per Stockholm-dag. Ren funktion, testad.
 * Belopp i öre. Annan valuta än SEK räknas inte (kontot avräknas i SEK) men
 * ger en varning per valuta.
 */
export function aggregateBalanceTransactions(txs: Iterable<BalanceTxLike>): {
  perDay: Record<Day, DayTotals>;
  warnings: string[];
} {
  const perDay: Record<Day, DayTotals> = {};
  const foreign = new Set<string>();

  for (const bt of txs) {
    const income = INCOME_TYPES.has(bt.type);
    if (!income && !DEDUCTION_TYPES.has(bt.type)) continue;

    if (bt.currency.toLowerCase() !== "sek") {
      foreign.add(bt.currency.toLowerCase());
      continue;
    }

    const day = stockholmDay(new Date(bt.created * 1000));
    const totals = (perDay[day] ??= { gross: 0, net: 0 });
    totals.gross += bt.amount;
    totals.net += bt.net;
  }

  return {
    perDay,
    warnings: [...foreign].sort().map((cur) => `stripe: valuta ${cur} räknas inte`),
  };
}

export type SubscriptionLike = {
  status: string;
  items: {
    data: {
      quantity?: number | null;
      price: Pick<Stripe.Price, "unit_amount" | "currency"> & {
        recurring: Pick<Stripe.Price.Recurring, "interval" | "interval_count"> | null;
      };
    }[];
  };
};

/** Faktor från en debiteringsperiod till en månad. */
function monthlyFactor(interval: string, count: number): number {
  const n = count > 0 ? count : 1;
  switch (interval) {
    case "month":
      return 1 / n;
    case "year":
      return 1 / (12 * n);
    case "week":
      return 4.33 / n;
    case "day":
      return 30 / n;
    default:
      return 0;
  }
}

/**
 * MRR i öre (listpris × antal, normaliserat till månad) och antal aktiva
 * prenumerationer. `trialing` räknas som aktiv men med 0 kr. Ren funktion.
 */
export function computeMrr(subs: Iterable<SubscriptionLike>): {
  mrr: number;
  active: number;
  warnings: string[];
} {
  let mrr = 0;
  let active = 0;
  const foreign = new Set<string>();

  for (const sub of subs) {
    if (sub.status !== "active" && sub.status !== "trialing") continue;
    active += 1;
    if (sub.status === "trialing") continue;

    for (const item of sub.items.data) {
      const price = item.price;
      if (!price.recurring || price.unit_amount == null) continue;
      if (price.currency.toLowerCase() !== "sek") {
        foreign.add(price.currency.toLowerCase());
        continue;
      }
      mrr +=
        price.unit_amount *
        (item.quantity ?? 1) *
        monthlyFactor(price.recurring.interval, price.recurring.interval_count);
    }
  }

  return {
    mrr: Math.round(mrr),
    active,
    warnings: [...foreign].sort().map((cur) => `stripe: prenumeration i ${cur} räknas inte i MRR`),
  };
}

// ---------------------------------------------------------------------------
// Hämtning + cache
// ---------------------------------------------------------------------------

type StripeSnapshot = {
  perDay: Record<Day, DayTotals>;
  mrr: number;
  active: number;
  warnings: string[];
  fetchedAt: number;
};

const cacheHolder = globalThis as unknown as {
  __kundnyttStatsStripe?: StripeSnapshot;
};

async function fetchStripeSnapshot(now: Date): Promise<StripeSnapshot> {
  const stripe = getStripe();
  const opts = { timeout: REQUEST_TIMEOUT_MS, maxNetworkRetries: 0 };
  const from = startOfStockholmDay(addDays(stockholmDay(now), -30));
  const warnings: string[] = [];

  const collect = async <T>(
    iterable: AsyncIterable<T>,
    what: string,
  ): Promise<T[]> => {
    const rows: T[] = [];
    for await (const row of iterable) {
      if (rows.length >= MAX_PAGES * PAGE_SIZE) {
        warnings.push(`stripe: ${what} avkortade efter ${MAX_PAGES} sidor`);
        break;
      }
      rows.push(row);
    }
    return rows;
  };

  const [txs, activeSubs, trialingSubs] = await Promise.all([
    collect(
      stripe.balanceTransactions.list(
        { created: { gte: Math.floor(from.getTime() / 1000) }, limit: PAGE_SIZE },
        opts,
      ),
      "transaktioner",
    ),
    collect(
      stripe.subscriptions.list({ status: "active", limit: PAGE_SIZE }, opts),
      "prenumerationer",
    ),
    collect(
      stripe.subscriptions.list({ status: "trialing", limit: PAGE_SIZE }, opts),
      "prenumerationer",
    ),
  ]);

  const agg = aggregateBalanceTransactions(txs);
  const mrr = computeMrr([...activeSubs, ...trialingSubs]);

  return {
    perDay: agg.perDay,
    mrr: mrr.mrr,
    active: mrr.active,
    warnings: [...warnings, ...agg.warnings, ...mrr.warnings],
    fetchedAt: now.getTime(),
  };
}

/** Felkod utan detaljer — inga meddelanden från Stripe ut i svaret. */
function errorCode(err: unknown): string {
  if (err && typeof err === "object" && "type" in err) {
    const type = (err as { type?: unknown }).type;
    if (typeof type === "string" && /^[A-Za-z]+$/.test(type)) return type;
  }
  return "fel";
}

/** Bygger revenue-blocket för Stripe ur en ögonblicksbild (eller ingen). */
export function buildRevenueBlock(
  snapshot: Pick<StripeSnapshot, "perDay" | "mrr" | "active"> | null,
  now: Date = new Date(),
): RevenueBlock {
  const entries = Object.entries(snapshot?.perDay ?? {});
  const gross = fillSeries(entries.map(([day, t]) => ({ day, n: t.gross })), now);
  const net = fillSeries(entries.map(([day, t]) => ({ day, n: t.net })), now);
  const gross31d = sumPoints(gross);
  const net31d = sumPoints(net);

  return {
    currency: "SEK",
    gross31d,
    net31d: snapshot ? net31d : null,
    mrr: snapshot ? snapshot.mrr : null,
    activeSubscriptions: snapshot ? snapshot.active : null,
    bySource: snapshot
      ? [
          {
            source: "stripe",
            gross31d,
            net31d,
            lagDays: 0,
            hint: "brutto som Stripe ser det; netto efter avgifter och återbetalningar",
          },
        ]
      : [],
    series: [
      { key: "revenue_gross", label: "Intäkter (brutto)", unit: "minor", points: gross },
      { key: "revenue_net", label: "Intäkter (netto)", unit: "minor", points: net },
      {
        key: "revenue_stripe",
        label: "Stripe",
        unit: "minor",
        points: gross.map((p) => ({ ...p })),
      },
    ],
  };
}

/**
 * Revenue-blocket med varningar. Kastar aldrig: saknad nyckel eller fel hos
 * Stripe ger ett block utan källan plus en varning (eller cachade tal).
 */
export async function getStripeRevenue(
  now: Date = new Date(),
): Promise<{ revenue: RevenueBlock; warnings: string[] }> {
  if (!stripeConfigured()) {
    return {
      revenue: buildRevenueBlock(null, now),
      warnings: ["stripe: STRIPE_SECRET_KEY saknas"],
    };
  }

  const cached = cacheHolder.__kundnyttStatsStripe;
  if (cached && now.getTime() - cached.fetchedAt < FRESH_MS) {
    return { revenue: buildRevenueBlock(cached, now), warnings: cached.warnings };
  }

  try {
    // Bläddring över flera sidor kan överskrida per-anropsgränsen; hela
    // hämtningen får ett eget tak så att svaret håller sig under 5 s.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fresh = await Promise.race([
      fetchStripeSnapshot(now),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Object.assign(new Error("timeout"), { type: "timeout" })),
          TOTAL_TIMEOUT_MS,
        );
      }),
    ]).finally(() => clearTimeout(timer));
    cacheHolder.__kundnyttStatsStripe = fresh;
    return { revenue: buildRevenueBlock(fresh, now), warnings: fresh.warnings };
  } catch (err) {
    const code = errorCode(err);
    console.warn(`[stats] Stripe misslyckades (${code})`);
    if (cached && now.getTime() - cached.fetchedAt < STALE_MS) {
      return {
        revenue: buildRevenueBlock(cached, now),
        warnings: [...cached.warnings, `stripe: ${code}, visar cachade tal`],
      };
    }
    return { revenue: buildRevenueBlock(null, now), warnings: [`stripe: ${code}`] };
  }
}
