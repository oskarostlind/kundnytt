import type { NormalizedOrgNumber } from "@/lib/procurement/orgNumber";
import { classifyTedOutcome } from "@/lib/procurement/tedOutcome";
import type { SearchHit } from "@/lib/search/types";

/**
 * Översättningen från en TED-notis till något som får mejlas.
 *
 * Modulen är ren och skild från HTTP-lagret, därför att det enda som kan gå
 * riktigt fel här är ett **påstående**: att kundens bolag tilldelats ett
 * kontrakt. Det ska gå att pröva utan nätverk.
 *
 * ## Varför titeln inte styckas i delar
 *
 * TED:s rubrik ser ut som `Sverige – Programvara för administration –
 * Deltagarhanterings- och abstractsystem`: land, CPV-kategori, upphandlingens
 * namn. Frestelsen är att splitta på tankstreck och plocka sista delen, men
 * upphandlingsnamn innehåller tankstreck. Vi tar bort landsledet, som alltid
 * står först och alltid är brus för en svensk läsare, och lämnar resten orörd.
 */

/** Fälten vi begär av TED. Namnen är eForms-fältnamn och får inte hittas på. */
export const TED_FIELDS = [
  "publication-number",
  "publication-date",
  "notice-title",
  "notice-type",
  "winner-identifier",
  "organisation-name-buyer",
  // Det som avgör utfallet — se `tedOutcome.ts`.
  "winner-name",
  "winner-selection-status",
  "organisation-identifier-tenderer",
  "organisation-name-tenderer",
] as const;

export interface RawTedNotice {
  "publication-number"?: string;
  "publication-date"?: string;
  "notice-title"?: Record<string, string> | string;
  "notice-type"?: string;
  "winner-identifier"?: string[];
  "organisation-name-buyer"?: Record<string, string[]> | string[];
  "winner-name"?: Record<string, string[]> | string[];
  "winner-selection-status"?: string[];
  "organisation-identifier-tenderer"?: string[];
  "organisation-name-tenderer"?: Record<string, string[]> | string[];
}

// Rubriken kan komma på svenska eller engelska (se `pickTitle`), så landsledet
// kan stavas på båda. Fler språk behövs inte: vi väljer aldrig ett tredje.
const COUNTRY_PREFIX = /^(?:Sverige|Sweden)\s+[–—-]\s+/;

/**
 * Datumet, eller `null` när TED skickar något vi inte känner igen.
 */
export function parseTedDate(raw: string | undefined): Date | null {
  if (!raw) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);

  if (!match) {
    return null;
  }

  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);

  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Rubriken på svenska när den finns, engelska som reserv.
 *
 * TED levererar rubriken på tjugofyra språk i samma svar. Att välja fel ger ett
 * morgonmejl på ungerska, vilket är precis den sortens fel som aldrig fångas i
 * ett test som råkar ha svenska i sitt underlag.
 */
export function pickTitle(title: RawTedNotice["notice-title"]): string | null {
  if (typeof title === "string") {
    return stripCountryPrefix(title);
  }

  if (!title) {
    return null;
  }

  const chosen = title.swe ?? title.eng;

  return chosen ? stripCountryPrefix(chosen) : null;
}

function stripCountryPrefix(title: string): string {
  return title.replace(COUNTRY_PREFIX, "").trim();
}

function pickBuyer(buyer: RawTedNotice["organisation-name-buyer"]): string | null {
  const names = Array.isArray(buyer) ? buyer : (buyer?.swe ?? buyer?.eng);

  return names?.find((name) => name.trim().length > 0)?.trim() ?? null;
}

/**
 * Notisens läsbara adress.
 *
 * Byggd och inte hämtad ur svarets `links`, därför att URL:en är
 * dedupliceringsnyckeln (`@@unique([companyId, url])`). Skulle TED ändra hur
 * länkarna serveras skulle varje notis se ny ut och mejlas igen. En URL vi
 * själva bygger av publiceringsnumret kan inte glida.
 */
export function buildNoticeUrl(publicationNumber: string): string {
  return `https://ted.europa.eu/sv/notice/-/detail/${publicationNumber}`;
}

/**
 * Notisen som en nyhet för bolaget, eller `null` när den inte får bli det.
 *
 * Avvisar tyst i tre fall, alla avsiktliga: bolaget vann inte enligt
 * `classifyTedOutcome` (förlorade, eller går inte att avgöra), notisen
 * saknar publiceringsnummer (då finns ingen stabil URL), eller rubriken
 * saknas på både svenska och engelska.
 */
export function toProcurementHit(
  notice: RawTedNotice,
  orgNumber: NormalizedOrgNumber,
): SearchHit | null {
  if (classifyTedOutcome(notice, orgNumber) !== "WON") {
    return null;
  }

  const publicationNumber = notice["publication-number"]?.trim();
  const title = pickTitle(notice["notice-title"]);

  if (!publicationNumber || !title) {
    return null;
  }

  const buyer = pickBuyer(notice["organisation-name-buyer"]);

  return {
    title: `Tilldelad offentlig upphandling: ${title}`,
    url: buildNoticeUrl(publicationNumber),
    snippet: buyer
      ? `Upphandlande myndighet: ${buyer}. Publicerad i TED, notis ${publicationNumber}.`
      : `Publicerad i TED, notis ${publicationNumber}.`,
    publishedAt: parseTedDate(notice["publication-date"]),
    sourceName: "TED – EU:s upphandlingsdatabas",
    sourceDomain: "ted.europa.eu",
  };
}

/**
 * Avduplicerar notiser som kommer tillbaka från flera frågor.
 *
 * Vi frågar TED en gång per skrivsätt av organisationsnumret, och samma notis
 * kan ligga i båda svaren. Nyckeln är publiceringsnumret och inte objektet,
 * eftersom de två svaren är skilda JSON-dokument.
 */
export function dedupeNotices(notices: readonly RawTedNotice[]): RawTedNotice[] {
  const seen = new Set<string>();
  const result: RawTedNotice[] = [];

  for (const notice of notices) {
    const key = notice["publication-number"]?.trim();

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(notice);
  }

  return result;
}
