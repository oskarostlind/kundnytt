import { containsBoundedPhrase } from "@/lib/search/regexCache";

/**
 * "Rätt bolag, fel sorts sida" — en egen felklass.
 *
 * ## Varför en egen modul, och varför nedgradering
 *
 * `nonArticlePages.ts` är den hårda spärren och läser **adressen**. Den
 * räcker inte här: Google Nyheter levererar krypterade artikel-ID:n, så
 * adressen är `news.google.com` och bär ingenting. Väderprognosen för
 * Morgårdshammar kom just den vägen. Rubriken är då det enda som finns.
 *
 * Och en rubrikregel får inte spärra hårt. En adress kan läsas säkert —
 * `/fonder/` är alltid en fondsida — men ett ord i en rubrik kan stå där av
 * skäl vi inte tänkt på. Därför nedgradering till "Kanske relevant", i linje
 * med principen täckning före precision: raden syns fortfarande i mejlet och i
 * dashboarden, den står bara inte under NYHETER.
 *
 * Nästa sidtyp ska kosta en rad i en lista här, inte en ny funktion — samma
 * princip som `NON_ARTICLE_PAGE_PATTERNS`.
 */

export interface PageTypeSignal {
  /** Kort etikett, till felsökning och statistik. */
  label: string;
  /** Prövas vid ordgräns mot rubrik och ingress, gement. */
  terms?: readonly string[];
  /** Prövas mot URL-decodad, gemen sökväg. */
  path?: RegExp;
  /** Prövas mot rubriken som den står, oskalad. */
  titlePattern?: RegExp;
  /**
   * Två ordlistor som måste träffa samtidigt. För sidtyper där varje enskilt
   * ord är för vanligt för att avgöra något — se `HOUSING_WORDS`.
   */
  pairs?: readonly (readonly string[])[];
}

/**
 * Tv-tablåposter.
 */
const TV_SCHEDULE_TITLE =
  /(^|[^\p{L}])p[åa]\s+\p{Lu}[^,;:]{0,30}\s\d{1,2}[:.]\d{2}\s*$/u;

/**
 * Kurs-, fond- och instrumentsidor som inte gick att känna igen på adressen.
 *
 * `preischart` och `ordinary shares` är sidtitlar, inte rubriker — ingen
 * redaktion skriver dem. `quote` står med för att rapporten bad om det, men
 * bara vid ordgräns: `quotes` i en citatartikel och `quoted` i engelsk
 * brödtext ska inte fälla.
 */
const QUOTE_PAGE_TERMS = [
  "preischart",
  "kurschart",
  "ordinary shares",
  "aktiekurs",
  "fondkurs",
  "quote",
  "koersinformatie",
] as const;

/**
 * Väderprognossidor.
 */
const WEATHER_TERMS = [
  "väderprognos",
  "vaderprognos",
  "wettervorhersage",
  "weather forecast",
  "current weather",
] as const;

/**
 * Bostadsaffärsrobotar.
 */
const HOUSING_WORDS = [
  "hus",
  "talshus",
  "parhus",
  "kedjehus",
  "villa",
  "villan",
  "radhus",
  "lägenhet",
  "lägenheten",
  "bostadsrätt",
  "kvadratmeter",
  "kvadrat",
] as const;

const HOUSING_PRICE_PHRASES = [
  "blev priset",
  "priset:",
  "har ny ägare",
  "har fått ny ägare",
  "fått ny ägare",
  "ny ägare till",
  "såldes för",
  "sålt för",
  "till salu för",
] as const;

/**
 * Rekryteringsannonser i nyhetsflödet: `<roll> to/till <bolag>, <ort>, <ort>`.
 */
const JOB_AD_TITLE =
  /^(?!([Nn]ya?|[Nn]ew)\s)\p{Lu}[\p{L}&/ -]{2,50}\s(to|till)\s[^,]{2,40}(,\s*\p{Lu}[\p{L}-]+){2,}\s*$/u;

export const PAGE_TYPE_SIGNALS: readonly PageTypeSignal[] = [
  { label: "kurssida", terms: QUOTE_PAGE_TERMS },
  { label: "vaderrapport", terms: WEATHER_TERMS },
  { label: "tv-tabla", titlePattern: TV_SCHEDULE_TITLE },
  { label: "platsannons", titlePattern: JOB_AD_TITLE },
  { label: "bostadsaffar", pairs: [HOUSING_WORDS, HOUSING_PRICE_PHRASES] },
];

function decodedPathOf(url: string): string {
  try {
    const path = new URL(url).pathname;

    try {
      return decodeURIComponent(path).toLowerCase();
    } catch {
      return path.toLowerCase();
    }
  } catch {
    return "";
  }
}

/**
 * Ordgräns och inte delsträng. `rabatt` ska inte fälla på `rabatterna` i en
 * trädgårdsartikel om blomsterrabatter, och `quote` inte på `quoted`.
 */
function mentionsTerm(text: string, term: string): boolean {
  return containsBoundedPhrase(text, [term]);
}

/**
 * Etiketten för den sidtyp rubriken eller adressen röjer, eller null när
 * raden kan vara en bolagshändelse.
 *
 * Anroparen nedgraderar till "Kanske relevant". Ingenting spärras här — se
 * modulens inledning för varför.
 */
export function matchNonEventPageType(
  title: string,
  snippet: string,
  url: string,
): string | null {
  const text = `${title} ${snippet}`;
  const path = decodedPathOf(url);

  for (const signal of PAGE_TYPE_SIGNALS) {
    if (signal.titlePattern && signal.titlePattern.test(title)) {
      return signal.label;
    }

    if (signal.path && signal.path.test(path)) {
      return signal.label;
    }

    if (signal.terms?.some((term) => mentionsTerm(text, term))) {
      return signal.label;
    }

    if (
      signal.pairs &&
      signal.pairs.every((group) =>
        group.some((term) =>
          term.includes(" ") || /[^\p{L}]$/u.test(term)
            ? text.toLowerCase().includes(term)
            : mentionsTerm(text, term),
        ),
      )
    ) {
      return signal.label;
    }
  }

  return null;
}
