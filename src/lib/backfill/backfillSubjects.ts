import { prisma } from "@/lib/prisma";
import { NewsItemStatus } from "@/generated/prisma/enums";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { deriveConfident, dueAtFrom } from "@/lib/backfill/backfillPolicy";

/**
 * Steg B i kö-arkitekturen — flyttar befintlig data till kö-modellen.
 *
 * `Company` delas i `Subject` (bolaget vi söker på) och `Watch` (att någon
 * bevakar det). `NewsItem` blir `Article` under bolaget, `JobAd` blir
 * `JobPosting`. Ingenting tas bort: gamla tabeller står orörda tills växlingen
 * är gjord och har fått ligga en vecka.
 *
 * **Tre egenskaper som gör den här körbar skarpt, och som är lätta att missa:**
 *
 * 1. **Den är idempotent.** Allt skrivande går via `skipDuplicates` eller
 *    upsert på den nya unikhetsnyckeln. Andra körningen ska ge noll skapade
 *    rader — samma kontroll som avslöjade Bings `tid`-länkar, och den enda
 *    som faktiskt bevisar att en backfill är klar.
 *
 * 3. **Den är sidindelad och avbrytbar.** En körning som tar slut på tid
 *    lämnar ett giltigt läge och en markör att fortsätta från. Inget här är
 *    inlindat i en transaktion, eftersom en backfill ska vara *återupptagbar*
 *    snarare än atomär — och en transaktion över tiotusen rader är dessutom
 *    precis det som slår i tidsgränsen.
 */

export interface BackfillPageResult {
  /** Bolag som gicks igenom i den här sidan. */
  companiesScanned: number;
  subjectsCreated: number;
  watchesCreated: number;
  articlesCreated: number;
  articleStatesCreated: number;
  jobPostingsCreated: number;
  /** Markör att skicka in i nästa anrop. Null när allt är genomgånget. */
  nextCursor: string | null;
  done: boolean;
}

const EMPTY_PAGE: BackfillPageResult = {
  companiesScanned: 0,
  subjectsCreated: 0,
  watchesCreated: 0,
  articlesCreated: 0,
  articleStatesCreated: 0,
  jobPostingsCreated: 0,
  nextCursor: null,
  done: true,
};

/**
 * Skapar eller hittar bolaget, och drar `nextDueAt` bakåt om en annan
 * bevakning av samma bolag är mer eftersatt.
 *
 * Minsta värdet vinner därför att kön är en gemensam resurs: om två användare
 * bevakar Volvo och den enas rad kontrollerades i natt medan den andras aldrig
 * kontrollerats, är det den senare som ska styra. Att ta det första värdet
 * hade betytt att ordningen avgjordes av vilket bolags-id som råkade komma
 * först i sidan.
 */
async function upsertSubject(
  name: string,
  lastCheckedAt: Date | null,
  now: Date,
): Promise<{ id: string; created: boolean }> {
  const key = companyMatchKey(name);
  const nextDueAt = dueAtFrom(lastCheckedAt, now);

  const existing = await prisma.subject.findUnique({
    where: { key },
    select: { id: true, nextDueAt: true },
  });

  if (!existing) {
    const created = await prisma.subject.create({
      data: { key, displayName: name, nextDueAt },
      select: { id: true },
    });

    return { id: created.id, created: true };
  }

  if (nextDueAt < existing.nextDueAt) {
    await prisma.subject.update({
      where: { id: existing.id },
      data: { nextDueAt },
    });
  }

  return { id: existing.id, created: false };
}

interface CompanyRow {
  id: string;
  name: string;
  userId: string;
  lastCheckedAt: Date | null;
}

async function backfillCompany(
  company: CompanyRow,
  now: Date,
): Promise<
  Omit<BackfillPageResult, "companiesScanned" | "nextCursor" | "done">
> {
  const subject = await upsertSubject(company.name, company.lastCheckedAt, now);

  // `label` är användarens egen stavning och sparas som den skrevs — det är
  // den som visas i gränssnittet och i mejlet. `Subject.displayName` kan vara
  // en annan användares variant av samma namn.
  const watch = await prisma.watch.createMany({
    data: [
      { userId: company.userId, subjectId: subject.id, label: company.name },
    ],
    skipDuplicates: true,
  });

  const newsItems = await prisma.newsItem.findMany({
    where: { companyId: company.id },
    select: {
      title: true,
      snippet: true,
      url: true,
      publishedAt: true,
      status: true,
      createdAt: true,
    },
  });

  const articles = await prisma.article.createMany({
    data: newsItems.map((item) => ({
      subjectId: subject.id,
      url: item.url,
      title: item.title,
      snippet: item.snippet,
      publishedAt: item.publishedAt,
      confident: deriveConfident(item, company.name),
      // Den ursprungliga tidsstämpeln, inte nu. Se modulens huvudkommentar.
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
    })),
    skipDuplicates: true,
  });

  // Bara bedömda artiklar får en rad. Frånvaro betyder PENDING — se
  // `ArticleState` i schemat för varför tabellen inte förfylls.
  const judged = newsItems.filter(
    (item) => item.status !== NewsItemStatus.PENDING,
  );
  let articleStatesCreated = 0;

  if (judged.length > 0) {
    const rows = await prisma.article.findMany({
      where: {
        subjectId: subject.id,
        url: { in: judged.map((item) => item.url) },
      },
      select: { id: true, url: true },
    });
    const idByUrl = new Map(rows.map((row) => [row.url, row.id]));

    const states = await prisma.articleState.createMany({
      data: judged.flatMap((item) => {
        const articleId = idByUrl.get(item.url);

        return articleId
          ? [{ userId: company.userId, articleId, status: item.status }]
          : [];
      }),
      skipDuplicates: true,
    });

    articleStatesCreated = states.count;
  }

  const jobAds = await prisma.jobAd.findMany({
    where: { companyId: company.id },
  });

  const jobPostings = await prisma.jobPosting.createMany({
    data: jobAds.map((ad) => ({
      subjectId: subject.id,
      externalId: ad.externalId,
      headline: ad.headline,
      employerName: ad.employerName,
      workplaceName: ad.workplaceName,
      organizationNumber: ad.organizationNumber,
      occupation: ad.occupation,
      municipality: ad.municipality,
      region: ad.region,
      url: ad.url,
      publishedAt: ad.publishedAt,
      deadline: ad.deadline,
      createdAt: ad.createdAt,
      updatedAt: ad.createdAt,
    })),
    skipDuplicates: true,
  });

  return {
    subjectsCreated: subject.created ? 1 : 0,
    watchesCreated: watch.count,
    articlesCreated: articles.count,
    articleStatesCreated,
    jobPostingsCreated: jobPostings.count,
  };
}

export interface BackfillOptions {
  /** Antal bolag per anrop. Håll det lågt nog att svaret hinner returneras. */
  limit?: number;
  /** `Company.id` att fortsätta efter. Utelämnas i första anropet. */
  cursor?: string | null;
  /** Injicerbar för test. */
  now?: Date;
}

const DEFAULT_LIMIT = 200;

/**
 * Kör en sida av backfillen.
 *
 * Sorterad på `id` och inte på `createdAt`: markören måste vara unik för att
 * en sida inte ska hoppa över eller upprepa rader, och två bolag skapade i
 * samma millisekund har samma `createdAt`. Ordningen spelar ingen roll för
 * resultatet — bara att den är total och stabil.
 */
export async function runBackfillPage(
  options: BackfillOptions = {},
): Promise<BackfillPageResult> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), 1000);
  const now = options.now ?? new Date();

  const companies = await prisma.company.findMany({
    where: options.cursor ? { id: { gt: options.cursor } } : undefined,
    orderBy: { id: "asc" },
    take: limit,
    select: { id: true, name: true, userId: true, lastCheckedAt: true },
  });

  if (companies.length === 0) {
    return EMPTY_PAGE;
  }

  const totals = { ...EMPTY_PAGE, companiesScanned: 0 };

  for (const company of companies) {
    const result = await backfillCompany(company, now);

    totals.companiesScanned += 1;
    totals.subjectsCreated += result.subjectsCreated;
    totals.watchesCreated += result.watchesCreated;
    totals.articlesCreated += result.articlesCreated;
    totals.articleStatesCreated += result.articleStatesCreated;
    totals.jobPostingsCreated += result.jobPostingsCreated;
  }

  const done = companies.length < limit;

  return {
    ...totals,
    nextCursor: done ? null : companies[companies.length - 1].id,
    done,
  };
}

/**
 * Fångar upp bolag som lagts till *efter* backfillen.
 *
 * Körs av ingest-vågen före claimet. Sättet att hitta luckorna är samma som i
 * `verifyBackfill`: nyckeln är `companyMatchKey()`, alltså JavaScript, så två
 * genomläsningar och en jämförelse i minnet är den väg som finns. Vid dagens
 * bestånd (hundratals rader) är det billigt; vid 15 000 blir det den dyraste
 * frågan i vågen och ska ersättas av att gränssnittet skriver `Watch` direkt
 * — då försvinner hela funktionen med steg D.
 */
export async function syncCompaniesWithoutWatch(
  now: Date = new Date(),
): Promise<{ companiesSynced: number }> {
  const pairKey = (userId: string, key: string) => `${userId}\u0000${key}`;

  const [companies, watches] = await Promise.all([
    prisma.company.findMany({
      select: { id: true, name: true, userId: true, lastCheckedAt: true },
    }),
    prisma.watch.findMany({
      select: { userId: true, subject: { select: { key: true } } },
    }),
  ]);

  const covered = new Set(
    watches.map((row) => pairKey(row.userId, row.subject.key)),
  );

  const uncovered = companies.filter(
    (company) => !covered.has(pairKey(company.userId, companyMatchKey(company.name))),
  );

  // Hela backfill-steget per bolag, inte bara Subject + Watch: ett bolag som
  // redan hunnit sökas manuellt har `NewsItem`-rader, och de ska med så att
  // leveransen inte mejlar om dem som nyheter. Idempotent, precis som sidorna.
  for (const company of uncovered) {
    await backfillCompany(company, now);
  }

  return { companiesSynced: uncovered.length };
}

export interface BackfillVerification {
  companies: number;
  subjects: number;
  watches: number;
  newsItems: number;
  articles: number;
  jobAds: number;
  jobPostings: number;
  /** Bolag utan motsvarande bevakning. Ska vara noll när backfillen är klar. */
  companiesWithoutWatch: number;
}

/**
 * Räkningarna som avgör om backfillen är klar.
 *
 * `articles` är med avsikt *inte* lika med `newsItems` när backfillen lyckats:
 * två bevakningar av samma bolag hade var sin kopia av samma artikel, och
 * poängen med `Subject` är att de nu är en rad. Skillnaden är besparingen, inte
 * ett fel. Detsamma gäller `subjects` mot `companies`.
 *
 * **Talet som ska vara noll är `companiesWithoutWatch`**, och det är också det
 * enda som inte går att räkna fram i databasen: nyckeln är `companyMatchKey()`,
 * alltså JavaScript. Därför två fulla genomläsningar och en jämförelse i
 * minnet. Det är dyrt per anrop men körs för hand efter en backfill, inte i en
 * loop — och alternativet, att lita på att två räknare *råkar* stämma, är
 * precis den sortens kontroll som säger "klart" när något saknas.
 */
export async function verifyBackfill(): Promise<BackfillVerification> {
  const [companies, subjects, newsItems, articles, jobAds, jobPostings] =
    await Promise.all([
      prisma.company.count(),
      prisma.subject.count(),
      prisma.newsItem.count(),
      prisma.article.count(),
      prisma.jobAd.count(),
      prisma.jobPosting.count(),
    ]);

  // Skiljetecknet är en nolla och inte ett mellanslag: nyckeln kan innehålla
  // mellanslag ("bergas ljusdal"), och en sammanslagning som kan kollidera
  // vore en tyst felkälla i just den kontroll som ska fånga tysta fel.
  const pairKey = (userId: string, key: string) => `${userId}\u0000${key}`;

  const companyRows = await prisma.company.findMany({
    select: { userId: true, name: true },
  });
  const watchRows = await prisma.watch.findMany({
    select: { userId: true, subject: { select: { key: true } } },
  });

  const covered = new Set(
    watchRows.map((row) => pairKey(row.userId, row.subject.key)),
  );

  const companiesWithoutWatch = companyRows.filter(
    (row) => !covered.has(pairKey(row.userId, companyMatchKey(row.name))),
  ).length;

  return {
    companies,
    subjects,
    watches: watchRows.length,
    newsItems,
    articles,
    jobAds,
    jobPostings,
    companiesWithoutWatch,
  };
}
