import { filterJobAdsByEmployer } from "@/lib/jobs/employerMatch";
import type { JobTechService } from "@/lib/jobs/JobTechService";
import type { JobAdHit } from "@/lib/jobs/types";
import { dedupeHits } from "@/lib/search/dedupeHits";
import { RssFeedService } from "@/lib/search/RssFeedService";
import { SearchService, SearchServiceError } from "@/lib/search/SearchService";
import type { SourceLabel } from "@/lib/search/sourceHealth";
import type { SearchHit } from "@/lib/search/types";

/**
 * Själva källhämtningen för ett bolagsnamn — utan att spara någonting.
 *
 * Bruten ut ur `runCompanyDiscovery` när ingest-vågen byggdes (steg C
 * i kö-arkitekturen): den gamla vägen söker per *bevakning* och sparar
 * direkt till `NewsItem`, den nya söker per *Subject* och sparar till
 * `Article` plus dubbelskriver per bevakning. Hämtningen är exakt densamma i
 * båda, och två kopior av källordningen hade betytt att en rättning kan göras
 * på ena stället och glömmas på det andra — det glappet syns först som en
 * tunn morgon.
 *
 * Modulen känner därför varken till Prisma, bevakningar eller mejl. Ett namn
 * in, träffar och käll-utfall ut.
 */

/** Utfall per källa för det här bolaget — underlaget till tystnadslarmet. */
export interface CompanySourceOutcome {
  source: SourceLabel;
  hits: number;
  ok: boolean;
  /** Sant vid HTTP 429 — källan lever, vi frågade för fort. */
  throttled: boolean;
}

export interface CollectedJobHits {
  /** Falskt när JobTech-anropet kastade. Skiljer tomt svar från trasig källa. */
  ok: boolean;
  /** Antal annonser fritextsökningen gav, före arbetsgivarmatchning. */
  found: number;
  /** De annonser som faktiskt har bolaget som arbetsgivare. */
  matched: JobAdHit[];
}

export interface CollectedCompanyHits {
  rssHits: SearchHit[];
  gnewsHits: SearchHit[];
  /** RSS + GNews, deduplicerade. RSS först — se kommentaren vid hämtningen. */
  mergedHits: SearchHit[];
  jobs: CollectedJobHits;
  perSource: CompanySourceOutcome[];
}

/**
 * En källa som fallerar får inte sänka hela körningen — de andra källorna är
 * fortfarande värda att spara.
 *
 * `ok` skiljer "källan svarade tomt" från "källan gick sönder". Utan den
 * skillnaden går det inte att avgöra om noll träffar betyder inga nyheter
 * eller en nedlagd bevakning.
 */
async function collectSafely(
  label: string,
  companyName: string,
  run: () => Promise<SearchHit[]>,
): Promise<{ hits: SearchHit[]; ok: boolean; throttled: boolean }> {
  try {
    return { hits: await run(), ok: true, throttled: false };
  } catch (error) {
    console.error(`${label} failed for "${companyName}":`, error);

    return { hits: [], ok: false, throttled: isRateLimited(error) };
  }
}

/**
 * En avstängd källa rapporteras som lyckad med noll träffar, och utelämnas ur
 * `perSource` nedan. Att rapportera den som misslyckad vore fel — ingen ska
 * väckas av att en källa gör precis som den blivit tillsagd.
 */
const DISABLED_SOURCE_OUTCOME = {
  hits: [] as SearchHit[],
  ok: true,
  throttled: false,
} as const;

/**
 * HTTP 429 betyder att källan lever och att vi frågar för fort — inte att den
 * är nere. Skillnaden avgör om larmet ska väcka någon eller bara noteras.
 */
function isRateLimited(error: unknown): boolean {
  return error instanceof SearchServiceError && error.httpStatus === 429;
}

/**
 * JobTech hämtas och arbetsgivarmatchas här, men sparas av anroparen: den
 * gamla vägen sparar per bevakning, den nya per Subject och sedan per
 * bevakning igen. Fallerar JobTech ska nyhetsdelen ändå gå igenom — samma
 * princip som `collectSafely`, men med ett strukturerat tomt resultat.
 */
async function collectJobsSafely(
  companyName: string,
  jobTechService: JobTechService | null,
): Promise<CollectedJobHits> {
  if (!jobTechService) {
    return { ok: true, found: 0, matched: [] };
  }

  try {
    const hits = await jobTechService.searchForCompany(companyName);
    const { matched } = filterJobAdsByEmployer(hits, companyName);

    return { ok: true, found: hits.length, matched };
  } catch (error) {
    console.error(`JobTech discovery failed for "${companyName}":`, error);
    return { ok: false, found: 0, matched: [] };
  }
}

export async function collectCompanyHits(
  companyName: string,
  searchService: SearchService | null,
  rssFeedService: RssFeedService,
  jobTechService: JobTechService | null = null,
): Promise<CollectedCompanyHits> {
  const [rssOutcomes, gnews, jobs] = await Promise.all([
    // Uppdelat per leverantör, inte sammanslaget: sammanslagningen är precis
    // det som döljer att en av dem tystnat.
    rssFeedService.searchByProvider(companyName).catch((error) => {
      console.error(`RSS discovery failed for "${companyName}":`, error);
      return [];
    }),
    // `null` betyder avstängd, inte trasig. Se `isGNewsEnabled` i
    // runDiscoveryShard för varför den är avstängd som standard.
    searchService
      ? collectSafely("GNews discovery", companyName, () =>
          searchService.searchForCompany(companyName),
        )
      : Promise.resolve(DISABLED_SOURCE_OUTCOME),
    collectJobsSafely(companyName, jobTechService),
  ]);

  const rssHits = rssOutcomes.flatMap((outcome) => outcome.hits);
  const gnewsHits = gnews.hits;

  const perSource: CompanySourceOutcome[] = [
    ...rssOutcomes.map((outcome) => ({
      source: (outcome.provider === "googleNews"
        ? "google-rss"
        : "bing-rss") as SourceLabel,
      hits: outcome.hits.length,
      ok: outcome.ok,
      throttled: false,
    })),
    // Utelämnas helt när källan är avstängd. En källa som inte tillfrågats
    // ska inte synas i hälsorapporten — varken som frisk eller som tyst.
    ...(searchService
      ? [
          {
            source: "gnews" as SourceLabel,
            hits: gnewsHits.length,
            ok: gnews.ok,
            throttled: gnews.throttled,
          },
        ]
      : []),
    ...(jobTechService
      ? [
          {
            source: "jobtech" as SourceLabel,
            hits: jobs.found,
            ok: jobs.ok,
            throttled: false,
          },
        ]
      : []),
  ];

  // RSS före GNews: den först inkomna vinner vid dubblett, och RSS-flödena
  // länkar till publicisten medan GNews oftare ger en omväg.
  const mergedHits = dedupeHits([...rssHits, ...gnewsHits]);

  return { rssHits, gnewsHits, mergedHits, jobs, perSource };
}
