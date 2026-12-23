import { DeliveryStatus, NewsItemStatus } from "@/generated/prisma/enums";
import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { entitledUserOr, resolveAdminEmails } from "@/lib/billing/entitlement";
import { withDbRetry } from "@/lib/db/withDbRetry";
import {
  decideOnExistingDelivery,
  capCompanyNews,
  isBackgroundWatch,
  isStockholmWeekend,
  resolveDeliveryWindow,
  stockholmRunDate,
  COVERING_STATUSES,
} from "@/lib/deliver/deliverPolicy";
import {
  EmailService,
  EmailServiceError,
  type MorningSummaryJobAdItem,
  type MorningSummaryNewsItem,
} from "@/lib/email/EmailService";
import { buildUnsubscribeUrl } from "@/lib/email/unsubscribeToken";
import { selectProcurementForMail } from "@/lib/deliver/procurementPolicy";
import { sourceLabelFor } from "@/lib/news/newsSource";
import { resolveProcurementMailableSince } from "@/lib/procurement/mailCutoff";
import { getMutedDomains } from "@/lib/news/mutedSources";
import { isMutedUrl } from "@/lib/news/reportPolicy";
import { prisma } from "@/lib/prisma";
import {
  resolveBackfillWindowDays,
  resolveBackgroundPerCompany,
  resolveBackgroundPerEmail,
  resolveMailMaxAgeDays,
  resolveNewsPerCompany,
  resolvePossiblePerCompany,
  resolveWindowDays,
  splitByMailAge,
  splitByRecency,
  splitFirstRun,
  takeRoundRobin,
} from "@/lib/search/recency";
import { clusterByEvent } from "@/lib/search/clusterEvents";
import {
  matchGeneratedTitle,
  titleIsOnlyCompanyName,
} from "@/lib/search/generatedTitles";
import {
  dedupeAcrossCompanies,
  dedupeByContent,
} from "@/lib/deliver/contentDedupe";
import {
  deliveredMemoryCutoff,
  resolveDeliveredMemoryDays,
  splitByDeliveredMemory,
  type DeliveredRecord,
} from "@/lib/deliver/deliveredMemory";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { bodyVerifiedKey, LIFTING_VERDICTS } from "@/lib/ingest/bodyVerification";
import { matchNonArticlePage } from "@/lib/search/nonArticlePages";
import { isUnverifiedMatch } from "@/lib/search/relevance";
import { isDeliverableEmail } from "@/lib/search/runDiscoveryShard";
import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * Morgonleveransen — deliver-jobbet i kö-arkitekturen.
 *
 * Läser databasen, bygger och skickar morgonmejlen. Rör aldrig källorna: allt
 * innehåll är redan insamlat av nattens ingest-vågor, och det är den
 * egenskapen som gör jobbet omkörbart — en leverans som körs igen hittar sina
 * `Delivery`-rader och mejlar inte om.
 *
 * **Sanningskällan under övergången är `NewsItem`/`JobAd`**, inte
 * `Article`/`JobPosting`. Tre skäl, alla tre migreringsfasens: raderna är
 * redan filtrerade per användare med användarens egen känslighetsnivå (det
 * är dubbelskrivningens hela poäng — `Article` sparas på den *bredaste*
 * bevakarens nivå och skulle mejla en STRICT-användare sport), de fångar
 * även det manuella "leta nyheter"-flödet som fortfarande bara skriver
 * gamla tabellerna, och dashboarden och mejlet läser då samma rader — ett
 * mejl som lovar något dashboarden inte visar vore ett fel ingen felsöker
 * förrän en kund klagar. När gränssnittet växlats (steg D fullt ut) byts
 * läsningen till `Article` + `ArticleState`.
 *
 * Fönstret per användare kommer ur `Delivery`-tabellen: `sinceAt` ärvs från
 * förra täckande leveransen, så en missad morgon rullar in i nästa. Första
 * leveransen någonsin täcker 36 timmar bakåt — aldrig arkivet, se
 * `deliverPolicy`.
 */

export interface DeliveryReportRow {
  userId: string;
  email: string;
  status: "sent" | "skipped" | "failed";
  skippedReason: string | null;
  articleCount: number;
  jobAdCount: number;
  emailId: string | null;
  error: string | null;
  repeatSuppressed: number;
}

export interface MorningDeliveryResult {
  usersProcessed: number;
  sent: number;
  skipped: number;
  failed: number;
  repeatSuppressed: number;
  /** Leveransminnets rader som städades bort i den här körningen. */
  deliveredMemoryPruned: number;
  durationMs: number;
  deliveries: DeliveryReportRow[];
  /** Sant när körningen stod över för att det är helg i Stockholm. */
  weekendSkipped?: boolean;
  /** Sant när körningen var reservförsöket timmen efter morgonen. */
  reserve?: boolean;
}

interface EligibleUser {
  id: string;
  email: string;
  morningEmailOptOutAt: Date | null;
}

interface CompanyRow {
  id: string;
  name: string;
  createdAt: Date;
}

interface NewsItemRow {
  id: string;
  companyId: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
}

interface JobAdRow {
  id: string;
  companyId: string;
  headline: string;
  employerName: string;
  occupation: string | null;
  municipality: string | null;
  url: string;
  publishedAt: Date | null;
}

/** Mejlets innehåll för en användare, färdigt att skicka. */
interface ComposedSummary {
  newsItems: MorningSummaryNewsItem[];
  possibleItems: MorningSummaryNewsItem[];
  jobAds: MorningSummaryJobAdItem[];
  backgroundItems: MorningSummaryNewsItem[];
  backgroundJobAds: MorningSummaryJobAdItem[];
  backgroundOverflow: number;
  /** Osäkra träffar som föll bort på bolagets tak. Sägs rakt ut i mejlet. */
  possibleOverflow: number;
  /** Träffar inom sökfönstret som var för gamla för att kallas nya. */
  staleOverflow: number;
  /** Antal artikelposter i mejlet, till Delivery-radens räkning. */
  articleCount: number;
  jobAdCount: number;
  isEmpty: boolean;
  /** Rader som leveransminnet höll utanför, se `deliveredMemory.ts`. */
  repeatSuppressed: number;
  /** Det som ska minnas om mejlet faktiskt går — se `DeliveredStory`. */
  memoryRows: MemoryRow[];
}

/** En rad till `DeliveredStory`, innan leveransens id och tid satts på. */
interface MemoryRow {
  companyName: string;
  title: string;
  url: string;
  section: "NYHETER" | "KANSKE" | "BAKGRUND";
}

type BackgroundCandidate =
  | { kind: "news"; item: MorningSummaryNewsItem }
  | { kind: "job"; item: MorningSummaryJobAdItem };

function toNewsItem(row: NewsItemRow, companyName: string): MorningSummaryNewsItem {
  return {
    id: row.id,
    title: row.title,
    snippet: row.snippet,
    url: row.url,
    companyName,
    // Vy-modell: bolagsnamnet i mejlet länkar till bolagssidan.
    companyId: row.companyId,
    publishedAt: row.publishedAt,
  };
}

/**
 * **Kastar aldrig.** Utan svaret blir mejlet exakt vad det var före
 * verifieringen; ett fel här, eller en kod utrullad före migrationen, får
 * inte stoppa morgonens utskick.
 */
async function loadBodyVerified(
  rows: readonly NewsItemRow[],
): Promise<Set<string>> {
  if (rows.length === 0) {
    return new Set();
  }

  try {
    const articles = await prisma.article.findMany({
      where: {
        url: { in: [...new Set(rows.map((row) => row.url))] },
        bodyVerdict: { in: [...LIFTING_VERDICTS] },
      },
      select: { url: true, subject: { select: { key: true } } },
    });

    return new Set(
      articles.map((article) => bodyVerifiedKey(article.subject.key, article.url)),
    );
  } catch (error) {
    console.error("Verifierade artiklar kunde inte läsas:", error);
    return new Set();
  }
}

function toJobAdItem(row: JobAdRow, companyName: string): MorningSummaryJobAdItem {
  return {
    id: row.id,
    headline: row.headline,
    employerName: row.employerName,
    occupation: row.occupation,
    municipality: row.municipality,
    url: row.url,
    companyName,
    companyId: row.companyId,
    publishedAt: row.publishedAt,
  };
}

/** Nyast först, datumlösa sist — samma ordning som mejlet alltid haft. */
function byNewest<T extends { publishedAt: Date | null }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      (b.publishedAt?.getTime() ?? -Infinity) -
      (a.publishedAt?.getTime() ?? -Infinity),
  );
}

/**
 * Bygger mejlinnehållet ur fönstrets rader.
 *
 * `confident` härleds med `deriveConfident`, exakt som backfillen gjorde för
 * arkivet: `NewsItem` bär inte bedömningen, men den är deterministisk ur
 * rubrik, ingress och URL — samma dom som delade dagens mejl i säkra och
 * möjliga träffar.
 */
function composeSummary(
  companies: CompanyRow[],
  newsItems: NewsItemRow[],
  jobAds: JobAdRow[],
  sinceAt: Date,
  now: Date,
  delivered: readonly DeliveredRecord[] = [],
  bodyVerified: ReadonlySet<string> = new Set(),
): ComposedSummary {
  const windowDays = resolveWindowDays();
  const backfillWindowDays = resolveBackfillWindowDays(undefined, windowDays);
  const perCompanyCap = resolveBackgroundPerCompany();
  const possibleCap = resolvePossiblePerCompany();
  const newsCap = resolveNewsPerCompany();
  const mailMaxAgeDays = resolveMailMaxAgeDays();
  const memoryDays = resolveDeliveredMemoryDays();

  const newsByCompany = new Map<string, NewsItemRow[]>();
  for (const item of newsItems) {
    const list = newsByCompany.get(item.companyId) ?? [];
    list.push(item);
    newsByCompany.set(item.companyId, list);
  }

  const jobsByCompany = new Map<string, JobAdRow[]>();
  for (const job of jobAds) {
    const list = jobsByCompany.get(job.companyId) ?? [];
    list.push(job);
    jobsByCompany.set(job.companyId, list);
  }

  const freshNews: MorningSummaryNewsItem[] = [];
  const possibleItems: MorningSummaryNewsItem[] = [];
  const freshJobs: MorningSummaryJobAdItem[] = [];
  /** En grupp per nytt bolag, till turordningen. */
  const backgroundGroups: BackgroundCandidate[][] = [];
  let backgroundAvailable = 0;
  let possibleOverflow = 0;
  let staleOverflow = 0;
  let repeatSuppressed = 0;

  const originalCompany = new Map<string, string>();
  /** Klustrens övriga publiceringar, per ledrad — de visades som "+N till". */
  const clusterOthers = new Map<string, MorningSummaryNewsItem[]>();

  for (const company of companies) {
    // Rubrikspärren som bälte även här, som URL-spärren i deliverToUser:
    // rader sparade innan spärren fanns ("Välkommen till X!", "X Fonds",
    // rubrik = bolagsnamnet) ska inte mejlas. De rörs inte i databasen och
    // syns fortfarande i dashboarden.
    const companyNews = (newsByCompany.get(company.id) ?? []).filter(
      (row) =>
        matchGeneratedTitle(row.title) === null &&
        !titleIsOnlyCompanyName(row.title, company.name),
    );
    const companyJobs = jobsByCompany.get(company.id) ?? [];

    if (companyNews.length === 0 && companyJobs.length === 0) {
      continue;
    }

    const subjectKey = companyMatchKey(company.name);
    const confidentIds = new Set(
      companyNews
        .filter(
          (row) =>
            deriveConfident(
              {
                title: row.title,
                snippet: row.snippet,
                url: row.url,
                publishedAt: row.publishedAt,
              },
              company.name,
            ) || bodyVerified.has(bodyVerifiedKey(subjectKey, row.url)),
        )
        .map((row) => row.id),
    );

    const unverifiedIds = new Set(
      companyNews
        .filter((row) =>
          isUnverifiedMatch(
            { title: row.title, snippet: row.snippet },
            company.name,
          ),
        )
        .map((row) => row.id),
    );

    const asNews = companyNews.map((row) => toNewsItem(row, company.name));

    for (const item of asNews) {
      originalCompany.set(item.id, company.name);
    }
    const asJobs = companyJobs.map((row) => toJobAdItem(row, company.name));

    if (isBackgroundWatch(company.createdAt, sinceAt)) {
      // Bara de säkra träffarna, kapade per bolag — nyast först.
      const confident = asNews.filter((item) => confidentIds.has(item.id));

      const backgroundClusters = clusterByEvent(confident);

      for (const { lead, others } of backgroundClusters) {
        if (others.length > 0) {
          clusterOthers.set(lead.id, others);
        }
      }

      const news = splitFirstRun(
        backgroundClusters.map(({ lead, others }) =>
          others.length === 0
            ? lead
            : {
                ...lead,
                alsoCount: others.length,
                otherSources: others.map((other) => ({
                  url: other.url,
                  label: sourceLabelFor(other),
                })),
              },
        ),
        now,
        backfillWindowDays,
        perCompanyCap,
      );
      // Annonserna får det löpande fönstret även som bakgrund: en utgången
      // annons är inte ett säljläge — samma regel som i dagens körning.
      const jobs = splitFirstRun(asJobs, now, windowDays, perCompanyCap);

      const group: BackgroundCandidate[] = [
        ...news.background.map((item) => ({ kind: "news", item }) as const),
        ...jobs.background.map((item) => ({ kind: "job", item }) as const),
      ];

      if (group.length > 0) {
        backgroundGroups.push(group);
        backgroundAvailable += group.length;
      }

      continue;
    }

    // Löpande bevakning: publiceringsfönstret avgör vad som är värt att
    // mejla — en artikel som hittades i natt men skrevs i fjol är arkiv, inte
    // nyhet. Att ingen sett posterna har fönstret på createdAt redan avgjort.
    const { fresh } = splitByRecency(asNews, now, windowDays);

    const { current, stale } = splitByMailAge(fresh, now, mailMaxAgeDays);

    staleOverflow += stale.length;

    const remembered = splitByDeliveredMemory(current, delivered, now, memoryDays);

    repeatSuppressed += remembered.repeats.length;

    for (const { item, match } of remembered.repeats) {
      console.log(
        "upprepning",
        JSON.stringify({
          bolag: company.name,
          rubrik: item.title,
          regel: match.rule,
          liknade: match.record.title,
          levererad: match.record.deliveredAt.toISOString(),
          delade: match.shared,
        }),
      );
    }

    const deduped = dedupeByContent([
      ...byNewest(remembered.fresh.filter((item) => confidentIds.has(item.id))),
      ...byNewest(remembered.fresh.filter((item) => !confidentIds.has(item.id))),
    ]);

    const confidentFresh = deduped.filter((item) => confidentIds.has(item.id));

    // En händelse, en rad. Klustringen körs bara på de säkra träffarna:
    // "Kanske relevant" har redan ett tak per bolag, och två osäkra rader som
    // slås ihop blir inte mer avgjorda av att stå på samma rad.
    const clustered = clusterByEvent(confidentFresh);

    // `otherSources` är bara visning ("+ N källor till" med länkar) — samma
    // rader som `alsoCount` redan räknade, ingenting i urvalet ändras.
    const clusteredRows = clustered.map(({ lead, others }) =>
      others.length === 0
        ? lead
        : {
            ...lead,
            alsoCount: others.length,
            otherSources: others.map((other) => ({
              url: other.url,
              label: sourceLabelFor(other),
            })),
          },
    );

    for (const { lead, others } of clustered) {
      if (others.length > 0) {
        clusterOthers.set(lead.id, others);
      }
    }

    const { kept: cappedRows, overflow: newsOverflow } = capCompanyNews(
      clusteredRows,
      newsCap,
    );

    if (newsOverflow > 0 && cappedRows.length > 0) {
      cappedRows[cappedRows.length - 1] = {
        ...cappedRows[cappedRows.length - 1],
        moreFromCompanyCount: newsOverflow,
      };
    }

    freshNews.push(...cappedRows);

    if (clustered.length >= 2) {
      console.log(
        "volymtopp",
        JSON.stringify({
          bolag: company.name,
          handelser: clustered.length,
          rader: confidentFresh.length,
        }),
      );
    }

    // Poster som varken nämner bolaget eller beskriver en affärshändelse når
    // inte mejlet. De är kvar i dashboarden — se `isUnverifiedMatch` för
    // mätningen som ligger bakom, och för varför signalordet får rädda en
    // namnlös träff.
    const possible = byNewest(
      deduped.filter(
        (item) =>
          !confidentIds.has(item.id) && !unverifiedIds.has(item.id),
      ),
    );

    possibleItems.push(...possible.slice(0, possibleCap));

    possibleOverflow +=
      Math.max(possible.length - possibleCap, 0) +
      deduped.filter((item) => unverifiedIds.has(item.id)).length;

    freshJobs.push(...splitByRecency(asJobs, now, windowDays).fresh);
  }

  const [dedupedNews, dedupedPossible] = dedupeAcrossCompanies([
    freshNews,
    possibleItems,
  ]);

  const taken = takeRoundRobin(backgroundGroups, resolveBackgroundPerEmail());
  const backgroundItems = taken
    .filter((candidate) => candidate.kind === "news")
    .map((candidate) => candidate.item as MorningSummaryNewsItem);
  const backgroundJobAds = taken
    .filter((candidate) => candidate.kind === "job")
    .map((candidate) => candidate.item as MorningSummaryJobAdItem);

  const sortedNews = byNewest(dedupedNews);
  const sortedPossible = byNewest(dedupedPossible);
  const sortedJobs = byNewest(freshJobs);

  // Det som faktiskt står i mejlet, en rad per bolag och adress. Klustrens
  // övriga publiceringar följer med sin ledrad: de visades som "+N till", och
  // en av dem som ensam rad i morgon vore exakt den upprepning minnet finns
  // för att stoppa. Jobbannonser minns inte — de har `externalId`-dedup och
  // är inte berättelser.
  const memoryRows: MemoryRow[] = [];
  const remember = (
    item: MorningSummaryNewsItem,
    section: MemoryRow["section"],
  ) => {
    memoryRows.push({
      companyName: originalCompany.get(item.id) ?? item.companyName,
      title: item.title,
      url: item.url,
      section,
    });
  };

  for (const item of sortedNews) {
    remember(item, "NYHETER");

    for (const other of clusterOthers.get(item.id) ?? []) {
      remember(other, "NYHETER");
    }
  }

  for (const item of sortedPossible) {
    remember(item, "KANSKE");
  }

  for (const item of backgroundItems) {
    remember(item, "BAKGRUND");

    // Klusterkamraterna minns som i NYHETER: de stod på raden som "+N till".
    for (const other of clusterOthers.get(item.id) ?? []) {
      remember(other, "BAKGRUND");
    }
  }

  return {
    newsItems: sortedNews,
    possibleItems: sortedPossible,
    jobAds: sortedJobs,
    backgroundItems,
    backgroundJobAds,
    backgroundOverflow: backgroundAvailable - taken.length,
    possibleOverflow,
    staleOverflow,
    articleCount:
      sortedNews.length + sortedPossible.length + backgroundItems.length,
    jobAdCount: sortedJobs.length + backgroundJobAds.length,
    repeatSuppressed,
    memoryRows,
    /**
     * En morgon med **bara** "Kanske relevant" räknas som tom.
     */
    isEmpty:
      sortedNews.length === 0 &&
      sortedJobs.length === 0 &&
      backgroundItems.length === 0 &&
      backgroundJobAds.length === 0,
  };
}

export interface MorningDeliveryOptions {
  /** Tjänstens publika adress, till avregistreringslänken. */
  appBaseUrl: string | null;
  /** Injicerbar för test. */
  now?: Date;
  /** Kör även på en helg — för manuell felsökning (`?force=1`). */
  force?: boolean;
  reserve?: boolean;
}

/**
 * Mottagarens levererade berättelser inom minnesfönstret.
 */
async function loadDeliveredMemory(
  userId: string,
  now: Date,
): Promise<DeliveredRecord[]> {
  const windowDays = resolveDeliveredMemoryDays();

  try {
    return await prisma.deliveredStory.findMany({
      where: {
        userId,
        deliveredAt: { gte: new Date(now.getTime() - windowDays * 86_400_000) },
      },
      select: {
        companyKey: true,
        companyName: true,
        title: true,
        url: true,
        deliveredAt: true,
      },
    });
  } catch (error) {
    console.error(`Leveransminnet kunde inte läsas för ${userId}:`, error);
    return [];
  }
}

/**
 * Skriver mejlets rader till `DeliveredStory`.
 *
 * `skipDuplicates` mot `@@unique([deliveryId, url])` gör en omkörning av samma
 * leverans till en tyst nolla. Fel loggas och sväljs: mejlet har redan gått
 * och leveransen *är* SENT — att märka den FAILED här hade fått nästa morgon
 * att ärva fönstret och mejla allt en gång till, alltså precis det minnet ska
 * förhindra, fast värre.
 */
async function rememberDelivered(
  userId: string,
  deliveryId: string,
  deliveredAt: Date,
  rows: readonly MemoryRow[],
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  try {
    await prisma.deliveredStory.createMany({
      data: rows.map((row) => ({
        userId,
        deliveryId,
        deliveredAt,
        companyKey: companyMatchKey(row.companyName),
        companyName: row.companyName,
        title: row.title,
        url: row.url,
        section: row.section,
      })),
      skipDuplicates: true,
    });
  } catch (error) {
    console.error(`Leveransminnet kunde inte skrivas för ${userId}:`, error);
  }
}

async function pruneDeliveredMemory(now: Date): Promise<number> {
  try {
    const { count } = await prisma.deliveredStory.deleteMany({
      where: { deliveredAt: { lt: deliveredMemoryCutoff(now) } },
    });

    return count;
  } catch (error) {
    console.error("Leveransminnet kunde inte städas:", error);
    return 0;
  }
}

async function deliverToUser(
  user: EligibleUser,
  runDate: Date,
  emailServiceRef: { current: EmailService | null },
  appBaseUrl: string | null,
  now: Date,
  procurementMailableSince: Date | null,
  reserve: boolean,
): Promise<DeliveryReportRow> {
  const base = {
    userId: user.id,
    email: user.email,
    articleCount: 0,
    jobAdCount: 0,
    emailId: null,
    error: null,
    repeatSuppressed: 0,
  };

  const retry = { label: `deliver/${user.id}` };

  // Dagens rad först: finns en avklarad är morgonen redan levererad, och det
  // är precis den omkörningsspärr Delivery-tabellen finns för.
  const existing = await withDbRetry(
    () =>
      prisma.delivery.findUnique({
        where: { userId_runDate: { userId: user.id, runDate } },
        select: { id: true, status: true, claimedAt: true },
      }),
    retry,
  );

  if (existing && decideOnExistingDelivery(existing, now, { reserve }) === "skip") {
    return {
      ...base,
      status: "skipped",
      skippedReason:
        existing.status === DeliveryStatus.PENDING
          ? "delivery-in-progress"
          : "already-delivered",
    };
  }

  // Fönstret ärvs från senaste *täckande* leveransen — dagens egen rad (den
  // fallerade vi just bestämt oss för att göra om) räknas inte som täckning.
  const previous = await withDbRetry(
    () =>
      prisma.delivery.findFirst({
        where: {
          userId: user.id,
          status: { in: [...COVERING_STATUSES] },
        },
        orderBy: { coveredUntil: "desc" },
        select: { coveredUntil: true },
      }),
    retry,
  );

  const window = resolveDeliveryWindow(previous?.coveredUntil ?? null, now);

  const delivery = existing
    ? await withDbRetry(
        () =>
          prisma.delivery.update({
            where: { id: existing.id },
            data: {
              status: DeliveryStatus.PENDING,
              claimedAt: now,
              sinceAt: window.sinceAt,
              coveredUntil: window.coveredUntil,
              error: null,
            },
            select: { id: true },
          }),
        retry,
      )
    : await prisma.delivery.create({
        data: {
          userId: user.id,
          runDate,
          sinceAt: window.sinceAt,
          coveredUntil: window.coveredUntil,
          status: DeliveryStatus.PENDING,
          claimedAt: now,
        },
        select: { id: true },
      });

  const companies: CompanyRow[] = await withDbRetry(
    () =>
      prisma.company.findMany({
        where: { userId: user.id },
        select: { id: true, name: true, createdAt: true },
      }),
    retry,
  );

  const companyIds = companies.map((company) => company.id);

  // Halvöppet fönster, `sinceAt < createdAt <= coveredUntil` — samma
  // definition som i schemakommentaren, så gränsposter varken dubbleras
  // eller tappas mellan två morgnar. Bara PENDING: en post användaren redan
  // bedömt i dashboarden är per definition sedd, och "osedda sedan förra
  // leveransen" är hela frågan.
  const [rawNewsItems, jobAds, mutedDomains, procurementRows] = await withDbRetry(
    () =>
      Promise.all([
        prisma.newsItem.findMany({
          where: {
            companyId: { in: companyIds },
            status: NewsItemStatus.PENDING,
            createdAt: { gt: window.sinceAt, lte: window.coveredUntil },
          },
          select: {
            id: true,
            companyId: true,
            title: true,
            snippet: true,
            url: true,
            publishedAt: true,
          },
        }),
        prisma.jobAd.findMany({
          where: {
            companyId: { in: companyIds },
            createdAt: { gt: window.sinceAt, lte: window.coveredUntil },
          },
          select: {
            id: true,
            companyId: true,
            headline: true,
            employerName: true,
            occupation: true,
            municipality: true,
            url: true,
            publishedAt: true,
          },
        }),
        getMutedDomains(user.id),
        // Upphandlingar: samma fönster på createdAt — se procurementPolicy.ts
        // för spärrarna utöver det. Ingen fråga alls utan spärrdatum.
        procurementMailableSince
          ? prisma.procurementNotice.findMany({
              where: {
                companyId: { in: companyIds },
                outcome: { not: null },
                createdAt: {
                  gt: window.sinceAt,
                  lte: window.coveredUntil,
                  gte: procurementMailableSince,
                },
              },
              select: {
                id: true,
                companyId: true,
                title: true,
                buyerName: true,
                url: true,
                publishedAt: true,
                createdAt: true,
                outcome: true,
              },
            })
          : Promise.resolve([]),
      ]),
    retry,
  );

  const delivered = await loadDeliveredMemory(user.id, now);
  const bodyVerified = await loadBodyVerified(rawNewsItems);

  /**
   * Källor användaren själv valt bort.
   *
   * Filtreras här, i leveransen, och aldrig i insamlingen. `Article` är
   * gemensam för alla som bevakar samma bolag, så en filtrering placerad före
   * delningspunkten hade låtit en användares omdöme radera en annans nyheter.
   * Regeln är att allt användarspecifikt hör hemma efter delningen, och den
   * här raden är var delningen slutar.
   *
   * Jobbannonserna rörs inte: de kommer från Platsbanken och har ingen
   * publicist att vara missnöjd med.
   */
  const newsItems = rawNewsItems.filter(
    (row) =>
      !isMutedUrl(row.url, mutedDomains) &&
      // Sidtyper som aldrig är en bolagshändelse (fondkurssidor,
      // insiderregister, sportsektioner) mejlas inte, oavsett när raden
      // sparades: spärren i scoreHit stoppar nya rader, men rader som
      // persisterades innan den fanns skulle annars ligga kvar i "Kanske
      // relevant" tills någon bedömt dem. De rörs inte i databasen och syns
      // fortfarande i dashboarden.
      matchNonArticlePage(row.url) === null,
  );

  const summary = composeSummary(
    companies,
    newsItems,
    jobAds,
    window.sinceAt,
    now,
    delivered,
    bodyVerified,
  );

  const companyNameById = new Map(companies.map((company) => [company.id, company.name]));
  const procurementItems = selectProcurementForMail({
    rows: procurementRows.map((row) => ({
      ...row,
      companyName: companyNameById.get(row.companyId) ?? "",
    })),
    sinceAt: window.sinceAt,
    coveredUntil: window.coveredUntil,
    mailableSince: procurementMailableSince,
    now,
    backgroundCompanyIds: new Set(
      companies
        .filter((company) => isBackgroundWatch(company.createdAt, window.sinceAt))
        .map((company) => company.id),
    ),
  });

  const skipWith = async (reason: string): Promise<DeliveryReportRow> => {
    // SKIPPED täcker fönstret: en tyst morgon är avklarad, inte misslyckad.
    // Utan det hade en avregistrerad användares fönster växt för alltid och
    // första mejlet efter en återaktivering blivit ett arkivutskick.
    await withDbRetry(
      () =>
        prisma.delivery.update({
          where: { id: delivery.id },
          data: {
            status: DeliveryStatus.SKIPPED,
            claimedAt: null,
            articleCount: summary.articleCount,
            jobAdCount: summary.jobAdCount,
          },
        }),
      retry,
    );

    return {
      ...base,
      articleCount: summary.articleCount,
      jobAdCount: summary.jobAdCount,
      repeatSuppressed: summary.repeatSuppressed,
      status: "skipped",
      skippedReason: reason,
    };
  };

  // En upphandling räcker som skäl att mejla, precis som en nyhet. Den
  // räknas inte in i Delivery.articleCount/jobAdCount — de betyder samma
  // sak som på master.
  if (summary.isEmpty && procurementItems.length === 0) {
    // Skilt skäl när det var minnet som tömde morgonen, så att svaret visar
    // skillnaden mellan "inget hände" och "inget nytt hände". Båda är SKIPPED
    // och täcker fönstret — se kommentaren vid `isEmpty`.
    return skipWith(
      summary.repeatSuppressed > 0 ? "only-repeats" : "no-new-items",
    );
  }

  if (!isDeliverableEmail(user.email)) {
    return skipWith("undeliverable-address");
  }

  if (user.morningEmailOptOutAt !== null) {
    return skipWith("unsubscribed");
  }

  let sentProviderId: string | null = null;

  try {
    // Instansieras först när något faktiskt ska mejlas, så att en saknad
    // mejlkonfiguration inte sänker en morgon utan innehåll.
    emailServiceRef.current ??= EmailService.fromEnv();

    const sendResult = await emailServiceRef.current.sendMorningSummary(
      summary.newsItems,
      {
        to: user.email,
        possibleItems: summary.possibleItems,
        jobAds: summary.jobAds,
        backgroundItems: summary.backgroundItems,
        backgroundJobAds: summary.backgroundJobAds,
        backgroundOverflow: summary.backgroundOverflow,
        possibleOverflow: summary.possibleOverflow,
        staleOverflow: summary.staleOverflow,
        unsubscribeUrl: buildUnsubscribeUrl(user.id, appBaseUrl),
        appBaseUrl,
        procurementItems,
      },
    );

    sentProviderId = sendResult.id;
    const sentAt = new Date();

    await withDbRetry(
      () =>
        prisma.delivery.update({
          where: { id: delivery.id },
          data: {
            status: DeliveryStatus.SENT,
            claimedAt: null,
            sentAt,
            providerId: sendResult.id,
            articleCount: summary.articleCount,
            jobAdCount: summary.jobAdCount,
          },
        }),
      retry,
    );

    await rememberDelivered(user.id, delivery.id, sentAt, summary.memoryRows);

    console.log(
      `Morning delivery sent to ${user.email} (${sendResult.id}) with ` +
        `${summary.articleCount} articles and ${summary.jobAdCount} job ads.`,
    );

    return {
      ...base,
      articleCount: summary.articleCount,
      jobAdCount: summary.jobAdCount,
      repeatSuppressed: summary.repeatSuppressed,
      status: "sent",
      skippedReason: null,
      emailId: sendResult.id,
    };
  } catch (error) {
    const message =
      error instanceof EmailServiceError
        ? error.message
        : formatErrorMessage(error);

    if (sentProviderId !== null) {
      // Mejlet gick men utfallet kunde inte skrivas. Raden står kvar som
      // PENDING med claim: morgonkörningen väntar ut leaset, och
      // reservförsöket rör aldrig en PENDING-rad (`decideOnExistingDelivery`).
      console.error(
        `Morning delivery sent to ${user.email} (${sentProviderId}) but the ` +
          "Delivery row could not be marked SENT:",
        error,
      );

      return {
        ...base,
        articleCount: summary.articleCount,
        jobAdCount: summary.jobAdCount,
        repeatSuppressed: summary.repeatSuppressed,
        status: "sent",
        skippedReason: null,
        emailId: sentProviderId,
        error: message,
      };
    }

    console.error(`Failed to send morning delivery to ${user.email}:`, error);

    // FAILED täcker inte: nästa morgon ärver den här morgonens sinceAt och
    // blir bredare. Det är hela poängen med kolumnen.
    await withDbRetry(
      () =>
        prisma.delivery.update({
          where: { id: delivery.id },
          data: {
            status: DeliveryStatus.FAILED,
            claimedAt: null,
            error: message.slice(0, 500),
          },
        }),
      retry,
    );

    return {
      ...base,
      articleCount: summary.articleCount,
      jobAdCount: summary.jobAdCount,
      repeatSuppressed: summary.repeatSuppressed,
      status: "failed",
      skippedReason: null,
      error: message,
    };
  }
}

export async function runMorningDelivery(
  options: MorningDeliveryOptions,
): Promise<MorningDeliveryResult> {
  const now = options.now ?? new Date();
  const startedAt = Date.now();

  // Helgen skickar inga mejl — måndagen täcker hela helgen i ett utskick.
  // AVGÖRANDE att det sker här, innan någon Delivery-rad skapas: en
  // SKIPPED-rad täcker sitt fönster, och då hade måndagen bara ärvt
  // söndagens gräns i stället för fredagens. Se `isStockholmWeekend`.
  if (!options.force && isStockholmWeekend(now)) {
    console.log("Morgonleverans: helg i Stockholm — måndagen tar fönstret.");

    return {
      usersProcessed: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
      repeatSuppressed: 0,
      deliveredMemoryPruned: 0,
      durationMs: Date.now() - startedAt,
      deliveries: [],
      weekendSkipped: true,
    };
  }

  const runDate = stockholmRunDate(now);

  const users: EligibleUser[] = await withDbRetry(
    () =>
      prisma.user.findMany({
        where: {
          companies: { some: {} },
          OR: entitledUserOr(now, resolveAdminEmails()),
        },
        select: {
          id: true,
          email: true,
          morningEmailOptOutAt: true,
        },
        orderBy: { id: "asc" },
      }),
    { label: "deliver/mottagare" },
  );

  // Instansieras lat och delas mellan mottagarna — samma mönster som i
  // cron/search: en morgon utan innehåll ska inte kräva mejlkonfiguration.
  const emailServiceRef: { current: EmailService | null } = { current: null };
  const deliveries: DeliveryReportRow[] = [];

  // En gång per körning: tidpunkten före vilken inga upphandlingar mejlas.
  const procurementMailableSince = await resolveProcurementMailableSince();

  // I följd, inte parallellt: mottagarantalet är litet än, och mejlvägen är
  // det känsliga ledet. När mottagarna blir fler än en funktion hinner med är
  // rätt väg claim-loopen ur kö-arkitekturen (status+claimedAt-indexet finns
  // redan), inte parallellism inom en körning.
  for (const user of users) {
    try {
      deliveries.push(
        await deliverToUser(
          user,
          runDate,
          emailServiceRef,
          options.appBaseUrl,
          now,
          procurementMailableSince,
          options.reserve ?? false,
        ),
      );
    } catch (error) {
      console.error(`Morning delivery failed for ${user.email}:`, error);

      deliveries.push({
        userId: user.id,
        email: user.email,
        status: "failed",
        skippedReason: null,
        articleCount: 0,
        jobAdCount: 0,
        emailId: null,
        error: formatErrorMessage(error),
        repeatSuppressed: 0,
      });
    }
  }

  const deliveredMemoryPruned = await pruneDeliveredMemory(now);
  const repeatSuppressed = deliveries.reduce(
    (total, row) => total + row.repeatSuppressed,
    0,
  );

  if (repeatSuppressed > 0) {
    console.log(
      "leveransminne",
      JSON.stringify({ upprepningar: repeatSuppressed, stadade: deliveredMemoryPruned }),
    );
  }

  return {
    usersProcessed: users.length,
    sent: deliveries.filter((row) => row.status === "sent").length,
    skipped: deliveries.filter((row) => row.status === "skipped").length,
    failed: deliveries.filter((row) => row.status === "failed").length,
    repeatSuppressed,
    deliveredMemoryPruned,
    durationMs: Date.now() - startedAt,
    deliveries,
    ...(options.reserve ? { reserve: true } : {}),
  };
}
