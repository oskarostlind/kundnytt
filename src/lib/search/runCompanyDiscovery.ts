import type { MorningSummaryNewsItem } from "@/lib/email/EmailService";
import type { JobTechService } from "@/lib/jobs/JobTechService";
import { persistJobAds } from "@/lib/jobs/persistJobAds";
import type { CompanyJobSearchResult } from "@/lib/jobs/runCompanyJobSearch";
import { persistRejectedHits } from "@/lib/ingest/persistRejectedHits";
import { persistSearchHitsAsPending } from "@/lib/news/persistSearchHits";
import {
  collectCompanyHits,
  type CollectedJobHits,
  type CompanySourceOutcome,
} from "@/lib/search/collectCompanyHits";
import {
  resolveBackfillWindowDays,
  resolveBackgroundPerCompany,
  resolveWindowDays,
  splitByRecency,
  splitFirstRun,
} from "@/lib/search/recency";
import { DEFAULT_MATCH_MODE, type MatchMode } from "@/lib/search/matchMode";
import { filterAndRankHits } from "@/lib/search/relevance";
import {
  DEFAULT_SENSITIVITY,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";
import { RssFeedService } from "@/lib/search/RssFeedService";
import { SearchService } from "@/lib/search/SearchService";

// Käll-utfallet definieras numera där hämtningen bor. Återexporteras här så
// att befintliga importvägar står kvar.
export type { CompanySourceOutcome };

export interface CompanyDiscoveryResult {
  companyId: string;
  companyName: string;
  rssFound: number;
  gnewsFound: number;
  found: number;
  relevant: number;
  filteredOut: number;
  created: number;
  skipped: number;
  /** Nya artiklar äldre än tidsfönstret — sparade, men inte mejlade. */
  archived: number;
  /**
   * Sant när bolaget aldrig sökts förut. Då är hela fyndet historia, och
   * ingenting hamnar i `createdItems` — allt går till `backgroundItems`.
   */
  firstRun: boolean;
  /** Nya artiklar som namnger bolaget och ligger inom fönstret — dessa mejlas. */
  createdItems: MorningSummaryNewsItem[];
  /** Nya artiklar utan namnträff — dessa syns bara i dashboarden. */
  createdPossibleItems: MorningSummaryNewsItem[];
  backgroundItems: MorningSummaryNewsItem[];
  /** Jobbannonser från första körningen. Samma resonemang som ovan. */
  backgroundJobAds: CompanyJobSearchResult["createdItems"];
  /** Jobbannonser från Platsbanken. Egen datamodell, egen sektion i mejlet. */
  jobs: CompanyJobSearchResult;
  /**
   * Vad varje källa gav, innan sammanslagningen döljer skillnaden. En källa
   * som ger noll medan en annan täcker upp syns bara här.
   */
  perSource: CompanySourceOutcome[];
}

async function persistCollectedJobs(
  companyId: string,
  companyName: string,
  jobs: CollectedJobHits,
): Promise<Omit<CompanyJobSearchResult, "archived">> {
  const { created, skipped, createdItems } = await persistJobAds(
    companyId,
    jobs.matched,
  );

  return {
    ok: jobs.ok,
    found: jobs.found,
    matched: jobs.matched.length,
    created,
    skipped,
    createdItems: createdItems.map((item) => ({ ...item, companyName })),
  };
}

export interface CompanyDiscoveryOptions {
  /**
   * Sant när bolaget aldrig sökts förut (`Company.lastCheckedAt === null`).
   *
   * Markören finns redan och sätts av `markCompaniesChecked` efter varje
   * grupp, så första körningen behöver ingen ny kolumn — bara att någon
   * faktiskt läser den.
   */
  firstRun?: boolean;
  /**
   * Ligger i optionsobjektet och inte som ett sjunde positionsargument: den
   * här funktionen har redan fem, och ett sjätte som ibland är ett objekt och
   * ibland en sträng är precis den sortens signatur som blir fel vid nästa
   * ändring.
   */
  sensitivity?: SensitivityLevel;
  matchMode?: MatchMode;
  /** Injiceras av testerna. */
  now?: Date;
}

export async function runCompanyDiscovery(
  companyId: string,
  companyName: string,
  searchService: SearchService | null,
  rssFeedService: RssFeedService,
  jobTechService: JobTechService | null = null,
  options: CompanyDiscoveryOptions = {},
): Promise<CompanyDiscoveryResult> {
  const firstRun = options.firstRun === true;
  const sensitivity = options.sensitivity ?? DEFAULT_SENSITIVITY;
  const matchMode = options.matchMode ?? DEFAULT_MATCH_MODE;
  const now = options.now ?? new Date();
  const windowDays = resolveWindowDays();

  // Hämtningen delas med ingest-vågen (steg C) — se `collectCompanyHits`.
  // Det här är den gamla vägen: en bevakning, en sparning.
  const { rssHits, gnewsHits, mergedHits, jobs, perSource } =
    await collectCompanyHits(
      companyName,
      searchService,
      rssFeedService,
      jobTechService,
    );

  const jobResult = await persistCollectedJobs(companyId, companyName, jobs);
  const { kept, highConfidence, rejected } = filterAndRankHits(
    mergedHits,
    companyName,
    sensitivity,
    matchMode,
  );

  const { created, skipped, createdItems } = await persistSearchHitsAsPending(
    companyId,
    kept,
  );

  await persistRejectedHits(rejected, companyName);

  const highConfidenceUrls = new Set(highConfidence.map((hit) => hit.url));
  const withCompany = createdItems.map((item) => ({
    ...item,
    companyName,
  }));

  // Allt ovan är redan sparat. Delningarna nedan styr enbart vad som når
  // mejlet, och i vilken sektion.
  if (firstRun) {
    // Bara de säkra träffarna blir bakgrund. "Kanske relevant" är ett rimligt
    // pris för färska artiklar man ändå skummar, men som halva innehållet i
    // det allra första mejlet om en kund vore det mest brus — och första
    // intrycket är det enda man inte får göra om.
    const confident = withCompany.filter((item) =>
      highConfidenceUrls.has(item.url),
    );
    const possible = withCompany.filter(
      (item) => !highConfidenceUrls.has(item.url),
    );

    const backfillWindowDays = resolveBackfillWindowDays(undefined, windowDays);
    const perCompanyCap = resolveBackgroundPerCompany();

    const news = splitFirstRun(confident, now, backfillWindowDays, perCompanyCap);
    // Annonserna får det löpande fönstret även vid första körningen. En tjänst
    // som utlystes för fem månader sedan är tillsatt, och en tillsatt tjänst
    // är inte ett säljläge — till skillnad från en gammal artikel, som
    // fortfarande är sammanhang.
    const jobs = splitFirstRun(
      jobResult.createdItems,
      now,
      windowDays,
      perCompanyCap,
    );

    return {
      companyId,
      companyName,
      rssFound: rssHits.length,
      gnewsFound: gnewsHits.length,
      found: mergedHits.length,
      relevant: kept.length,
      filteredOut: rejected.length,
      created,
      skipped,
      archived: news.archived.length + possible.length,
      firstRun: true,
      createdItems: [],
      createdPossibleItems: [],
      backgroundItems: news.background,
      backgroundJobAds: jobs.background,
      jobs: {
        ...jobResult,
        archived: jobs.archived.length,
        createdItems: [],
      },
      perSource,
    };
  }

  const { fresh, archived } = splitByRecency(withCompany, now, windowDays);

  // Samma fönster som för artiklar. En annons från i våras är inte en nyhet,
  // men den sparas ändå så att dedupliceringen har något att jämföra mot.
  const freshJobs = splitByRecency(jobResult.createdItems, now, windowDays);

  return {
    companyId,
    companyName,
    rssFound: rssHits.length,
    gnewsFound: gnewsHits.length,
    found: mergedHits.length,
    relevant: kept.length,
    filteredOut: rejected.length,
    created,
    skipped,
    archived: archived.length,
    firstRun: false,
    createdItems: fresh.filter((item) => highConfidenceUrls.has(item.url)),
    createdPossibleItems: fresh.filter(
      (item) => !highConfidenceUrls.has(item.url),
    ),
    backgroundItems: [],
    backgroundJobAds: [],
    jobs: {
      ...jobResult,
      archived: freshJobs.archived.length,
      createdItems: freshJobs.fresh,
    },
    perSource,
  };
}
