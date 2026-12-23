import {
  orgNumberQueryVariants,
  type NormalizedOrgNumber,
} from "@/lib/procurement/orgNumber";
import {
  dedupeNotices,
  TED_FIELDS,
  type RawTedNotice,
} from "@/lib/procurement/tedNotice";
import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * TED — EU:s databas över offentliga upphandlingar.
 *
 * ## Varför den bara söker på organisationsnummer
 *
 * Saknar vi organisationsnummer söker vi alltså inte alls. Det ger sämre
 * täckning och inga felaktiga besked, vilket är rätt håll att falla åt.
 */
export class TedService {
  private static readonly ENDPOINT =
    "https://api.ted.europa.eu/v3/notices/search";

  /**
   * Taket är inte en optimering utan en gräns för vad ett morgonmejl tål. Ett
   * byggbolag på ett stort ramavtal kan ha hundratals notiser; de äldsta är
   * ingen nyhet för någon.
   */
  private static readonly MAX_NOTICES_PER_QUERY = 25;

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  /**
   * Tilldelningsnotiser där bolaget står som anbudsgivare eller i
   * `winner-identifier`, publicerade efter `since`. Att bolaget står där
   * betyder *inte* att det vann — anroparen avgör utfallet med
   * `classifyTedOutcome`.
   *
   * Kastar aldrig. Ett fel från TED får inte fälla morgonkörningen — resten av
   * bolagets nyheter är fortfarande värda att leverera. Anroparen ser det på
   * `ok`.
   */
  async searchNotices(
    orgNumber: NormalizedOrgNumber,
    since: Date,
  ): Promise<{ ok: boolean; notices: RawTedNotice[]; error?: string }> {
    const collected: RawTedNotice[] = [];
    let ok = true;
    let error: string | undefined;

    // En fråga per skrivsätt. Se `orgNumberQueryVariants` för mätningen som
    // visar att det inte räcker med ett.
    for (const variant of orgNumberQueryVariants(orgNumber)) {
      try {
        collected.push(...(await this.query(variant, since)));
      } catch (caught) {
        ok = false;
        error ??= formatErrorMessage(caught);
      }
    }

    return { ok, notices: dedupeNotices(collected), error };
  }

  private async query(
    identifier: string,
    since: Date,
  ): Promise<RawTedNotice[]> {
    const response = await this.fetchImpl(TedService.ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: `(winner-identifier="${identifier}" OR organisation-identifier-tenderer="${identifier}") AND publication-date>=${toTedDate(since)}`,
        fields: [...TED_FIELDS],
        limit: TedService.MAX_NOTICES_PER_QUERY,
        page: 1,
      }),
    });

    if (!response.ok) {
      throw new Error(`TED svarade ${response.status}`);
    }

    const body: unknown = await response.json();
    const notices = (body as { notices?: unknown })?.notices;

    return Array.isArray(notices) ? (notices as RawTedNotice[]) : [];
  }
}

/**
 * Notiserna med de här publiceringsnumren, för omklassningen av äldre rader
 * (`/api/admin/procurement-outcome`). Upp till 50 per anrop — TED:s `IN`
 * tar en lista, och ett anrop per rad vore onödigt hårt mot en gratiskälla.
 */
export async function fetchNoticesByPublicationNumber(
  publicationNumbers: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<RawTedNotice[]> {
  if (publicationNumbers.length === 0) {
    return [];
  }

  const response = await fetchImpl("https://api.ted.europa.eu/v3/notices/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: `publication-number IN (${publicationNumbers.join(" ")})`,
      fields: [...TED_FIELDS],
      limit: publicationNumbers.length,
      page: 1,
    }),
  });

  if (!response.ok) {
    throw new Error(`TED svarade ${response.status}`);
  }

  const body: unknown = await response.json();
  const notices = (body as { notices?: unknown })?.notices;

  return Array.isArray(notices) ? (notices as RawTedNotice[]) : [];
}

/**
 * TED:s datumfilter vill ha `YYYYMMDD`, utan bindestreck.
 */
function toTedDate(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}
