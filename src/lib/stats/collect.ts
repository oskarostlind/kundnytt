import { Prisma } from "@/generated/prisma/client";
import { countUsersByAccess } from "@/lib/admin/userQueries";
import { ACTIVE_SUBSCRIPTION_STATUSES } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";
import {
  addDays,
  fillSeries,
  startOfStockholmDay,
  STATS_TZ,
  STATS_VERSION,
  stockholmDay,
  type Day,
  type Kpi,
  type StatsResponse,
} from "@/lib/stats/contract";
import { getStripeRevenue } from "@/lib/stats/revenue-stripe";

/**
 * Mission Controls siffror för Kundnytt (ARCHITECTURE.md §4.3).
 *
 * Läser bara räkningar — aldrig rader med mejl, namn eller id:n. Användartalen
 * kommer ur samma `countUsersByAccess` som adminpanelens översikt, så att
 * Mission Control och /admin alltid visar samma tal.
 */

export const STATS_PROJECT = "rss-feed";

const DAY_MS = 24 * 60 * 60 * 1000;

type DayCount = { day: Day; n: number };

/**
 * UTC-ögonblicket som en naiv `timestamp`-sträng. `createdAt` är Prismas
 * `TIMESTAMP(3)` utan tidszon, lagrad i UTC — jämförelsen ska ske i samma
 * form och inte bero på sessionens `TimeZone`.
 */
const naiveUtc = (d: Date) => d.toISOString().replace("Z", "");

/** Nya rader per Stockholm-dag i en tabell med `createdAt` (naiv UTC). */
async function createdPerDay(
  table: "User" | "Company",
  from: Date,
): Promise<DayCount[]> {
  const tableSql = Prisma.raw(`"${table}"`);
  return prisma.$queryRaw<DayCount[]>(Prisma.sql`
    SELECT to_char((("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Stockholm')::date, 'YYYY-MM-DD') AS day,
           count(*)::int AS n
    FROM ${tableSql}
    WHERE "createdAt" >= ${naiveUtc(from)}::timestamp
    GROUP BY 1
  `);
}

/** Skickade morgonmejl per leveransdag (`runDate` är redan en Stockholm-dag). */
async function deliveriesPerDay(firstDay: Day): Promise<DayCount[]> {
  return prisma.$queryRaw<DayCount[]>(Prisma.sql`
    SELECT to_char("runDate", 'YYYY-MM-DD') AS day, count(*)::int AS n
    FROM "Delivery"
    WHERE "status" = 'SENT' AND "runDate" >= ${firstDay}::date
    GROUP BY 1
  `);
}

/** Konton som fått minst ett morgonmejl från och med `fromDay`. */
async function activeRecipients(fromDay: Day): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT count(DISTINCT "userId")::int AS n
    FROM "Delivery"
    WHERE "status" = 'SENT' AND "runDate" >= ${fromDay}::date
  `);
  return Number(rows[0]?.n ?? 0);
}

export async function collectStats(now: Date = new Date()): Promise<StatsResponse> {
  const today = stockholmDay(now);
  const firstDay = addDays(today, -30);
  const firstDayStart = startOfStockholmDay(firstDay);

  const revenuePromise = getStripeRevenue(now);

  const [
    access,
    new1d,
    new7d,
    new30d,
    active7d,
    active30d,
    usersPerDay,
    companiesPerDay,
    deliveries,
    companies,
    watches,
    teamsPaying,
  ] = await Promise.all([
    countUsersByAccess(now),
    prisma.user.count({ where: { createdAt: { gte: startOfStockholmDay(today) } } }),
    prisma.user.count({ where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } } }),
    prisma.user.count({ where: { createdAt: { gte: new Date(now.getTime() - 30 * DAY_MS) } } }),
    // Sju resp. trettio leveransdagar inklusive idag.
    activeRecipients(addDays(today, -6)),
    activeRecipients(addDays(today, -29)),
    createdPerDay("User", firstDayStart),
    createdPerDay("Company", firstDayStart),
    deliveriesPerDay(firstDay),
    prisma.company.count(),
    prisma.watch.count(),
    prisma.team.count({
      where: { subscriptionStatus: { in: [...ACTIVE_SUBSCRIPTION_STATUSES] } },
    }),
  ]);

  const { revenue, warnings } = await revenuePromise;

  const kpis: Kpi[] = [
    {
      key: "paying_users",
      label: "Betalande",
      value: access.betalande,
      hint: "prenumeration active, trialing eller past_due",
    },
    { key: "trial_users", label: "Provperiod", value: access.trial },
    { key: "comp_users", label: "Gratis premium", value: access.komp },
    { key: "unverified_users", label: "Overifierade", value: access.overifierade },
    { key: "companies_tracked", label: "Bevakade bolag", value: companies },
    { key: "watches", label: "Bevakningar", value: watches },
    { key: "teams_paying", label: "Betalande team", value: teamsPaying },
  ];

  return {
    version: STATS_VERSION,
    project: STATS_PROJECT,
    generatedAt: now.toISOString(),
    tz: STATS_TZ,
    users: {
      noun: "Prenumeranter",
      total: access.totalt,
      new1d,
      new7d,
      new30d,
      active7d,
      active30d,
    },
    kpis,
    series: [
      { key: "users_new", label: "Nya konton", points: fillSeries(usersPerDay, now) },
      {
        key: "deliveries_sent",
        label: "Skickade morgonmejl",
        points: fillSeries(deliveries, now),
      },
      {
        key: "companies_added",
        label: "Tillagda bolag",
        points: fillSeries(companiesPerDay, now),
      },
    ],
    revenue,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
