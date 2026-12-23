import { NewsItemStatus } from "@/generated/prisma/enums";
import { buildFeed, type FeedRow } from "@/lib/feed/buildFeed";
import { getMutedDomains } from "@/lib/news/mutedSources";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Tak i frågan. Flödet visar högst några hundra rader, men
 * nyheterna filtreras på säkerhet först efter läsningen — så frågan måste
 * läsa fler än den visar.
 */
const MAX_ROWS_PER_SOURCE = 1_000;

export interface StartFeedOptions {
  windowDays: number;
  limit: number;
  includeFoundSince?: Date | null;
  now?: Date;
}

/**
 * Underlaget till startsidans nyhetslista: en fråga och användarens
 * tystade källor, sedan `buildFeed` som avgör vad som visas.
 *
 * Fönstret i SQL är det vidaste av publicerings- och sparfönstret: en rad
 * som hittades nyss kan vara publicerad långt före fönstret, och den ska med
 * när `includeFoundSince` är satt.
 */
export async function getStartFeed(
  userId: string,
  options: StartFeedOptions,
): Promise<FeedRow[]> {
  const now = options.now ?? new Date();
  const since = new Date(now.getTime() - options.windowDays * DAY_MS);
  const foundSince = options.includeFoundSince ?? null;
  const dateWindow = [
    { publishedAt: { gte: since } },
    { publishedAt: null, createdAt: { gte: since } },
    ...(foundSince ? [{ createdAt: { gte: foundSince } }] : []),
  ];

  const [news, mutedDomains] = await Promise.all([
    prisma.newsItem.findMany({
      where: {
        company: { userId },
        status: { not: NewsItemStatus.REJECTED },
        OR: dateWindow,
      },
      select: {
        id: true,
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
    getMutedDomains(userId),
  ]);

  return buildFeed({
    news: news.map(({ company, ...item }) => ({
      ...item,
      companyId: company.id,
      companyName: company.name,
    })),
    mutedDomains,
    now,
    windowDays: options.windowDays,
    limit: options.limit,
    includeFoundSince: foundSince,
  });
}
