// stats-contract.ts — Mission Control stats-kontrakt v1. Inga personuppgifter: bara aggregerade tal.
//
// Kopia av kontraktet i marketing-portalens `src/lib/mission/stats-contract.ts`
// (ARCHITECTURE.md §1). Ändras det här ska `version` bumpas och alla kopior
// uppdateras — det finns ingen delad paketering, med flit.

export const STATS_VERSION = 1 as const;

/** "YYYY-MM-DD" i Europe/Stockholm. */
export type Day = string;

export type SeriesPoint = { day: Day; value: number };

export type Series = {
  /** Stabil nyckel, snake_case, t.ex. "users_new", "quotes", "revenue_gross". */
  key: string;
  label: string; // svensk visningstext
  unit?: "count" | "minor" | "pct"; // default "count". "minor" = minsta valutaenhet (öre) för intäkter.
  /** Exakt 31 punkter: de senaste 30 hela Stockholm-dagarna + dagens (partiella) dag, stigande, noll-fyllda. */
  points: SeriesPoint[];
};

export type Kpi = {
  key: string;
  label: string;
  value: number; // alltid ett tal; valuta i minor units (öre)
  unit?: "count" | "minor" | "pct";
  hint?: string; // kort förklaring, visas som title/underrad
};

export type UsersBlock = {
  /** Vad "användare" betyder i det här projektet. */
  noun: string;
  total: number;
  new1d: number; // registrerade idag (Stockholm-dag, partiell)
  new7d: number; // rullande: createdAt >= now − 7×24 h
  new30d: number; // rullande: createdAt >= now − 30×24 h
  active7d: number | null; // null = mäts inte
  active30d: number | null;
};

export type RevenueSource = "stripe" | "admob" | "appstore";

export type RevenueBlock = {
  currency: "SEK";
  gross31d: number; // öre, summa av series.points (gross)
  net31d: number | null;
  mrr: number | null; // öre
  activeSubscriptions: number | null;
  bySource: {
    source: RevenueSource;
    gross31d: number;
    net31d: number | null;
    lagDays: number;
    hint?: string;
  }[];
  /** "revenue_gross", "revenue_net", och per källa "revenue_stripe" … unit "minor". */
  series: Series[];
};

export type StatsResponse = {
  version: typeof STATS_VERSION;
  /** Vercel-projektnamnet. */
  project: string;
  generatedAt: string; // ISO-8601
  tz: "Europe/Stockholm";
  users: UsersBlock | null;
  kpis: Kpi[];
  series: Series[];
  revenue: RevenueBlock | null;
  sites?: Record<string, { users: null; kpis: Kpi[]; series: Series[] }>;
  /** Ickefatala fel per källa — bara fasta texter/felkoder. */
  warnings?: string[];
};

// ---------------------------------------------------------------------------
// Dag-hjälpare. Alla dagar är kalenderdagar i Europe/Stockholm.
// ---------------------------------------------------------------------------

export const STATS_TZ = "Europe/Stockholm" as const;

/** Antal punkter i varje serie: idag − 30 … idag. */
export const SERIES_LENGTH = 31;

const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: STATS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" för ögonblicket `d`, sett från Stockholm. */
export const stockholmDay = (d: Date): Day => DAY_FORMAT.format(d);

/** Kalenderaritmetik på en "YYYY-MM-DD"-sträng (tidszonsfri). */
export function addDays(day: Day, delta: number): Day {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return t.toISOString().slice(0, 10);
}

/** De 31 dagarna idag − 30 … idag (Stockholm), stigande. */
export function seriesDays(now: Date = new Date()): Day[] {
  const today = stockholmDay(now);
  return Array.from({ length: SERIES_LENGTH }, (_, i) =>
    addDays(today, i - (SERIES_LENGTH - 1)),
  );
}

/** 31 dagar: idag − 30 … idag (Stockholm), noll-fyllda. */
export function emptySeries(now: Date = new Date()): SeriesPoint[] {
  return seriesDays(now).map((day) => ({ day, value: 0 }));
}

/**
 * Stockholms UTC-offset i minuter vid ögonblicket `at` (60 eller 120).
 * Läser "GMT+1"/"GMT+2" ur Intl i stället för att hårdkoda sommartidsregler.
 */
function stockholmOffsetMinutes(at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", {
    timeZone: STATS_TZ,
    timeZoneName: "shortOffset",
  })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const match = part?.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** Start av Stockholm-dagen `day` som UTC-Date (för WHERE createdAt >= …). */
export function startOfStockholmDay(day: Day): Date {
  const [y, m, d] = day.split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  // Offseten gäller vid lokal midnatt; mät den nära gissningen och justera.
  // Sommartidsbytet sker kl 02/03, så midnatt är aldrig tvetydig.
  const guess = new Date(utcMidnight - stockholmOffsetMinutes(new Date(utcMidnight)) * 60_000);
  return new Date(utcMidnight - stockholmOffsetMinutes(guess) * 60_000);
}

/**
 * Lägger räkningar per dag på en noll-fylld 31-dagarsserie. Dagar utanför
 * fönstret ignoreras; en dag som saknas blir 0.
 */
export function fillSeries(
  rows: Iterable<{ day: Day; n: number }>,
  now: Date = new Date(),
): SeriesPoint[] {
  const points = emptySeries(now);
  const index = new Map(points.map((p, i) => [p.day, i]));
  for (const row of rows) {
    const i = index.get(row.day);
    if (i !== undefined) points[i].value += Number(row.n) || 0;
  }
  return points;
}

/** Summan av en series punkter. */
export const sumPoints = (points: SeriesPoint[]): number =>
  points.reduce((acc, p) => acc + p.value, 0);
