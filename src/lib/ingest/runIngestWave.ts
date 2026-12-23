import { syncCompaniesWithoutWatch } from "@/lib/backfill/backfillSubjects";
import { hasEntitlement, resolveAdminEmails } from "@/lib/billing/entitlement";
import type { PlanId } from "@/lib/billing/plans";
import { withDbRetry } from "@/lib/db/withDbRetry";
import {
  claimLeaseUntil,
  nextDueAfterFailure,
  nextDueAfterSuccess,
  resolveIngestBatchSize,
} from "@/lib/ingest/ingestPolicy";
import {
  planArticleRows,
  planNewsFanOut,
  type FanOutTarget,
} from "@/lib/ingest/fanOutPolicy";
import {
  persistRejectedHits,
  pruneRejectedHits,
} from "@/lib/ingest/persistRejectedHits";
import {
  verifyArticleBodies,
  type BodyCheckSummary,
} from "@/lib/ingest/verifyArticleBodies";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { JobTechService } from "@/lib/jobs/JobTechService";
import { persistJobAds } from "@/lib/jobs/persistJobAds";
import { persistSearchHitsAsPending } from "@/lib/news/persistSearchHits";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { collectCompanyHits } from "@/lib/search/collectCompanyHits";
import { chunk, resolveConcurrency, startDeadline } from "@/lib/search/discoveryBudget";
import { DEFAULT_MATCH_MODE, parseMatchMode } from "@/lib/search/matchMode";
import {
  isGNewsEnabled,
  isJobTechEnabled,
} from "@/lib/search/runDiscoveryShard";
import { RssFeedService } from "@/lib/search/RssFeedService";
import { SearchService } from "@/lib/search/SearchService";
import { resolveSensitivity } from "@/lib/search/sensitivity";
import {
  assessSourceHealth,
  tallyCompanyOutcome,
  type SourceHealthReport,
  type SourceLabel,
  type SourceTally,
} from "@/lib/search/sourceHealth";
import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * Nattvågen — ingest-jobbet i kö-arkitekturen.
 *
 * En våg claimar en liten batch förfallna `Subject`-rader, söker källorna en
 * gång per bolag, sparar `Article`/`JobPosting` under bolaget och
 * dubbelskriver till `NewsItem`/`JobAd` per bevakning. Den mejlar aldrig —
 * det gör deliver-jobbet på morgonen, ur databasen.
 *
 * Takten mot källorna styrs av cron-schemat gånger batchstorleken, inte av en
 * tidsbudget: det är hela poängen med arkitekturen.
 */

interface ClaimedSubjectRow {
  id: string;
  displayName: string;
  key: string;
  lastFetchedAt: Date | null;
  failureCount: number;
}

/**
 * Claimar en batch ur kön.
 *
 * `FOR UPDATE SKIP LOCKED` gör att två samtidiga vågor aldrig tar samma bolag
 * — den som kommer tvåa hoppar över raderna i stället för att vänta på dem.
 * Leaset uttrycks i `nextDueAt`: claimet flyttar fram förfallotiden tio
 * minuter, så en krashad våg lämnar tillbaka sina bolag av sig själv.
 *
 * Rå SQL därför att Prisma inte kan uttrycka låsningen; transaktionen finns
 * för att delfrågan och uppdateringen ska se samma ögonblicksbild.
 */
export async function claimDueSubjects(
  now: Date,
  batchSize: number,
  claimedBy: string,
): Promise<ClaimedSubjectRow[]> {
  const leaseUntil = claimLeaseUntil(now);

  return prisma.$transaction(async (tx) => {
    return tx.$queryRaw<ClaimedSubjectRow[]>(Prisma.sql`
      UPDATE "Subject" AS s
      SET "nextDueAt" = ${leaseUntil},
          "claimedAt" = ${now},
          "claimedBy" = ${claimedBy}
      WHERE s."id" IN (
        SELECT "id" FROM "Subject"
        WHERE "nextDueAt" <= ${now}
        ORDER BY "nextDueAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${batchSize}
      )
      RETURNING s."id",
                s."displayName",
                s."key",
                s."lastFetchedAt" AS "lastFetchedAt",
                s."failureCount" AS "failureCount"
    `);
  });
}

export interface SubjectIngestOutcome {
  subjectId: string;
  displayName: string;
  status: "ok" | "skipped-no-entitled-watch" | "failed";
  articlesCreated: number;
  jobPostingsCreated: number;
  newsItemsCreated: number;
  jobAdsCreated: number;
  /** Avvisade träffar sparade för granskning, se `RejectedHit`. */
  rejectedHitsSaved: number;
  error: string | null;
}

export interface IngestWaveResult {
  claimed: number;
  processed: number;
  skippedNoEntitledWatch: number;
  failed: number;
  articlesCreated: number;
  jobPostingsCreated: number;
  /** Dubbelskrivningen till de gamla tabellerna, summerat. */
  newsItemsCreated: number;
  jobAdsCreated: number;
  /** Avvisade träffar sparade för granskning, summerat. */
  rejectedHitsSaved: number;
  /** Avvisningar äldre än `REJECTED_HIT_RETENTION_DAYS` som städades. */
  rejectedHitsPruned: number;
  /** Artikelverifieringen med ortsreserv — se `verifyArticleBodies`. */
  bodyCheck: BodyCheckSummary;
  /** Bolag som fångades upp av synken (nya sedan backfillen). */
  companiesSynced: number;
  /** Claimade bolag som inte hanns med — leaset släpper dem om tio minuter. */
  leftForLease: number;
  durationMs: number;
  sourceHealth: SourceHealthReport;
  subjects: SubjectIngestOutcome[];
}

interface WatchWithUser {
  user: {
    id: string;
    email: string;
    newsSensitivity: string;
    teamId: string | null;
    subscriptionStatus: string | null;
    trialEndsAt: Date | null;
    /** Gratis premium — se lib/admin/compPremium.ts. */
    compPlan: PlanId | null;
    compUntil: Date | null;
    team: { subscriptionStatus: string | null } | null;
  };
}

interface CompanyTargetRow {
  id: string;
  name: string;
  newsSensitivity: string | null;
  matchMode: string;
}

/**
 * Bevakarnas `Company`-rader för ett Subject — matchade i JavaScript,
 * eftersom kopplingen är `companyMatchKey()` och den finns inte i databasen.
 * Cache per användare: en användare med 150 bolag ska läsas en gång per våg,
 * inte en gång per bolag hen bevakar.
 */
async function companiesForUser(
  userId: string,
  cache: Map<string, CompanyTargetRow[]>,
): Promise<CompanyTargetRow[]> {
  const cached = cache.get(userId);

  if (cached) {
    return cached;
  }

  const rows = await prisma.company.findMany({
    where: { userId },
    select: { id: true, name: true, newsSensitivity: true, matchMode: true },
  });

  cache.set(userId, rows);
  return rows;
}

interface IngestServices {
  searchService: SearchService | null;
  rssFeedService: RssFeedService;
  jobTechService: JobTechService | null;
}

async function ingestSubject(
  subject: ClaimedSubjectRow,
  services: IngestServices,
  companyCache: Map<string, CompanyTargetRow[]>,
  sourceTotals: Map<SourceLabel, SourceTally>,
  adminEmails: readonly string[],
  now: Date,
): Promise<SubjectIngestOutcome> {
  const base: SubjectIngestOutcome = {
    subjectId: subject.id,
    displayName: subject.displayName,
    status: "ok",
    articlesCreated: 0,
    jobPostingsCreated: 0,
    newsItemsCreated: 0,
    jobAdsCreated: 0,
    rejectedHitsSaved: 0,
    error: null,
  };

  const watches: WatchWithUser[] = await prisma.watch.findMany({
    where: { subjectId: subject.id },
    select: {
      user: {
        select: {
          id: true,
          email: true,
          newsSensitivity: true,
          teamId: true,
          subscriptionStatus: true,
          trialEndsAt: true,
          compPlan: true,
          compUntil: true,
          team: { select: { subscriptionStatus: true } },
        },
      },
    },
  });

  const entitled = watches.filter((watch) =>
    hasEntitlement(
      {
        email: watch.user.email,
        teamId: watch.user.teamId,
        subscriptionStatus: watch.user.subscriptionStatus,
        trialEndsAt: watch.user.trialEndsAt,
        compPlan: watch.user.compPlan,
        compUntil: watch.user.compUntil,
        teamSubscriptionStatus: watch.user.team?.subscriptionStatus ?? null,
      },
      now,
      adminEmails,
    ),
  );

  if (entitled.length === 0) {
    await prisma.subject.update({
      where: { id: subject.id },
      data: {
        nextDueAt: nextDueAfterSuccess(now, null),
        claimedAt: null,
        claimedBy: null,
      },
    });

    return { ...base, status: "skipped-no-entitled-watch" };
  }

  const collected = await collectCompanyHits(
    subject.displayName,
    services.searchService,
    services.rssFeedService,
    services.jobTechService,
  );

  for (const outcome of collected.perSource) {
    tallyCompanyOutcome(sourceTotals, outcome.source, outcome);
  }

  // Bevakarnas Company-rader: dubbelskrivningens mål, och källan till vilka
  // filternivåer som är i spel. En bevakare vars Company-rad försvunnit (rensad
  // för hand) får ingen dubbelskrivning men påverkar Article-urvalet via sitt
  // kontoförval — artikeln är gemensam och ska inte tystas av en städning.
  const targets: FanOutTarget[] = [];
  const fallbackLevels: string[] = [];

  for (const watch of entitled) {
    const companies = await companiesForUser(watch.user.id, companyCache);
    const matching = companies.filter(
      (company) => companyMatchKey(company.name) === subject.key,
    );

    if (matching.length === 0) {
      fallbackLevels.push(watch.user.newsSensitivity);
      continue;
    }

    for (const company of matching) {
      targets.push({
        companyId: company.id,
        companyName: company.name,
        sensitivity: resolveSensitivity(
          company.newsSensitivity,
          watch.user.newsSensitivity,
        ),
        matchMode: parseMatchMode(company.matchMode),
      });
    }
  }

  const levels = [
    ...targets.map((target) => target.sensitivity),
    ...fallbackLevels.map((level) => resolveSensitivity(null, level)),
  ];
  // Bevakare vars Company-rad saknas har inget matchMode att läsa — de får
  // det säkra förvalet BRED, samma som en aldrig inställd bevakning skulle
  // ha. Det påverkar bara den delade Article-radens bredd, aldrig deras egen
  // NewsItem-skrivning, som de inte får (se `matching.length === 0` ovan).
  const matchModes = [
    ...targets.map((target) => target.matchMode),
    ...fallbackLevels.map(() => DEFAULT_MATCH_MODE),
  ];

  // --- Article: en rad per bolag, oavsett antal bevakare -------------------

  const { rows: plannedArticles, rejected } = planArticleRows(
    collected.mergedHits,
    subject.displayName,
    levels,
    matchModes,
  );

  let articlesCreated = 0;

  if (plannedArticles.length > 0) {
    const created = await prisma.article.createMany({
      data: plannedArticles.map((row) => ({
        subjectId: subject.id,
        url: row.url,
        title: row.title,
        snippet: row.snippet,
        publishedAt: row.publishedAt,
        confident: row.confident,
      })),
      // URL-dedup per subject via unikhetsnyckeln — samma artikel i morgon
      // blir en tyst nolla, inte ett fel.
      skipDuplicates: true,
    });

    articlesCreated = created.count;
  }

  // Avvisningarna, i samma steg som artiklarna och med samma filterdom —
  // se `RejectedHit`. En `createMany`, högst 50 rader, och den kastar aldrig:
  // ett granskningsspår får inte fälla insamlingen.
  const rejectedHitsSaved = await persistRejectedHits(
    rejected,
    subject.displayName,
    subject.key,
  );

  let jobPostingsCreated = 0;

  if (collected.jobs.matched.length > 0) {
    const created = await prisma.jobPosting.createMany({
      data: collected.jobs.matched.map((hit) => ({
        subjectId: subject.id,
        externalId: hit.externalId,
        headline: hit.headline,
        employerName: hit.employerName,
        workplaceName: hit.workplaceName,
        organizationNumber: hit.organizationNumber,
        occupation: hit.occupation,
        municipality: hit.municipality,
        region: hit.region,
        url: hit.url,
        publishedAt: hit.publishedAt,
        deadline: hit.deadline,
      })),
      skipDuplicates: true,
    });

    jobPostingsCreated = created.count;
  }

  // --- Dubbelskrivningen: gamla tabellerna, per bevakning ------------------
  //
  // Dashboarden läser fortfarande NewsItem/JobAd och får inte märka att
  // sökningen bytt väg. Varje bevakares Company-rad får sina träffar genom
  // exakt samma filter som dagens körning — persistSearchHitsAsPending och
  // persistJobAds sköter URL- respektive externalId-dedup per bolag.

  let newsItemsCreated = 0;
  let jobAdsCreated = 0;

  const fanOut = planNewsFanOut(collected.mergedHits, targets);

  for (const plan of fanOut) {
    const persisted = await persistSearchHitsAsPending(plan.companyId, plan.kept);
    newsItemsCreated += persisted.created;
  }

  for (const target of targets) {
    const persisted = await persistJobAds(
      target.companyId,
      collected.jobs.matched,
    );
    jobAdsCreated += persisted.created;
  }

  if (targets.length > 0) {
    // Markören flyttas även i gamla modellen, så att den manuella sökningen
    // och dashboardens "senast kontrollerad" fortsätter stämma.
    await prisma.company.updateMany({
      where: { id: { in: targets.map((target) => target.companyId) } },
      data: { lastCheckedAt: now },
    });
  }

  // --- Kö-tillståndet ------------------------------------------------------

  // Senaste fyndet avgör kadensen. Läses ur databasen och inte ur den här
  // körningens räknare, eftersom även en träfflös natt ska väga in gårdagens
  // fynd — och tvärtom: en artikel skapad i natt nollställer tystnadsräkningen.
  const [latestArticle, latestJob] = await Promise.all([
    prisma.article.findFirst({
      where: { subjectId: subject.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.jobPosting.findFirst({
      where: { subjectId: subject.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const lastHitAt =
    [latestArticle?.createdAt, latestJob?.createdAt]
      .filter((value): value is Date => value != null)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  await prisma.subject.update({
    where: { id: subject.id },
    data: {
      nextDueAt: nextDueAfterSuccess(now, lastHitAt),
      lastFetchedAt: now,
      claimedAt: null,
      claimedBy: null,
      failureCount: 0,
      lastError: null,
    },
  });

  return {
    ...base,
    articlesCreated,
    jobPostingsCreated,
    newsItemsCreated,
    jobAdsCreated,
    rejectedHitsSaved,
  };
}

/**
 * Felvägen: backoff i stället för omedelbar retry. Får aldrig kasta —
 * misslyckas även den här skrivningen gäller claimets tiominuterslease, och
 * bolaget kommer tillbaka av sig själv.
 */
async function recordSubjectFailure(
  subject: ClaimedSubjectRow,
  error: unknown,
  now: Date,
): Promise<void> {
  const failureCount = subject.failureCount + 1;

  try {
    await prisma.subject.update({
      where: { id: subject.id },
      data: {
        nextDueAt: nextDueAfterFailure(now, failureCount),
        claimedAt: null,
        claimedBy: null,
        failureCount,
        lastError: formatErrorMessage(error).slice(0, 500),
      },
    });
  } catch (updateError) {
    console.error(
      `Failed to record ingest failure for subject "${subject.displayName}":`,
      updateError,
    );
  }
}

export interface IngestWaveOptions {
  /** Injicerbar för test och manuell felsökning. */
  now?: Date;
  batchSize?: number;
}

/**
 * Mjuk tidsgräns under ruttens `maxDuration = 120`. Vågen slutar frivilligt
 * att påbörja nya grupper när tiden börjar ta slut — de claimade bolag som
 * inte hanns med släpps av leaset om tio minuter, så inget går förlorat.
 */
const WAVE_BUDGET_MS = 100_000;

/**
 * Artikelverifieringens klocka, räknad från vågens start. Den påbörjar ingen
 * ny grupp efter 108 s; en grupp är högst en 4-sekunders hämtning plus två
 * skrivningar, så steget är klart före ruttens 120. Normalfallet är att
 * bolagen tar en bråkdel av sin budget och att verifieringen får gott om tid.
 */
const BODY_CHECK_BUDGET_MS = 108_000;

export async function runIngestWave(
  options: IngestWaveOptions = {},
): Promise<IngestWaveResult> {
  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? resolveIngestBatchSize();
  const claimedBy = `ingest-${now.toISOString()}`;
  const startedAt = Date.now();


  // Övergångsregel: bolag som lagts till efter backfillen får Subject + Watch
  // här, annars hamnar de aldrig i kön. Se `syncCompaniesWithoutWatch`.
  const { companiesSynced } = await withDbRetry(
    () => syncCompaniesWithoutWatch(now),
    { label: "ingest/sync" },
  );

  const claimedSubjects = await withDbRetry(
    () => claimDueSubjects(now, batchSize, claimedBy),
    { label: "ingest/claim" },
  );

  const services: IngestServices = {
    searchService: isGNewsEnabled() ? SearchService.fromEnv() : null,
    rssFeedService: new RssFeedService(),
    jobTechService: isJobTechEnabled() ? new JobTechService() : null,
  };

  const adminEmails = resolveAdminEmails();
  const companyCache = new Map<string, CompanyTargetRow[]>();
  const sourceTotals = new Map<SourceLabel, SourceTally>();
  const outcomes: SubjectIngestOutcome[] = [];
  const deadline = startDeadline(WAVE_BUDGET_MS);
  const bodyCheckDeadline = startDeadline(BODY_CHECK_BUDGET_MS);
  let leftForLease = 0;

  for (const group of chunk(claimedSubjects, resolveConcurrency())) {
    if (!deadline.hasTimeLeft()) {
      leftForLease += group.length;
      continue;
    }

    const groupOutcomes = await Promise.all(
      group.map(async (subject) => {
        try {
          return await ingestSubject(
            subject,
            services,
            companyCache,
            sourceTotals,
            adminEmails,
            now,
          );
        } catch (error) {
          console.error(
            `Ingest failed for subject "${subject.displayName}":`,
            error,
          );
          await recordSubjectFailure(subject, error, now);

          return {
            subjectId: subject.id,
            displayName: subject.displayName,
            status: "failed",
            articlesCreated: 0,
            jobPostingsCreated: 0,
            newsItemsCreated: 0,
            jobAdsCreated: 0,
            rejectedHitsSaved: 0,
            error: formatErrorMessage(error),
          } satisfies SubjectIngestOutcome;
        }
      }),
    );

    outcomes.push(...groupOutcomes);
  }

  // Artikelverifieringen, efter att vågens artiklar persisterats och bara över
  // bolag som faktiskt söktes klart. Kastar aldrig — se verifyArticleBodies.
  const okSubjectIds = new Set(
    outcomes
      .filter((outcome) => outcome.status === "ok")
      .map((outcome) => outcome.subjectId),
  );
  const bodyCheck = await verifyArticleBodies(
    claimedSubjects
      .filter((subject) => okSubjectIds.has(subject.id))
      .map(({ id, displayName, key }) => ({ id, displayName, key })),
    { now, deadline: bodyCheckDeadline },
  );

  // Städningen av avvisningarna. Varje våg, därför att det inte finns något
  // annat dagligt städjobb i insamlingen; i normalfallet hittar den ingenting
  // och kostar en indexuppslagning. Kastar aldrig.
  const rejectedHitsPruned = await pruneRejectedHits(now);

  const sum = (select: (outcome: SubjectIngestOutcome) => number) =>
    outcomes.reduce((total, outcome) => total + select(outcome), 0);

  return {
    claimed: claimedSubjects.length,
    processed: outcomes.filter((outcome) => outcome.status === "ok").length,
    skippedNoEntitledWatch: outcomes.filter(
      (outcome) => outcome.status === "skipped-no-entitled-watch",
    ).length,
    failed: outcomes.filter((outcome) => outcome.status === "failed").length,
    articlesCreated: sum((outcome) => outcome.articlesCreated),
    jobPostingsCreated: sum((outcome) => outcome.jobPostingsCreated),
    newsItemsCreated: sum((outcome) => outcome.newsItemsCreated),
    jobAdsCreated: sum((outcome) => outcome.jobAdsCreated),
    rejectedHitsSaved: sum((outcome) => outcome.rejectedHitsSaved),
    rejectedHitsPruned,
    bodyCheck,
    companiesSynced,
    leftForLease,
    durationMs: Date.now() - startedAt,
    sourceHealth: assessSourceHealth([...sourceTotals.values()]),
    subjects: outcomes,
  };
}
