import { NewsItemStatus } from "@/generated/prisma/enums";
import { getMutedDomains } from "@/lib/news/mutedSources";
import { prisma } from "@/lib/prisma";
import {
  buildPortfolioSignals,
  type PortfolioSignalsView,
} from "@/lib/signals/buildSignals";
import {
  JOB_AD_FALLBACK_DAYS,
  NEWS_WINDOW_DAYS,
  TED_WINDOW_DAYS,
  windowStart,
} from "@/lib/signals/definitions";

export type { PortfolioSignalsView, SignalGroup, SignalHit } from "@/lib/signals/buildSignals";

/** Tak per källa — korten är en översikt, inte ett arkiv. */
const MAX_ROWS_PER_SOURCE = 500;

/**
 * Underlaget till signalkorten på Start: tre frågor plus tystade källor.
 * Fönstren i SQL är bara ett grovt förurval — reglerna som avgör (aktiv
 * annons, färsk upphandling, säker nyhet) bor i `buildPortfolioSignals`
 * och `definitions.ts`, delade med filtret på Mina bolag.
 */
export async function getPortfolioSignals(
  userId: string,
  now: Date = new Date(),
): Promise<PortfolioSignalsView> {
  const newsSince = windowStart(now, NEWS_WINDOW_DAYS);
  const tedSince = windowStart(now, TED_WINDOW_DAYS);
  const jobAdSince = windowStart(now, JOB_AD_FALLBACK_DAYS);

  const [news, notices, jobAds, mutedDomains] = await Promise.all([
    prisma.newsItem.findMany({
      where: {
        company: { userId },
        status: { not: NewsItemStatus.REJECTED },
        OR: [
          { publishedAt: { gte: newsSince } },
          { publishedAt: null, createdAt: { gte: newsSince } },
        ],
      },
      select: {
        title: true,
        snippet: true,
        url: true,
        publishedAt: true,
        createdAt: true,
        company: { select: { id: true, name: true } },
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: MAX_ROWS_PER_SOURCE,
    }),
    prisma.procurementNotice.findMany({
      where: {
        company: { userId },
        OR: [
          { publishedAt: { gte: tedSince } },
          { publishedAt: null, createdAt: { gte: tedSince } },
        ],
      },
      select: {
        title: true,
        buyerName: true,
        outcome: true,
        publishedAt: true,
        createdAt: true,
        company: { select: { id: true, name: true } },
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: MAX_ROWS_PER_SOURCE,
    }),
    prisma.jobAd.findMany({
      where: {
        company: { userId },
        OR: [
          { deadline: { gte: now } },
          { deadline: null, publishedAt: { gte: jobAdSince } },
          { deadline: null, publishedAt: null, createdAt: { gte: jobAdSince } },
        ],
      },
      select: {
        headline: true,
        occupation: true,
        publishedAt: true,
        createdAt: true,
        deadline: true,
        company: { select: { id: true, name: true } },
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: MAX_ROWS_PER_SOURCE,
    }),
    getMutedDomains(userId),
  ]);

  const flat = <T extends { company: { id: string; name: string } }>(rows: T[]) =>
    rows.map(({ company, ...rest }) => ({
      ...rest,
      companyId: company.id,
      companyName: company.name,
    }));

  return buildPortfolioSignals({
    news: flat(news),
    notices: flat(notices),
    jobAds: flat(jobAds),
    mutedDomains,
    now,
  });
}
