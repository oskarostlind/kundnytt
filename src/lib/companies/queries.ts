import { NewsItemStatus } from "@/generated/prisma/enums";
import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import type { CompanyFilterRow } from "@/lib/companies/companyFilters";
import { getMutedDomains } from "@/lib/news/mutedSources";
import { isMutedUrl } from "@/lib/news/reportPolicy";
import { prisma } from "@/lib/prisma";
import {
  isActiveJobAd,
  isRecentNews,
  JOB_AD_FALLBACK_DAYS,
  TED_WINDOW_DAYS,
  windowStart,
} from "@/lib/signals/definitions";
import { parseMatchMode, type MatchMode } from "@/lib/search/matchMode";
import {
  DEFAULT_SENSITIVITY,
  isSensitivityLevel,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";

export interface CompanyNewsHistoryRow {
  id: string;
  title: string;
  snippet: string | null;
  url: string;
  status: (typeof NewsItemStatus)[keyof typeof NewsItemStatus];
  publishedAt: Date | null;
  createdAt: Date;
}

export interface CompanyJobAdRow {
  id: string;
  headline: string;
  employerName: string;
  occupation: string | null;
  municipality: string | null;
  url: string;
  publishedAt: Date | null;
  deadline: Date | null;
}

export interface CompanyWithNewsItems {
  id: string;
  name: string;
  newsItems: CompanyNewsHistoryRow[];
  jobAds: CompanyJobAdRow[];
}

/** En rad i bolagsregistret på /dashboard/companies. */
export interface CompanyIndexRow extends CompanyFilterRow {
  id: string;
  name: string;
  /** Tio siffror utan bindestreck, eller null när berikningen inte hittat
      något. */
  orgNumber: string | null;
  municipality: string | null;
  /** Senaste säkra artikeln — bara det registret visar per rad. Hela
      historiken har en egen sida. */
  latestItem: {
    title: string;
    publishedAt: Date | null;
    createdAt: Date;
  } | null;
}

export interface CompanyIndexView {
  companies: CompanyIndexRow[];
  accountDefault: SensitivityLevel;
  /** Bolag med en egen filternivå, alltså de som inte följer förvalet. */
  overriddenCount: number;
}

/**
 * Hur många av de senaste artiklarna som prövas för "senaste nyhet". Raden
 * ska visa samma sorts nyhet som Start och mejlet — en säker träff — och den
 * senaste säkra ligger nästan alltid bland de fem senaste.
 */
const LATEST_CANDIDATES = 10;

/**
 * Bolagslistan som "Mina bolag" behöver den: en rad per bolag med org.nr,
 * säteskommun och den senaste säkra nyheten. En artikel och inte fyra —
 * raden är en ingång till bolagssidan, inte ett flöde. Kontots filterförval
 * följer med i samma anrop eftersom känslighetspanelen ändå behöver det.
 */
export async function getCompanyIndexView(
  userId: string,
  now: Date = new Date(),
): Promise<CompanyIndexView> {
  const jobAdSince = windowStart(now, JOB_AD_FALLBACK_DAYS);
  const tedSince = windowStart(now, TED_WINDOW_DAYS);

  // En fråga för listan, menyerna och "Visa bara". Relationerna hämtas med
  // `take: 1` och samma grova fönster som korten på Start; reglerna som
  // avgör ligger i `signals/definitions.ts`, så att filtret och korten
  // alltid räknar samma bolag.
  const [companies, account, mutedDomains] = await Promise.all([
    prisma.company.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        newsSensitivity: true,
        profile: {
          select: {
            orgNumber: true,
            municipality: true,
            county: true,
            sniText: true,
            seat: true,
          },
        },
        newsItems: {
          where: { status: { not: NewsItemStatus.REJECTED } },
          select: {
            title: true,
            snippet: true,
            url: true,
            publishedAt: true,
            createdAt: true,
          },
          orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
          take: LATEST_CANDIDATES,
        },
        jobAds: {
          where: {
            OR: [
              { deadline: { gte: now } },
              { deadline: null, publishedAt: { gte: jobAdSince } },
              { deadline: null, publishedAt: null, createdAt: { gte: jobAdSince } },
            ],
          },
          select: { deadline: true, publishedAt: true, createdAt: true },
          take: 1,
        },
        procurementNotices: {
          where: {
            OR: [
              { publishedAt: { gte: tedSince } },
              { publishedAt: null, createdAt: { gte: tedSince } },
            ],
          },
          select: { outcome: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { newsSensitivity: true },
    }),
    getMutedDomains(userId),
  ]);

  return {
    companies: companies.map((company) => {
      const latest = company.newsItems.find(
        (item) =>
          !isMutedUrl(item.url, mutedDomains) &&
          deriveConfident(item, company.name),
      );
      const municipality = company.profile?.municipality ?? null;
      const seat = company.profile?.seat?.trim() || null;

      return {
        id: company.id,
        name: company.name,
        orgNumber: company.profile?.orgNumber ?? null,
        municipality,
        county: company.profile?.county ?? null,
        // Bara klartext: en SNI-kod utan text säger ingenting i en meny.
        industry: company.profile?.sniText?.trim() || null,
        place: seat && seat !== municipality ? seat : null,
        flags: {
          nyheter: latest !== undefined && isRecentNews(latest, now),
          rekryterar: company.jobAds.some((ad) => isActiveJobAd(ad, now)),
          upphandling: company.procurementNotices.length > 0,
          vunnit: company.procurementNotices.some((notice) => notice.outcome === "WON"),
          forlorat: company.procurementNotices.some((notice) => notice.outcome === "LOST"),
        },
        latestItem: latest
          ? {
              title: latest.title,
              publishedAt: latest.publishedAt,
              createdAt: latest.createdAt,
            }
          : null,
      };
    }),
    accountDefault: isSensitivityLevel(account?.newsSensitivity)
      ? account.newsSensitivity
      : DEFAULT_SENSITIVITY,
    overriddenCount: companies.filter((company) =>
      isSensitivityLevel(company.newsSensitivity),
    ).length,
  };
}

export async function getCompanyWithNewsItems(
  companyId: string,
  userId: string,
): Promise<CompanyWithNewsItems | null> {
  return prisma.company.findFirst({
    where: {
      id: companyId,
      userId,
    },
    select: {
      id: true,
      name: true,
      newsItems: {
        select: {
          id: true,
          title: true,
          snippet: true,
          url: true,
          status: true,
          publishedAt: true,
          createdAt: true,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      },
      jobAds: {
        select: {
          id: true,
          headline: true,
          employerName: true,
          occupation: true,
          municipality: true,
          url: true,
          publishedAt: true,
          deadline: true,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      },
    },
  });
}

/** Faktarutans underlag: registerdata, upphandlingar och bevakningsläget. */
export interface CompanyProfileView {
  createdAt: Date;
  sensitivity: SensitivityLevel | null;
  matchMode: MatchMode;
  accountDefault: SensitivityLevel;
  profile: {
    orgNumber: string | null;
    legalForm: string | null;
    sniCode: string | null;
    sniText: string | null;
    address: string | null;
    registeredAt: Date | null;
    registryStatus: string | null;
    businessDescription: string | null;
    bolagsverketAt: Date | null;
    employeeSizeClass: string | null;
    workplaceCount: number | null;
    municipality: string | null;
    county: string | null;
    scbAt: Date | null;
    website: string | null;
    logoUrl: string | null;
    tedAt: Date | null;
    enrichedAt: Date | null;
  } | null;
  procurementNotices: {
    id: string;
    title: string;
    buyerName: string | null;
    outcome: "WON" | "LOST" | "UNKNOWN" | null;
    url: string;
    publishedAt: Date | null;
  }[];
}

/**
 * Berikningen för profilsidan. Egen fråga och inte en utökning av
 * `getCompanyWithNewsItems`: den frågan används också av flöden som inte
 * bryr sig om faktarutan, och profilen är ändå en annan livscykel — den kan
 * saknas helt medan artiklarna finns.
 */
export async function getCompanyProfileView(
  companyId: string,
  userId: string,
): Promise<CompanyProfileView | null> {
  const [company, account] = await Promise.all([
    prisma.company.findFirst({
      where: { id: companyId, userId },
      select: {
        createdAt: true,
        newsSensitivity: true,
        matchMode: true,
        profile: true,
        procurementNotices: {
          select: {
            id: true,
            title: true,
            buyerName: true,
            outcome: true,
            url: true,
            publishedAt: true,
          },
          orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
          take: 100,
        },
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { newsSensitivity: true },
    }),
  ]);

  if (!company) {
    return null;
  }

  return {
    createdAt: company.createdAt,
    sensitivity: isSensitivityLevel(company.newsSensitivity)
      ? company.newsSensitivity
      : null,
    matchMode: parseMatchMode(company.matchMode),
    accountDefault: isSensitivityLevel(account?.newsSensitivity)
      ? account.newsSensitivity
      : DEFAULT_SENSITIVITY,
    profile: company.profile,
    procurementNotices: company.procurementNotices,
  };
}

export interface CompanyNameRow {
  id: string;
  name: string;
  /** Säteskommun ur berikningen — skiljer två bolag med liknande namn åt i sökrutan. */
  municipality: string | null;
}

/**
 * Alla bolagsnamn, A–Ö på svenska. Underlag för sökrutan på Start och på
 * bolagssidan — id, namn och kommun, inget mer: listan följer med varje
 * sidvisning och ska väga som en lista, inte som ett register.
 */
export async function getCompanyNames(
  userId: string,
): Promise<CompanyNameRow[]> {
  const rows = await prisma.company.findMany({
    where: { userId },
    select: { id: true, name: true, profile: { select: { municipality: true } } },
  });
  const companies = rows.map((row) => ({
    id: row.id,
    name: row.name,
    municipality: row.profile?.municipality ?? null,
  }));

  // Sorteras här och inte i databasen: å/ä/ö ska ligga sist som i ett svenskt
  // register, oavsett vilken collation databasen råkar ha.
  return companies.sort((a, b) => a.name.localeCompare(b.name, "sv"));
}

export async function companyBelongsToUser(
  companyId: string,
  userId: string,
): Promise<boolean> {
  const company = await prisma.company.findFirst({
    where: {
      id: companyId,
      userId,
    },
    select: { id: true },
  });

  return company !== null;
}
