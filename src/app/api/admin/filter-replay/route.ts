import { NextResponse } from "next/server";
import { DeliveryStatus, NewsItemStatus } from "@/generated/prisma/enums";
import {
  addToTotal,
  emptyTally,
  REPLAY_SIMPLIFICATIONS,
  replayUser,
  resolveReplayConfig,
  type ReplayArticle,
  type ReplayDelivery,
  type ReplayWatch,
  type UserReplayResult,
} from "@/lib/admin/filterReplay";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { parseMatchMode } from "@/lib/search/matchMode";
import { resolveSensitivity } from "@/lib/search/sensitivity";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { prisma } from "@/lib/prisma";
import { formatErrorMessage } from "@/lib/utils/formatError";

// Samma generösa tak som backfillen: rutten läser hela fönstrets artiklar och
// kör relevansfiltret på varje rad, och den körs för hand, inte i drift.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 *   GET /api/admin/filter-replay?secret=…
 *   GET /api/admin/filter-replay?secret=…&days=30&user=anna@exempel.se
 *   GET /api/admin/filter-replay?secret=…&examples=40
 *
 * Svarar på: *hur hade de senaste N dagarnas morgonmejl sett ut med dagens
 * filter och leveransminne?* Logiken bor i `lib/admin/filterReplay.ts`; här
 * finns bara läsningen. **Skyddad med `CRON_SECRET`** som övriga adminrutter,
 * med `?secret=` för verktyg som inte kan sätta headers. Rutten skriver
 * aldrig till databasen — bara `findMany`.
 *
 * Parametrar, alla valfria:
 */

const DEFAULT_DAYS = 60;
const MAX_DAYS = 180;
const DEFAULT_EXAMPLES = 15;
const MAX_EXAMPLES = 100;
const MS_PER_DAY = 86_400_000;
const URL_CHUNK = 1_000;

const ARTICLE_MARGIN_MS = 2 * MS_PER_DAY;

function positiveInt(raw: string | null, fallback: number, max: number): number {
  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0
    ? Math.min(Math.floor(parsed), max)
    : fallback;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }

  return result;
}

interface DeliveryRow {
  id: string;
  userId: string;
  runDate: Date;
  sinceAt: Date;
  coveredUntil: Date;
  sentAt: Date | null;
  jobAdCount: number;
}

async function replayOne(
  userId: string,
  rows: readonly DeliveryRow[],
  windowStart: Date,
  config: ReturnType<typeof resolveReplayConfig>,
): Promise<UserReplayResult | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, newsSensitivity: true },
  });

  if (!user) {
    return null;
  }

  const [watchRows, companies, mutedSources, judgedStates] = await Promise.all([
    prisma.watch.findMany({
      where: { userId },
      select: {
        subjectId: true,
        label: true,
        createdAt: true,
        subject: { select: { key: true } },
      },
    }),
    prisma.company.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        newsSensitivity: true,
        matchMode: true,
      },
    }),
    prisma.mutedSource.findMany({
      where: { userId },
      select: { domain: true, createdAt: true },
    }),
    prisma.articleState.findMany({
      where: { userId, status: { not: NewsItemStatus.PENDING } },
      select: { articleId: true, updatedAt: true },
    }),
  ]);

  const companiesByKey = new Map<string, typeof companies>();

  for (const company of companies) {
    const key = companyMatchKey(company.name);
    companiesByKey.set(key, [...(companiesByKey.get(key) ?? []), company]);
  }

  const subjectByCompanyId = new Map<string, string>();
  const watches: ReplayWatch[] = watchRows.map((watch) => {
    const matching = companiesByKey.get(watch.subject.key) ?? [];
    const company = matching[0] ?? null;

    for (const row of matching) {
      subjectByCompanyId.set(row.id, watch.subjectId);
    }

    return {
      subjectId: watch.subjectId,
      companyName: company?.name ?? watch.label,
      createdAt: company?.createdAt ?? watch.createdAt,
      sensitivity: resolveSensitivity(company?.newsSensitivity, user.newsSensitivity),
      matchMode: parseMatchMode(company?.matchMode),
    };
  });

  if (watches.length === 0) {
    return replayUser(
      {
        email: user.email,
        watches,
        articles: [],
        deliveries: toReplayDeliveries(rows, windowStart),
        mutedSources,
      },
      config,
    );
  }

  const earliest = Math.min(...rows.map((row) => row.sinceAt.getTime()));
  const latest = Math.max(...rows.map((row) => row.coveredUntil.getTime()));

  // En fråga för hela fönstret, inte en per leverans.
  const articles = await prisma.article.findMany({
    where: {
      subjectId: { in: watches.map((watch) => watch.subjectId) },
      createdAt: {
        gt: new Date(earliest - ARTICLE_MARGIN_MS),
        lte: new Date(latest + ARTICLE_MARGIN_MS),
      },
    },
    select: {
      id: true,
      subjectId: true,
      url: true,
      title: true,
      snippet: true,
      publishedAt: true,
      confident: true,
      createdAt: true,
    },
  });

  // Mottagarens egna NewsItem-rader för samma adresser: om raden nådde
  // inkorgen, när, och om den bedömts.
  const companyIds = [...subjectByCompanyId.keys()];
  const urls = [...new Set(articles.map((article) => article.url))];
  const inbox = new Map<string, { createdAt: Date; judgedAt: Date | null }>();

  if (companyIds.length > 0) {
    for (const part of chunk(urls, URL_CHUNK)) {
      const items = await prisma.newsItem.findMany({
        where: { companyId: { in: companyIds }, url: { in: part } },
        select: {
          companyId: true,
          url: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      for (const item of items) {
        const subjectId = subjectByCompanyId.get(item.companyId);

        if (!subjectId) {
          continue;
        }

        const key = `${subjectId}\n${item.url}`;
        const existing = inbox.get(key);

        // Två Company-rader på samma nyckel: den tidigaste raden är den
        // leveransen såg först.
        if (!existing || item.createdAt < existing.createdAt) {
          inbox.set(key, {
            createdAt: item.createdAt,
            judgedAt: item.status === NewsItemStatus.PENDING ? null : item.updatedAt,
          });
        }
      }
    }
  }

  const stateJudgedAt = new Map(
    judgedStates.map((state) => [state.articleId, state.updatedAt]),
  );

  const replayArticles: ReplayArticle[] = articles.map((article) => {
    const item = inbox.get(`${article.subjectId}\n${article.url}`);

    return {
      id: article.id,
      subjectId: article.subjectId,
      url: article.url,
      title: article.title,
      snippet: article.snippet,
      publishedAt: article.publishedAt,
      confident: article.confident,
      visibleAt: item?.createdAt ?? article.createdAt,
      inInbox: item !== undefined,
      judgedAt: item ? item.judgedAt : (stateJudgedAt.get(article.id) ?? null),
    };
  });

  return replayUser(
    {
      email: user.email,
      watches,
      articles: replayArticles,
      deliveries: toReplayDeliveries(rows, windowStart),
      mutedSources,
    },
    config,
  );
}

function toReplayDeliveries(
  rows: readonly DeliveryRow[],
  windowStart: Date,
): ReplayDelivery[] {
  return rows.map((row) => ({
    id: row.id,
    runDate: row.runDate,
    sinceAt: row.sinceAt,
    coveredUntil: row.coveredUntil,
    sentAt: row.sentAt,
    jobAdCount: row.jobAdCount,
    counted: row.coveredUntil.getTime() > windowStart.getTime(),
  }));
}

export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const startedAt = Date.now();
  const params = new URL(request.url).searchParams;
  const days = positiveInt(params.get("days"), DEFAULT_DAYS, MAX_DAYS);
  const examples = positiveInt(params.get("examples"), DEFAULT_EXAMPLES, MAX_EXAMPLES);
  const userEmail = params.get("user")?.trim() || null;

  const config = resolveReplayConfig(examples);
  const now = new Date();
  const windowStart = new Date(now.getTime() - days * MS_PER_DAY);
  // Inkörningen: morgnarna före fönstret spelas upp utan att räknas, så att
  // minnet är varmt när fönstret börjar.
  const warmupStart = new Date(windowStart.getTime() - config.memoryDays * MS_PER_DAY);

  try {
    const deliveries: DeliveryRow[] = await prisma.delivery.findMany({
      where: {
        status: DeliveryStatus.SENT,
        coveredUntil: { gt: warmupStart },
        ...(userEmail
          ? { user: { email: { equals: userEmail, mode: "insensitive" as const } } }
          : {}),
      },
      select: {
        id: true,
        userId: true,
        runDate: true,
        sinceAt: true,
        coveredUntil: true,
        sentAt: true,
        jobAdCount: true,
      },
      orderBy: [{ userId: "asc" }, { coveredUntil: "asc" }],
    });

    const byUser = new Map<string, DeliveryRow[]>();

    for (const row of deliveries) {
      byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    }

    const users: UserReplayResult[] = [];

    for (const [userId, rows] of byUser) {
      if (!rows.some((row) => row.coveredUntil > windowStart)) {
        continue;
      }

      const result = await replayOne(userId, rows, windowStart, config);

      if (result) {
        users.push(result);
      }
    }

    users.sort((a, b) => a["e-post"].localeCompare(b["e-post"]));

    const total = emptyTally();

    for (const user of users) {
      addToTotal(total, user);
    }

    return NextResponse.json({
      fönster: {
        dagar: days,
        från: windowStart.toISOString(),
        till: now.toISOString(),
        inkörningFrån: warmupStart.toISOString(),
        minnesdagar: config.memoryDays,
        exempelPerÖvergång: examples,
        användare: userEmail,
      },
      tak: {
        sökfönsterDagar: config.windowDays,
        mejlålderDagar: config.mailMaxAgeDays,
        bakgrundsfönsterDagar: config.backfillWindowDays,
        nyheterPerBolag: config.newsPerCompany,
        kanskePerBolag: config.possiblePerCompany,
        bakgrundPerBolag: config.backgroundPerCompany,
        bakgrundPerMejl: config.backgroundPerEmail,
      },
      användare: users,
      totalt: { ...total, exempel: undefined },
      förenklingar: REPLAY_SIMPLIFICATIONS,
      tidMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("Filter replay failed:", error);

    return NextResponse.json(
      { error: formatErrorMessage(error) },
      { status: 500 },
    );
  }
}
