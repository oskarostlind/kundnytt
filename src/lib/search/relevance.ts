import {
  classifyArticleTopic,
  looksLikeForeignMarketReport,
  type ArticleTopic,
} from "@/lib/search/articleTopic";
import {
  significantNameTokens,
  splitCompanyName,
  stripLegalSuffix,
} from "@/lib/search/companyQuery";
import {
  matchGeneratedTitle,
  titleIsOnlyCompanyName,
} from "@/lib/search/generatedTitles";
import { classifyMaterialEvent } from "@/lib/search/materialEvent";
import { matchNonArticlePage } from "@/lib/search/nonArticlePages";
import { isFinancialNotice } from "@/lib/search/financialNotice";
import {
  isSwedishCommonWord,
  ordinaryWordUsage,
} from "@/lib/search/ordinaryWordName";
import { matchNonEventPageType } from "@/lib/search/pageTypeSignals";
import {
  cachedRegExp,
  containsBoundedPhrase,
  endsWithIgnoringCase,
  equalsIgnoringCase,
  mayContain,
  wordRuns,
} from "@/lib/search/regexCache";
import { DEFAULT_MATCH_MODE, type MatchMode } from "@/lib/search/matchMode";
import {
  DEFAULT_SENSITIVITY,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";
import type { SearchHit } from "@/lib/search/types";

/**
 * Bolagsregister, katalogtjänster och sociala nätverk. De rankar högt på
 * bolagsnamn men innehåller aldrig nyheter — bara samma statiska bolagsdata
 * om och om igen.
 */
const SWEDISH_REGISTRY_DOMAINS = [
  "allabolag.se",
  "bizzdo.se",
  "bolagsfakta.se",
  "bolagsverket.se",
  "companycheck.se",
  "facebook.com",
  "hitta.se",
  "indeed.com",
  "instagram.com",
  "largestcompanies.com",
  "linkedin.com",
  "merinfo.se",
  "nordicnet.se",
  "proff.se",
  "ratsit.se",
  "solidinfo.se",
  "xing.com",
  "x.com",
  "youtube.com",
] as const;

/**
 * Indiska aktie- och bolagsdatasajter.
 */
const FOREIGN_MARKET_DATA_DOMAINS = [
  "business-standard.com",
  "equitybulls.com",
  "indiatimes.com",
  "livemint.com",
  "moneycontrol.com",
  "rediff.com",
  "scanx.trade",
  "screener.in",
  "tickertape.in",
  "trendlyne.com",
] as const;

/**
 * Kodhotell.
 *
 * Blockeras på domän och inte via `articleTopic`, av samma skäl som
 * bolagsregistren ovan: ett kodhotell publicerar aldrig bolagsnyheter, så det
 * finns ingen träff här som är värd att bedöma. Regeln kan därför inte kosta
 * oss en nyhet.
 */
const CODE_HOSTING_DOMAINS = [
  "bitbucket.org",
  "github.com",
  "gitlab.com",
  "sourceforge.net",
] as const;

/**
 * Utländsk aktiepress och utländska lokalutgåvor.
 *
 * Samma sorts spärr som de indiska bolagsdatasajterna ovan, en nivå bredare:
 * här handlar det om publicister som skriver *artiklar*, men bara om noterade
 * bolag på en annan marknad än den svenska.
 *
 * Regeln kan inte kosta oss en svensk nyhet. En händelse hos ett svenskt bolag
 * rapporteras av svensk press först; når den seekingalpha.com eller zonebourse
 * är det som en översättning, inte som ett förstahandsbesked.
 *
 * **`investing.com` står inte här, bara dess utländska lokalutgåvor.**
 * `se.investing.com` publicerar svenska bolagsnyheter och ska passera —
 * kurssidorna där sållas på sökväg i `QUOTE_PAGE_PATTERNS`, inte på domän.
 * Samma sak för `zonebourse.com`, som är den franska utgåvan av
 * marketscreener.com: den engelska utgåvan sållas på sökväg och får stå kvar.
 */
const FOREIGN_EQUITY_MEDIA_DOMAINS = [
  "cnyes.com",
  "kalkinemedia.com",
  "seekingalpha.com",
  "themarketisopen.com",
  "zonebourse.com",
  "ar.investing.com",
  "br.investing.com",
  "cn.investing.com",
  "de.investing.com",
  "es.investing.com",
  "fr.investing.com",
  "id.investing.com",
  "in.investing.com",
  "it.investing.com",
  "jp.investing.com",
  "kr.investing.com",
  "nl.investing.com",
  "pl.investing.com",
  "pt.investing.com",
  "ru.investing.com",
  "tr.investing.com",
  "ar.marketscreener.com",
  "cn.marketscreener.com",
  "de.marketscreener.com",
  "es.marketscreener.com",
  "in.marketscreener.com",
  "it.marketscreener.com",
  "jp.marketscreener.com",
  "nl.marketscreener.com",
  "pl.marketscreener.com",
  "pt.marketscreener.com",
  "tr.marketscreener.com",
] as const;

const BLOCKED_DOMAINS = [
  ...SWEDISH_REGISTRY_DOMAINS,
  ...FOREIGN_MARKET_DATA_DOMAINS,
  ...CODE_HOSTING_DOMAINS,
  ...FOREIGN_EQUITY_MEDIA_DOMAINS,
] as const;

/**
 * Kurssidor — instrumentsidor för en aktie, inte artiklar om bolaget.
 *
 * De kan inte blockeras på domän, eftersom sajterna nedan också publicerar
 * riktiga nyheter som vi vill ha. Skillnaden ligger i sökvägen: en artikel har
 * en rubrik i URL:en, en kurssida har instrumentets namn under `/equities/`,
 * `/quote/` eller motsvarande.
 *
 * Detta står inte i konflikt med avvägningen att
 * hellre släppa igenom skräp än att missa en nyhet. En kurssida är inte en
 * tveksam nyhet — den är inte en nyhet alls.
 */
const QUOTE_PAGE_PATTERNS: readonly { domain: string; path: RegExp }[] = [
  { domain: "investing.com", path: /^\/(equities|indices|commodities)\// },
  { domain: "marketscreener.com", path: /^\/quote\// },
  { domain: "yahoo.com", path: /^\/quote\// },
  { domain: "avanza.se", path: /^\/aktier\// },
  { domain: "nordnet.se", path: /^\/(aktiekurser|marknaden)\// },
  { domain: "di.se", path: /^\/(bors|amnen)\// },
  { domain: "realtid.se", path: /^\/(tag|taggar|amne|amnen)\// },
  { domain: "borsdata.se", path: /^\/(aktier|instrument)\// },
  { domain: "tradingview.com", path: /^\/symbols\// },
  { domain: "wsj.com", path: /^\/market-data\// },
  { domain: "marketwatch.com", path: /^\/investing\// },
  { domain: "bloomberg.com", path: /^\/quote\// },
  { domain: "ft.com", path: /^\/data\// },
  { domain: "reuters.com", path: /^\/markets\/companies\// },
];

/**
 * Händelser som är affärsmässigt intressanta för en account manager.
 *
 * `miljard` är med, `miljon` medvetet inte. Miljardbelopp markerar nästan
 * alltid en händelse värd ett mejl; miljonbelopp står i varannan
 * kommunalnotis.
 *
 * ---
 *
 * Den här listan matchas **var som helst i ordet**, eftersom svenska
 * sammansättningar sätter det betydelsebärande ledet sist: "nyförvärvet",
 * "storinvestering", "miljardaffären". En regel som bara läser ordets början
 * missar dem alla.
 *
 * Kravet för att stå här är att stammen inte förekommer inuti vanliga ord som
 * betyder något annat. Det är därför `köp` står i listan nedan i stället — det
 * är en del av Jönköping, Norrköping, Linköping och varje annan `-köping`.
 */
const SIGNAL_STEMS_ANYWHERE = [
  "avtal",
  "beställ",
  "börsnoter",
  "etabler",
  "expander",
  "expansion",
  "finansieringsrunda",
  "fusion",
  "försälj",
  "förvärv",
  "huvudkontor",
  "invester",
  "kapital",
  "kapitalrunda",
  "konkurs",
  "kontrakt",
  "leverans",
  "miljard",
  "neddragning",
  "nedskär",
  "nyanställ",
  "nyemission",
  "obestånd",
  "permitter",
  "rekonstruktion",
  "rekryter",
  "uppköp",
  "uppsäg",
  "varsel",
  "varsl",
  "värdering",
  "ägarskifte",
  "anläggning",
] as const;

/**
 * Korta eller tvetydiga uttryck. Matchas bara i början av ett ord.
 *
 * Var och en här har en känd kollision: `köp` i Jönköping, `vd` i avdelning,
 * `sats` i insats, `order` i border. Utan ordgränsen räknades ett åtal för
 * sexövergrepp som en affärshändelse, enbart för att brottet begåtts i en
 * kommun vars namn slutar på -köping.
 */
const SIGNAL_STEMS_AT_WORD_START = [
  "budet",
  "bud på",
  "flytt",
  "köp",
  "lånar",
  "order",
  "sats",
  "sälj",
  "styrelse",
  "tar in",
  "tar över",
  "utökar",
  "vd",
  "värderas",
  "växer",
  "öppnar",
  "övertar",
] as const;

export type HitConfidence = "high" | "low";

export interface ScoredHit extends SearchHit {
  score: number;
  matchedKeywords: string[];
  confidence: HitConfidence;
  /** Vad artikeln handlar om. Rapporteras för att ett filterbeslut ska gå att förklara. */
  topic: ArticleTopic;
}

export interface RelevanceDecision {
  /** Alla träffar som passerat hårda spärrar, rankade. */
  kept: ScoredHit[];
  /** Delmängd av kept med confidence "high" — det som mejlas. */
  highConfidence: ScoredHit[];
  /** Delmängd av kept med confidence "low" — enbart dashboarden. */
  lowConfidence: ScoredHit[];
  rejected: Array<{ url: string; title: string; reason: string }>;
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isBlockedDomain(url: string): boolean {
  const host = hostnameOf(url);

  if (!host) {
    return true;
  }

  return BLOCKED_DOMAINS.some(
    (blocked) => host === blocked || host.endsWith(`.${blocked}`),
  );
}

/**
 * Marknadsplatser för begagnade fordon. De publicerar aldrig annat än
 * objektsannonser, så domänen räcker som dom — samma resonemang som
 * `SWEDISH_REGISTRY_DOMAINS`.
 */
const CLASSIFIED_DOMAINS = [
  "bilpriser.se",
  "bilweb.se",
  "blocket.se",
  "bytbil.com",
  "car.info",
  "kvdbil.se",
  "wayke.se",
] as const;

/**
 * Fordonstermer som i praktiken bara står i en objektsannons.
 *
 * Motorkoder, drivlinor och utrustningsled — aldrig det som en journalist
 * skriver i en rubrik om bolaget. Listan innehåller med flit inga
 * bilmärkesnamn: "Volvo" och "Kia" står i rubriken på både annonsen och
 * affärsnyheten, och det är den senare tjänsten finns för.
 */
const VEHICLE_SPEC_TERMS = [
  "4wd",
  "automat",
  "awd",
  "bluemotion",
  "cdi",
  "dci",
  "drag",
  "halvkombi",
  "hdi",
  "kombi",
  "kwh",
  "quattro",
  "sportscombi",
  "tdi",
  "tfsi",
  "tsi",
  "v-hjul",
  "vinterhjul",
] as const;

/**
 * Pris- eller finansieringsmarkör: ett decimaltal med procent ("3,95 %"), en
 * månadskostnad, eller ett kontantpris i kronor.
 */
const PRICE_MARKER = /\d+[,.]\d+\s*%|\d[\d\s]{3,}\s*kr\b|\bkr\s*\/\s*m(å|a)n/i;

/**
 * Objektsannons för ett fordon, inte en artikel om bolaget.
 *
 * Kravet på **två** fordonstermer plus en prismarkör är avsiktligt trubbigt åt
 * det försiktiga hållet. "Volvo höjer utdelningen med 3,5 %" har prismarkören
 * men ingen fordonsterm; "Nya Golf får kombiversion" har termerna men inget
 * pris. Båda passerar, vilket är rätt utfall — den här spärren ska bara fånga
 * det som uppenbart är en annons.
 */
export function looksLikeClassifiedAd(hit: {
  title: string;
  snippet: string;
  url: string;
  sourceDomain?: string;
}): boolean {
  const host = hostnameOf(hit.url);
  const source = hit.sourceDomain?.toLowerCase().replace(/^www\./, "") ?? null;

  // Både adressen och publicistfältet: med Googles krypterade artikel-ID:n är
  // adressen news.google.com, och då är `sourceDomain` det enda som avslöjar
  // att träffen kommer från en annonsmarknadsplats.
  for (const candidate of [host, source]) {
    if (
      candidate &&
      CLASSIFIED_DOMAINS.some(
        (domain) => candidate === domain || candidate.endsWith(`.${domain}`),
      )
    ) {
      return true;
    }
  }

  const haystack = `${hit.title} ${hit.snippet}`.toLowerCase();

  if (!PRICE_MARKER.test(haystack)) {
    return false;
  }

  const matched = VEHICLE_SPEC_TERMS.filter((term) => haystack.includes(term));

  return matched.length >= 2;
}

/**
 * Platsannonser i en tidnings jobbmarknad.
 *
 * Samma sorts sida som kurssidorna, och spärras av samma skäl på samma sätt:
 * tidningen publicerar riktiga nyheter, så domänen kan inte blockeras — men
 * allt under `/jobb/` är annonsplats, inte redaktionell text.
 *
 * `/platsbanken/` står medvetet inte här. Det är jobbavdelningens egen källa
 * och passerar en annan kodväg — men mönstret ska inte kunna växa in i den av
 * misstag.
 */
const JOB_LISTING_PATH_PATTERN =
  /^\/(jobb|jobben|lediga-jobb|ledigajobb|lediga-tjanster|platsannonser|jobs|vacancies)(\/|$)/;

/**
 * Sant när adressen pekar på en platsannons och inte på en artikel.
 *
 * Läser sökvägen och inte domänen, se `JOB_LISTING_PATH_PATTERN`.
 */
export function isJobListingPage(url: string): boolean {
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return false;
  }

  return JOB_LISTING_PATH_PATTERN.test(path);
}

/**
 * Kurssida på en sajt som i övrigt publicerar nyheter. Se
 * `QUOTE_PAGE_PATTERNS` för varför sökvägen och inte domänen avgör.
 */
export function isQuotePage(url: string): boolean {
  const host = hostnameOf(url);

  if (!host) {
    return false;
  }

  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return false;
  }

  return QUOTE_PAGE_PATTERNS.some(
    (pattern) =>
      (host === pattern.domain || host.endsWith(`.${pattern.domain}`)) &&
      pattern.path.test(path),
  );
}

/**
 * Ett filnamn, inte en rubrik: gemener, inga mellanslag, minst tre led skilda
 * av bindestreck eller understreck, valfri filändelse.
 *
 * Hård spärr och inte nedgradering, av samma skäl som kurssidorna: det här är
 * inte en tveksam nyhet om bolaget, det är inte en nyhet alls. Att kravet är
 * **tre** led och inga mellanslag håller regeln borta från riktiga rubriker —
 * "e-handel" har två led, "Konkurs" inget, och allt med ett mellanslag i sig
 * passerar oavsett hur många bindestreck det har.
 */
const ASSET_FILENAME_PATTERN =
  /^[a-z0-9]+(?:[-_×][a-z0-9]+){2,}(?:\.(?:jpe?g|png|gif|webp|svg|pdf|mp4|avif))?$/;

export function looksLikeAssetFilename(title: string): boolean {
  return ASSET_FILENAME_PATTERN.test(title.trim());
}

function foldDiacritics(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "");
}

/**
 * Sant när värdnamnet är bolagets egen sajt.
 */
export function isCompanyOwnHost(
  host: string | null | undefined,
  companyName: string,
): boolean {
  if (!host) {
    return false;
  }

  const label = foldDiacritics(
    host.toLowerCase().replace(/^www\./, "").split(".")[0],
  );
  const tokens = significantNameTokens(companyName).map(foldDiacritics);

  if (tokens.some((token) => token.length >= 4 && label === token)) {
    return true;
  }

  for (let count = 2; count <= tokens.length; count += 1) {
    if (label === tokens.slice(0, count).join("")) {
      return true;
    }
  }

  return false;
}

/**
 * Bolagets egen sajt är inte en oberoende nyhetskälla. Vi jämför mot
 * varumärkesledet: "bergas" filtrerar bort bergas.se men inte
 * verkstadstidningen.se.
 */
export function isCompanyOwnDomain(url: string, companyName: string): boolean {
  return isCompanyOwnHost(hostnameOf(url), companyName);
}

/**
 * `\b` duger inte för ordgränsen: det bygger på `\w`, som inte känner å, ä och
 * ö, så `\bägarskifte` matchar aldrig. Lookbehind på "inte bokstav eller
 * siffra" gör rätt sak på svenska.
 */
const WORD_START_PATTERNS: ReadonlyArray<{ keyword: string; pattern: RegExp }> =
  SIGNAL_STEMS_AT_WORD_START.map((keyword) => ({
    keyword,
    pattern: new RegExp(
      `(?<![\\p{L}\\p{N}])${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
      "iu",
    ),
  }));

function countKeywords(text: string): string[] {
  return [
    ...SIGNAL_STEMS_ANYWHERE.filter((stem) => text.includes(stem)),
    ...WORD_START_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(
      ({ keyword }) => keyword,
    ),
  ];
}

/**
 * Träffen som varken nämner bolaget eller beskriver en affärshändelse.
 */
export function isUnverifiedMatch(
  item: { title: string; snippet: string | null },
  companyName: string,
): boolean {
  const tokens = significantNameTokens(companyName);

  if (tokens.length === 0) {
    // Inget användbart namn att matcha på — då kan vi inte heller påstå att
    // matchningen är obekräftad. Låt övriga filter avgöra.
    return false;
  }

  const haystack = `${item.title} ${item.snippet ?? ""}`.toLowerCase();

  if (haystack.includes(tokens[0])) {
    return false;
  }

  return countKeywords(haystack).length === 0;
}

/**
 * Publicistens namn, i de former det kan dyka upp i en text.
 *
 * Både `<source>`-taggens namn och domänens varumärkesled, eftersom flödena
 * uppger det ena eller det andra beroende på leverantör.
 */
function publisherAliases(hit: SearchHit): string[] {
  const aliases: string[] = [];

  if (hit.sourceName) {
    aliases.push(hit.sourceName.toLowerCase());
  }

  if (hit.sourceDomain) {
    const label = hit.sourceDomain.toLowerCase().split(".")[0];

    if (label.length >= 4) {
      aliases.push(label);
    }
  }

  return aliases;
}

/**
 * Tar bort publicistens namn ur en text innan bolagsnamnet matchas.
 *
 * `stripSourceSuffix` i RssFeedService städar rubriken, men bara när formen är
 * " - Publicist". Beskrivningen har ingen avskiljare alls.
 */
export function stripPublisherMentions(
  text: string,
  aliases: readonly string[],
): string {
  let result = text;

  for (const alias of aliases) {
    if (!alias) {
      continue;
    }

    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(
      cachedRegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, "giu"),
      " ",
    );
  }

  return result;
}

/**
 * Sant när bolagets varumärkesled bara återfinns i publicistens namn.
 *
 * En artikel vars enda koppling till bolaget är att bolaget gav ut den är
 * ingen nyhet om bolaget. På `OPEN` sänks den i stället för att slängas — den
 * nivån har användaren valt för att se allt.
 */
export function matchesOnlyPublisher(
  hit: SearchHit,
  companyName: string,
): boolean {
  const tokens = significantNameTokens(companyName);
  const brand = tokens[0];

  if (!brand || brand.length < 4) {
    return false;
  }

  const aliases = publisherAliases(hit);

  if (!aliases.some((alias) => alias.includes(brand))) {
    return false;
  }

  return !hit.title.toLowerCase().includes(brand);
}

/**
 * Adelspartiklar och namnprefix. Ett ord ur listan omedelbart före
 * varumärkesledet betyder att ledet står som **efternamn**, inte som bolag.
 */
const SURNAME_PARTICLES = [
  "af",
  "da",
  "das",
  "de",
  "del",
  "della",
  "der",
  "di",
  "dos",
  "du",
  "la",
  "le",
  "van",
  "von",
] as const;

/**
 * Förnamn som lika gärna kan stå omedelbart före ett varumärkesled och då gör
 * ledet till ett **efternamn**.
 *
 * Listan innehåller med flit **inga svenska förnamn**. En svensk affärsartikel
 * skriver ofta ut en persons hela namn i samma mening som bolaget, och ett
 * svenskt förnamn i listan skulle därför kunna sänka en riktig nyhet. De namn
 * som står här hör hemma i språkområden där bolaget i praktiken aldrig omtalas,
 * vilket är hela poängen med regeln.
 */
const GIVEN_NAME_MARKERS = [
  "alejandro",
  "ana",
  "antonio",
  "carlos",
  "diego",
  "fernando",
  "francisco",
  "giovanni",
  "giuseppe",
  "javier",
  "jorge",
  "jose",
  "juan",
  "luca",
  "lucia",
  "luis",
  "manuel",
  "marco",
  "maria",
  "matteo",
  "miguel",
  "pablo",
  "pedro",
  "rafael",
  "ricardo",
  "sergio",
  "sofia",
] as const;

const PERSON_NAME_MARKERS: readonly string[] = [
  ...SURNAME_PARTICLES,
  ...GIVEN_NAME_MARKERS,
];

/**
 * Sant när varumärkesledets **samtliga** förekomster i texten står som
 * efternamn efter en personmarkör — en adelspartikel eller ett förnamn, se
 * `PERSON_NAME_MARKERS`.
 *
 * Nedgradering och inte bortsortering, i linje med avvägningen
 * täckning före precision: en namne är en tveksam träff, inte en säkert
 * felaktig.
 */
export function mentionsOnlyAsSurname(text: string, brand: string): boolean {
  if (brand.length < 3) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "giu",
  );

  let sawMention = false;

  for (const match of text.matchAll(pattern)) {
    sawMention = true;

    const before = text.slice(0, (match.index ?? 0) + match[1].length);
    const precedingWord = /([\p{L}]+)[^\p{L}\p{N}]*$/u.exec(before)?.[1];

    if (
      !precedingWord ||
      !PERSON_NAME_MARKERS.includes(
        foldDiacritics(precedingWord.toLowerCase()),
      )
    ) {
      return false;
    }
  }

  return sawMention;
}

const SWEDISH_SURNAME_GENITIVE =
  /(berg|ström|sson|lund|gren|qvist|kvist|holm|dahl|stedt)s$/u;

/**
 * Texten ska vara **oskalad**: versaliseringen är beviset.
 */
export function mentionsOnlyAsSwedishSurname(text: string, brand: string): boolean {
  if (!SWEDISH_SURNAME_GENITIVE.test(brand.toLowerCase())) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "giu",
  );

  let sawMention = false;

  for (const match of text.matchAll(pattern)) {
    sawMention = true;

    const start = match.index ?? 0;
    const before = text.slice(0, start);
    const givenName = /(\p{Lu}\p{Ll}+)[ \t]+$/u.exec(before)?.[1];

    if (givenName && !LEGAL_NAME_NEIGHBORS.has(givenName.toLowerCase())) {
      continue;
    }

    if (startsSentenceAt(before)) {
      continue;
    }

    return false;
  }

  return sawMention;
}

/**
 * Sant när texten före positionen är tom eller slutar på ett skiljetecken
 * som avslutar en mening — samma regel som `startsSentence` i
 * ordinaryWordName.ts.
 */
function startsSentenceAt(before: string): boolean {
  const trimmed = before.trimEnd().replace(/["'“”„‘’«»(\[]+$/u, "").trimEnd();

  return trimmed.length === 0 || /[.!?:;–—-]$/u.test(trimmed);
}

/**
 * Vanligt-ord-regelns dom, se `ordinaryWordUsage`: den gemena förekomsten
 * fäller alltid, meningsstarten bara när namnet saknar bolagsspecifikt stöd
 * (bokslutsnotis, ortsled, org.nr, domän).
 */
function isOrdinaryWordMention(
  usage: ReturnType<typeof ordinaryWordUsage>,
  supportedName: boolean,
): boolean {
  return usage === "ordinary" || (usage === "sentence-start" && !supportedName);
}

/**
 * Romanska artiklar och prepositioner som elideras framför vokal. Står
 * varumärkesledet efter en av dem plus apostrof är ledet ett vanligt
 * substantiv eller ett ortnamn i den texten — inte ett bolagsnamn.
 */
const ELIDED_ARTICLES = [
  "all",
  "d",
  "dall",
  "dell",
  "l",
  "nell",
  "quell",
  "sull",
] as const;

const APOSTROPHE_PATTERN = /['’ʼ]/;

/**
 * Regeln är avsiktligt smal och bygger på ett stavningsfaktum, inte på en
 * gissning om språk eller ämne: svensk och engelsk affärstext skriver aldrig
 * "l’Bolaget". Genitivapostrof biter inte, eftersom ledet där står **före**
 * apostrofen. En enda förekomst utan elision räcker för att artikeln ska
 * behandlas som vanligt.
 *
 * Nedgradering och inte bortsortering, av samma skäl som för efternamnen: ett
 * ortnamn som delar namn med bolaget är en tveksam träff, inte en säkert
 * felaktig.
 */
export function mentionsOnlyAfterElidedArticle(
  text: string,
  brand: string,
): boolean {
  if (brand.length < 3) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "giu",
  );

  let sawMention = false;

  for (const match of text.matchAll(pattern)) {
    sawMention = true;

    const separator = match[1];

    if (!APOSTROPHE_PATTERN.test(separator)) {
      return false;
    }

    const beforeApostrophe = text.slice(0, match.index ?? 0);
    const article = /([\p{L}]+)$/u.exec(beforeApostrophe)?.[1];

    if (
      !article ||
      !ELIDED_ARTICLES.includes(
        foldDiacritics(article.toLowerCase()) as (typeof ELIDED_ARTICLES)[number],
      )
    ) {
      return false;
    }
  }

  return sawMention;
}

/** Sökvägen ur en adress, med bindestreck kvar. Tom sträng när adressen är trasig. */
function decodePath(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname).toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Tyska vattendragsord. Rapporter om vattenstånd, pegelstånd och lågvatten.
 */
const WATERCOURSE_GAUGE_TERMS = [
  "flusspegel",
  "hochwasser",
  "niedrigwasser",
  "pegel",
  "pegelstand",
  "pegelstände",
  "wasserpegel",
  "wasserstand",
  "wasserstände",
] as const;

/**
 * Sant när texten är en vattendragsrapport.
 *
 * Ordgräns och inte delsträng, av samma skäl som i `articleTopic`: `Spiegel`
 * innehåller `pegel`, och en spärr som slår slumpmässigt är svårare att
 * felsöka än ingen spärr alls.
 *
 * Nedgradering och inte bortsortering, i linje med principen täckning före
 * precision.
 */
export function looksLikeWatercourseReport(text: string): boolean {
  const haystack = text.toLowerCase();

  return WATERCOURSE_GAUGE_TERMS.some((term) =>
    cachedRegExp(`(^|[^\\p{L}\\p{N}])${term}([^\\p{L}\\p{N}]|$)`, "u").test(
      haystack,
    ),
  );
}

/**
 * Nederländsk trafikvokabulär.
 *
 * Samma form som vattendragsregeln ovan, och av samma skäl: textmarkörerna i
 * `articleTopic` är skrivna för svenska och engelska och biter inte på
 * nederländska, medan ett domänblock på en belgisk allmännyhetssajt är bredare
 * än fallet motiverar. Listan innehåller bara ord som saknar betydelse på
 * svenska och engelska — `file` (nederländska för kö) står därför inte här.
 *
 * Nedgradering och inte bortsortering, i linje med principen täckning före
 * precision: skulle en nederländskspråkig artikel mot förmodan handla om
 * bolaget hamnar den under "Kanske relevant" i stället för i papperskorgen.
 */
const DUTCH_ROAD_TERMS = [
  "automobilisten",
  "bestuurders",
  "invoegen",
  "rijstrook",
  "rijstroken",
  "snelweg",
  "verkeer",
  "verkeersdrukte",
  "verkeerssituatie",
  "wegverkeer",
] as const;

export function looksLikeDutchRoadReport(text: string): boolean {
  const haystack = text.toLowerCase();

  return DUTCH_ROAD_TERMS.some((term) =>
    cachedRegExp(`(^|[^\\p{L}\\p{N}])${term}([^\\p{L}\\p{N}]|$)`, "u").test(
      haystack,
    ),
  );
}

/**
 * Astronomivokabulär.
 *
 * Tredje fallet i samma form som vattendrags- och trafikregeln ovan, och av
 * samma skäl: markörerna i `articleTopic` är skrivna för svenska och engelska,
 * och ett domänblock på en bosnisk allmännyhetssajt är bredare än fallet
 * motiverar. Skillnaden mot de två föregående är att ämnet, inte språket, är
 * det som går att bevisa — astronomiord ser nästan likadana ut på svenska,
 * engelska och bosniska (`astronome`, `astronomer`, `astronomers`), och det är
 * därför de fungerar som markör oavsett vilket språk artikeln är skriven på.
 *
 * Två listor, inte en. `astronom-` och `hubble` förekommer inte i en
 * bolagsnyhet ens av misstag och räcker ensamma. `planet`, `atmosfär` och
 * `teleskop` gör det däremot — ett bolag kan leverera optik till ett teleskop —
 * och kräver därför sällskap av ett till.
 *
 * Nedgradering och inte bortsortering, i linje med principen täckning före
 * precision: en artikel om att bolaget levererar till ett rymdprojekt hamnar
 * under "Kanske relevant" i stället för i papperskorgen.
 */
const ASTRONOMY_STRONG_STEMS = ["astronom", "hubble"] as const;

const ASTRONOMY_WEAK_STEMS = [
  "atmosfer",
  "atmosphere",
  "jupiter",
  "planet",
  "saturn",
  "teleskop",
  "telescope",
] as const;

function countStemMatches(
  haystack: string,
  stems: readonly string[],
): number {
  return stems.filter((stem) =>
    cachedRegExp(`(^|[^\\p{L}\\p{N}])${stem}`, "u").test(haystack),
  ).length;
}

export function looksLikeAstronomyReport(text: string): boolean {
  const haystack = text.toLowerCase();

  if (countStemMatches(haystack, ASTRONOMY_STRONG_STEMS) >= 1) {
    return true;
  }

  return countStemMatches(haystack, ASTRONOMY_WEAK_STEMS) >= 2;
}

/**
 * Korroboration för svaga bolagsnamn.
 *
 * ## Varför listan är flerspråkig
 *
 * Därför en egen, kort lista med affärsord i de språk vi faktiskt ser i
 * flödet. Den används **bara** som korroboration — den rör varken poängen,
 * `SKARPT`-läget eller `classifyMaterialEvent`.
 */

const WEAK_NAME_MAX_LENGTH = 7;

/**
 * Sant när hela bevisningen för bolaget är ett kort ord.
 */
export function hasWeakNameEvidence(companyName: string): boolean {
  const tokens = significantNameTokens(companyName);

  return (
    tokens.length >= 1 &&
    tokens.length <= 2 &&
    tokens.join("").length <= WEAK_NAME_MAX_LENGTH
  );
}

/**
 * Affärsord som duger som andra indicium, på de språk flödet levererar.
 *
 * Medvetet snäv: bara ord som beskriver en **händelse mellan parter** —
 * förvärv, order, avtal, investering, konkurs, nedskärning, lansering. Ord som
 * bara betyder "företag" eller "marknad" är uteslutna, eftersom de står i var
 * och varannan text och därför inte korroborerar någonting.
 */
const CORROBORATING_EVENT_TERMS: readonly string[] = [
  "acquisition", "acquire", "agreement", "contract", "deal", "investment",
  "launch", "merger", "order", "partnership", "purchase", "stake", "takeover",
  // Tyska — Übernahme/bestellt räddar Cellwood och Transitio.
  "übernahme", "ubernahme", "auftrag", "bestellt", "bestellung", "erwerb",
  "vertrag", "beteiligung", "investition", "insolvenz", "fusion",
  "sopimus", "kauppa", "kaupat", "rakentaa", "investoi", "yritysosto",
  "tilaus", "laajent",
  // Estniska
  "leping", "ostab", "investeer",
  // Spanska/portugisiska
  "adquisic", "adquiri", "contrato", "acuerdo", "inversión", "inversion",
  "compra", "fusión", "fusion", "lanzamiento",
  // Franska
  "acquisition", "contrat", "investissement", "rachat",
  // Kinesiska — 收购 förvärv, 订单 order, 合同 avtal, 投资 investering,
  // 推出 lansera, 升级 uppgradera, 合作 samarbete.
  "收购", "订单", "合同", "投资", "推出", "升级", "合作", "签署",
];

/**
 * Grekiskan kräver tre bokstäver i följd. Ett ensamt `β`, `Δ` eller `µ`
 * förekommer i svensk teknik- och läkemedelstext ("β-blockerare", "Δ-värde");
 * ett grekiskt *ord* gör det inte.
 */
const NON_NORDIC_SCRIPT =
  /[一-鿿぀-ヿЀ-ӿ؀-ۿ֐-׿ऀ-ॿ฀-๿ᄀ-ᇿ㄰-㆏가-힯]|[Ͱ-Ͽ]{3}/;

/**
 * Latinska diakriter som inte finns i svenska, tyska eller engelska. `å ä ö ü
 * ß` saknas av uppenbara skäl, `é` för att "idé", "armé" och "kafé" är
 * svenska ord.
 */
const NON_NORDIC_DIACRITICS =
  /[áíóúñčžšěřůćđłąęśźż]/i;

/**
 * `del` och `on` är medvetet uteslutna — "blir en **del** av" och "Boards **on** Fire" är
 * svenska respektive engelska meningar, och de tog fel i första mätningen.
 */
const NON_NORDIC_FUNCTION_WORDS =
  /\b(der|die|das|und|nicht|wird|einer|beim|für|mit|von|ist|eine|als|zwei|mehr|auch|sind|aus|bei|nach|vor|zum|zur|wie|haben|werden|que|para|con|una|los|las|por|como|más|je|nije|njegov|kako|ovaj|ova|les|des|dans|pour|avec|että|yhtiön|della|delle|nella|anche|waarom|terwijl|het|zijn|wordt|worden|deze|naar|ook|maar|voor|heeft|werd)\b/gi;

/**
 * Tre, inte två. Höjt sedan två stämplade svenska rader som utländska —
 * felsäkerheten är hela poängen med regeln.
 */
const MIN_FUNCTION_WORD_HITS = 3;

/**
 * **Säkert** främmande språk. Osäkerhet räknas alltid som svenska.
 *
 * Riktningen är inte godtycklig, den följer principen täckning före precision:
 * en missad riktig händelse kostar mer än en irrelevant rad. Ett språkfilter
 * som tar fel åt det ena hållet släpper igenom en tjeckisk filmtitel; tar det
 * fel åt det andra hållet tappar en account manager ett varsel hos sin kund.
 * Därför är tröskeln satt så att tveksamma fall aldrig blir "utländska".
 *
 * Tre indicier, alla starka nog att stå ensamma:
 *
 *  - **Främmande skriftsystem.** Kinesiska, japanska, kyrilliska, arabiska.
 *  - **Latinska diakriter som inte finns i svenska, tyska eller engelska** —
 *    `á í ó ú ñ č ž š ě ř ů ć đ ł ą ę ś ź ż`. `å ä ö ü ß` är uteslutna av
 *    uppenbara skäl, och `é` också: "idé", "armé" och "kafé" är svenska ord.
 *  - **Tre skilda funktionsord** som inte är svenska eller engelska.
 *
 * **Toppdomänen räknas inte längre alls.** Den fick tidigare avgöra
 * tillsammans med ett enda funktionsord, och tog fel omedelbart: `folkbladet.nu`
 * är svensk lokalpress, och en svensk artikel där dömdes ut som utländsk.
 * En domänändelse säger något om utgivaren, ingenting om språket.
 *
 * Tre ord och inte två, av samma skäl: två räckte för att stämpla svenska
 * rader som utländska på lösa boliner.
 */
export function isConfidentlyForeign(text: string, url: string): boolean {
  void url;

  if (NON_NORDIC_SCRIPT.test(text) || NON_NORDIC_DIACRITICS.test(text)) {
    return true;
  }

  const distinct = new Set(
    (text.match(NON_NORDIC_FUNCTION_WORDS) ?? []).map((word) =>
      word.toLowerCase(),
    ),
  );

  return distinct.size >= MIN_FUNCTION_WORD_HITS;
}

/**
 * Engelska funktionsord. Inget av dem är ett svenskt ord — `in`, `on` och
 * `for` är uteslutna just därför att de (eller nära tvillingar) förekommer i
 * svensk text.
 */
const ENGLISH_FUNCTION_WORDS =
  /\b(the|and|of|with|from|has|have|its|this|that|will|said|is|are|was|were|been|which|their|they|announced|about)\b/gi;

/**
 * Svenska markörer som lägger in veto: å/ä/ö eller ett svenskt funktionsord.
 * Finns någon av dem är texten möjligen svensk, och då gäller inte
 * engelskregeln — osäkerhet räknas alltid som svenska, precis som i
 * `isConfidentlyForeign`.
 */
const SWEDISH_MARKERS =
  /[åäö]|\b(och|att|är|för|på|som|det|den|inte|med|till|av|ett|en|har|ska|kommer|enligt|nya|blir|efter|under|mellan)\b/i;

const MIN_ENGLISH_FUNCTION_WORD_HITS = 3;

/**
 * **Säkert** engelsk text. Osäkerhet räknas som svenska.
 *
 * Samma felsäkerhet som språkregeln ovan: tre skilda engelska funktionsord
 * krävs, och en enda svensk markör (å/ä/ö eller ett svenskt funktionsord)
 * lägger in veto. En svensk rubrik med ett engelskt citat räknas som svensk.
 */
export function isConfidentlyEnglish(text: string): boolean {
  if (SWEDISH_MARKERS.test(text)) {
    return false;
  }

  const distinct = new Set(
    (text.match(ENGLISH_FUNCTION_WORDS) ?? []).map((word) =>
      word.toLowerCase(),
    ),
  );

  return distinct.size >= MIN_ENGLISH_FUNCTION_WORD_HITS;
}

/**
 * Svenska (och nordiska) funktionsord som inte är ord på de språk de hårda
 * språkspärrarna nedan riktar sig mot.
 *
 * Lookaround på bokstav i stället för `\b`, som inte känner å, ä och ö.
 */
const SWEDISH_ONLY_FUNCTION_WORDS =
  /(?<![\p{L}\p{N}])(och|att|är|för|på|som|inte|till|av|ett|har|ska|kommer|enligt|nya|blir|efter|mellan|det|med|än|vid|från|sig|om)(?![\p{L}\p{N}])/iu;

/**
 * Sant när texten *kan* vara svensk eller nordisk — vetot i de hårda
 * språkspärrarna. Osäkerhet räknas alltid som svenska.
 */
export function mayBeNordicText(
  text: string,
  { umlautsCount }: { umlautsCount: boolean },
): boolean {
  if (/[åæø]/i.test(text)) {
    return true;
  }

  if (umlautsCount && /[äö]/i.test(text)) {
    return true;
  }

  return SWEDISH_ONLY_FUNCTION_WORDS.test(text);
}

const NORDIC_MARKET_CONTEXT =
  /stockholm|sweden|swedish|schwed|suède|suecia|sueca|nordic|norway|norwegian|finland|finnish|denmark|danish|oslo|helsinki|copenhagen|first north|spotlight stock|(?<![\p{L}])(sek|nok|dkk|omx|kronor)(?![\p{L}])/iu;

/**
 * Aktieprat, ord för ord. Varje markör beskriver en *aktie*, inte ett bolag:
 * kursrörelser, kursmål, handelsvolym, resultatsamtal. Ingen av dem är en
 * händelse hos bolaget i den mening en account manager bryr sig om.
 *
 * Avgränsningar, var och en ur en verklig kollision:
 */
const EQUITY_CHATTER_PATTERNS: readonly RegExp[] = [
  /(?<!\brolling |\bin |\bout of )\bstocks?\b/i,
  /\b52-week\b/i,
  /\bearnings call\b/i,
  /\bprice target\b/i,
  /\bafter[- ]hours\b/i,
  /\btrading volume\b/i,
  /\bmarket (value|cap|capitalization)\b/i,
  /\bfinal trades\b/i,
  /\bwall street\b/i,
  /\bEPS\b/,
  /\bshares (rose|fell|jumped|dropped|slid|climbed|surged|plunged|tumbled|soared|gained|lost|sank|rallied)\b/i,
  /\b(bought|sold|buys|sells) [^.]{0,30}\bshares\b/i,
  /\b([Ss]old|[Bb]ought|[Dd]umps|[Tt]rims)\s+\$\d[\d.,]*\s*([Mm]illion|[Bb]illion)\s+([Ww]orth\s+)?[Oo]f\s+\p{Lu}/u,
  /\b(sinks|sank|plunges|plummets|tumbles|soars|skyrockets|slumps|rallies)\s+[~$]?\d/i,
  /\b(NASDAQ|Nasdaq|NYSE|AMEX|OTC|TSX)\s*:\s*[A-Z]{1,5}\b/,
  /\b(Kursziel|Kursziele|Analysten)\b/,
  // Kinesiska, japanska och koreanska kursnotiser: stängde lägre/högre,
  // omsättning, aktiekurs, amerikanska aktier.
  /收跌|收涨|收高|收低|成交额|股价|美股|株価|주가/,
];

function hasBrandTicker(text: string, brand: string): boolean {
  const pattern =
    /([\p{L}][\p{L}'’.&-]*)(?:,?\s+(?:Inc|Corp|Corporation|Ltd|Plc)\.?)?\s*\((?:(?:NASDAQ|Nasdaq|NYSE|AMEX|OTC)\s*:\s*)?([A-Z]{1,5})\)/gu;

  for (const match of text.matchAll(pattern)) {
    if (match[1].toLowerCase().startsWith(brand)) {
      return true;
    }
  }

  return false;
}

function hasBrandShareColumn(text: string, brand: string): boolean {
  if (brand.length < 3) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  return (
    cachedRegExp(
      `(?<![\\p{L}\\p{N}])${escaped}\\p{L}*(-Aktie|\\s+Aktie:)`,
      "iu",
    ).test(text) && /(-Aktie|\sAktie:)/u.test(text)
  );
}

/**
 * Utländskt aktieprat — hård spärr på alla nivåer, oavsett namnets styrka.
 *
 * ## Varför regeln inte kan kosta en svensk nyhet
 *
 * Tre grindar, alla måste hålla:
 *
 * Anroparen undantar dessutom svensk publicist och bolagsspecifik
 * korroboration (ortsled, egen domän, org.nr).
 *
 * Priset: en engelsk kursnotis om ett svenskt bolag som varken nämner
 * Sverige, Stockholm eller kronor sorteras bort. Det är rätt pris — kursnotisen
 * är inte händelsen, och händelsen bakom den (rapporten, ordern) skrivs av
 * svensk press först, samma resonemang som `FOREIGN_EQUITY_MEDIA_DOMAINS`.
 */
export function looksLikeForeignEquityChatter(
  text: string,
  brand: string,
): boolean {
  if (mayBeNordicText(text, { umlautsCount: false })) {
    return false;
  }

  if (NORDIC_MARKET_CONTEXT.test(text)) {
    return false;
  }

  return (
    EQUITY_CHATTER_PATTERNS.some((pattern) => pattern.test(text)) ||
    (brand.length >= 3 && hasBrandTicker(text, brand)) ||
    hasBrandShareColumn(text, brand)
  );
}

export function namesBrandWithOwnLegalForm(
  text: string,
  brand: string,
  companyName: string,
): boolean {
  if (brand.length < 3) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  if (namesForeignLegalEntity(text, brand, companyName)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(?<![\\p{L}\\p{N}])${escaped}[\\p{L}]*,?\\s+(\\(?publ\\)?|[\\p{L}./]{2,12})(?![\\p{L}])`,
    "giu",
  );

  for (const match of text.matchAll(pattern)) {
    const form = match[1].toLowerCase();

    if (
      LEGAL_NAME_NEIGHBORS.has(form) ||
      FOREIGN_LEGAL_SUFFIXES.has(form) ||
      form === "aktiebolag" ||
      form.includes("publ")
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Svagt namn + säkert främmande, icke-engelskt språk + inget bolagsspecifikt
 * indicium + ingen svensk publicist + ingen nordisk markör i texten. Alla
 * fem villkoren måste hålla.
 *
 * ## Varför regeln inte kan kosta en svensk nyhet
 *
 * Priset: en kinesisk eller japansk artikel om ett svenskt bolag med kort
 * namn, som varken skriver bolagsformen, orten eller domänen, sorteras bort.
 * Det har inte hänt en enda gång i facit, och raden hade i bästa fall hamnat
 * under "Kanske relevant" ändå.
 */
export function looksLikeForeignNamesake(input: {
  text: string;
  url: string;
  brand: string;
  companyName: string;
  companyCorroborated: boolean;
  swedishSource: boolean;
}): boolean {
  const { text, url, brand, companyName } = input;

  if (
    !hasWeakNameEvidence(companyName) ||
    input.companyCorroborated ||
    input.swedishSource
  ) {
    return false;
  }

  // Bara texten, inte adressen: en hård spärr ska inte kunna utlösas av en
  // slug. `isConfidentlyForeign` tar adressen som andra argument men läser
  // den inte.
  if (!isConfidentlyForeign(text, url)) {
    return false;
  }

  if (mayBeNordicText(text, { umlautsCount: true })) {
    return false;
  }

  if (NORDIC_MARKET_CONTEXT.test(text)) {
    return false;
  }

  return !namesBrandWithOwnLegalForm(text, brand, companyName);
}

export function namesFullBrand(text: string, companyName: string): boolean {
  const { brand } = splitCompanyName(companyName);
  const tokens = significantNameTokens(brand);

  if (tokens.length === 0) {
    return false;
  }

  return containsBoundedPhrase(text, tokens);
}

/**
 * Säkert svensk text: ett svenskt indicium (å/ä/ö eller ett svenskt
 * funktionsord) och varken säkert främmande eller säkert engelsk. Används för
 * att *lyfta*, och är därför strängare åt motsatt håll än vetona ovan: här är
 * det osäkerhet som räknas som "inte svensk".
 */
export function isConfidentlySwedish(text: string, url: string): boolean {
  if (!/[åäö]/i.test(text) && !SWEDISH_ONLY_FUNCTION_WORDS.test(text)) {
    return false;
  }

  return !isConfidentlyForeign(text, url) && !isConfidentlyEnglish(text);
}

/**
 * Engelska ord som en engelsk rubrik nästan alltid har minst ett av. Används
 * **bara** som skydd i `looksLikeEnglishHeadlineStyle`, aldrig för sig: `to`
 * och `by` är nordiska ord (räkneord och "by"), och därför står de inte i
 * `ENGLISH_FUNCTION_WORDS`. Här räknas de bara när rubriken dessutom är
 * skriven i engelsk rubrikstil, vilket nordisk press aldrig gör.
 */
const ENGLISH_HEADLINE_WORDS =
  /(?<![\p{L}\p{N}])(the|and|of|for|to|with|by|on|in|at|as|from|after|amid|over|into)(?![\p{L}\p{N}])/iu;

/** Ett längre ord i rubriken — se `looksLikeEnglishHeadlineStyle`. */
const HEADLINE_STYLE_MIN_WORD_LENGTH = 4;

/** Så många längre ord krävs för att versalandelen ska säga något. */
const HEADLINE_STYLE_MIN_WORDS = 3;

/**
 * Engelsk rubrikstil (Title Case): majoriteten av rubrikens längre ord börjar
 * med versal, och texten saknar allt som kan vara svenska.
 *
 * Samma heuristik som `namedEntities` i leveransminnet använder (mer än
 * hälften av de längre orden efter det första med versal), med fyra skydd
 * mot svenska rubriker:
 *
 * Signalen **sänker bara** konfidensen, och bara för svaga namn utan
 * bolagsspecifikt stöd från icke-svensk publicist — se `resolveConfidence`.
 * Den avvisar aldrig något.
 */
export function looksLikeEnglishHeadlineStyle(title: string): boolean {
  if (/[åäöæø]/iu.test(title) || SWEDISH_ONLY_FUNCTION_WORDS.test(title)) {
    return false;
  }

  const letters = [...title].filter((char) => /\p{L}/u.test(char));
  const upper = letters.filter((char) => /\p{Lu}/u.test(char));

  if (letters.length === 0 || upper.length / letters.length > 0.6) {
    return false;
  }

  if (!ENGLISH_HEADLINE_WORDS.test(title)) {
    return false;
  }

  const long = title
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(1)
    .filter(
      (word) =>
        word.length >= HEADLINE_STYLE_MIN_WORD_LENGTH && /^\p{L}/u.test(word),
    );

  if (long.length < HEADLINE_STYLE_MIN_WORDS) {
    return false;
  }

  const capitalized = long.filter((word) => /^\p{Lu}/u.test(word));

  return capitalized.length / long.length > 0.5;
}

/**
 * Vietnamesisk valuta: `VND`, `₫` eller ett belopp i "dong". Google Nyheter
 * maskinöversätter vietnamesiska bilsajters rubriker till svenska ("Hyundai
 * Palisade Hybrid kostar från 1,499 miljarder VND i Vietnam"), så språket
 * säger ingenting — valutan är det som avslöjar marknaden.
 */
const VIETNAMESE_CURRENCY =
  /(?<![\p{L}\p{N}])vnd(?![\p{L}\p{N}])|₫|(?<![\p{L}])(miljoner|miljarder|million|billion|tusen)\s+dong(?![\p{L}])/iu;

/**
 * Pris- och produktordens rubrikgenre: prislistor, kampanjer, rabatter och
 * "vilken bil ska du välja". Bara i kombination med den utländska valutan.
 */
const PRICE_NOTICE_TERMS =
  /(?<![\p{L}])(pris|priser|priset|prislista|prissatt|prissätts|prissänkning|prisfall|kostar|rabatt|rabatter|kampanj|erbjud|billigare|dyrare|välja|jämför|version|price|priced|prices|discount|offer)/iu;

/** Svensk eller nordisk koppling som friar — utöver `NORDIC_MARKET_CONTEXT`. */
const SWEDISH_CONNECTION = /sverige|svensk|norden|nordisk/iu;

/**
 * Utländsk konsumentprisnotis: belopp i vietnamesisk valuta, utan svensk
 * eller nordisk koppling. Returnerar `"price-list"` när rubriken dessutom är
 * en pris- eller kampanjnotis, `"currency"` när bara valutan finns, annars
 * null.
 *
 *  - `foreign-namesake` och korroborationsgrinden kräver säkert främmande
 *    eller engelsk text, och texten är maskinöversatt till svenska — den
 *    har å/ä/ö och svenska funktionsord, och vetot slår till;
 *  - minnet kan bara hålla tillbaka upprepningar, och varje prislista är en
 *    ny prislista.
 *
 * Valutan är det smala beviset: en svensk affärsnyhet anger belopp i kronor,
 * euro eller dollar, aldrig i dong. En svensk koppling i texten (Sverige,
 * svensk, Norden, kronor, SEK …) friar alltid, och svensk publicist prövas av
 * anroparen.
 */
export function looksLikeForeignPriceNotice(
  text: string,
): "price-list" | "currency" | null {
  if (!VIETNAMESE_CURRENCY.test(text)) {
    return null;
  }

  if (NORDIC_MARKET_CONTEXT.test(text) || SWEDISH_CONNECTION.test(text)) {
    return null;
  }

  return PRICE_NOTICE_TERMS.test(text) ? "price-list" : "currency";
}

/** Bolagets egen domän eller organisationsnummer, när profilen känner dem. */
export interface CompanyContext {
  website?: string | null;
  orgNumber?: string | null;
}

export function hasRegistryProof(
  haystack: string,
  hit: { url: string; sourceDomain?: string },
  context?: CompanyContext,
): boolean {
  const text = haystack.toLowerCase();
  const website = context?.website?.toLowerCase().replace(/^www\./, "");

  if (website) {
    const host = hostnameOf(hit.url)?.replace(/^www\./, "");

    if (host === website || hit.sourceDomain?.toLowerCase().replace(/^www\./, "") === website || text.includes(website)) {
      return true;
    }
  }

  const orgNumber = context?.orgNumber?.replace(/\D/g, "");

  if (orgNumber && orgNumber.length === 10) {
    const digitsOnly = text.replace(/\D/g, "");

    if (digitsOnly.includes(orgNumber)) {
      return true;
    }
  }

  return false;
}

export function hasCompanyCorroboration(
  haystack: string,
  hit: { url: string; sourceDomain?: string },
  companyName: string,
  context?: CompanyContext,
): boolean {
  const text = haystack.toLowerCase();
  const { location } = splitCompanyName(companyName);

  if (location && text.includes(location.toLowerCase())) {
    return true;
  }

  return hasRegistryProof(haystack, hit, context);
}

/**
 * Generiska bransch- och utländska ord som förekommer som hela
 * varumärkesled. Kravet för att stå här: ordet dyker upp i nyhetstext utan
 * att ha med något bolag att göra, **och** det täcks inte av versalregeln i
 * ordinaryWordName.ts — den läser svenskans versalisering, och engelsk text
 * skriver Title Case överallt, så "CNC Manufacturing" i en engelsk rubrik
 * bär inget versalbevis åt något håll. Svenska vardagsord (sitt,
 * mötesplatsen, spången) hör hemma i ordinaryWordName-listan, inte här.
 */
const GENERIC_NAME_WORDS = new Set([
  "cnc",
  "manufacturing",
  "service",
  "services",
  "allservice",
  "consulting",
  "solutions",
  "trading",
  "invest",
  "partner",
  "partners",
]);

/**
 * Sant när bolagsnamnets alla betydelsebärande led är generiska ord som
 * versalregeln inte kan pröva.
 */
export function hasGenericOnlyName(companyName: string): boolean {
  const { brand } = splitCompanyName(companyName);
  const tokens = significantNameTokens(brand);

  return (
    tokens.length > 0 &&
    tokens.every((token) => GENERIC_NAME_WORDS.has(token))
  );
}

/**
 * Bolagsformer som räknas som bevis intill ett generiskt namn.
 */
const COMPANY_FORM_WORDS =
  "ab|aktiebolag(et)?|handelsbolag(et)?|kommanditbolag(et)?|hb|kb";

const COMPANY_FORM_ANYWHERE = new RegExp(
  `(?<=[^\\p{L}\\p{N}])(${COMPANY_FORM_WORDS})(?![\\p{L}\\p{N}])`,
  "iu",
);

export function mentionsWithCompanyForm(
  text: string,
  companyName: string,
): boolean {
  const lowered = text.toLowerCase();

  if (!COMPANY_FORM_ANYWHERE.test(lowered)) {
    return false;
  }

  const { brand } = splitCompanyName(companyName);
  const tokens = significantNameTokens(brand);

  if (tokens.length === 0) {
    return false;
  }

  const full = stripLegalSuffix(companyName)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  const runs = wordRuns(lowered);

  for (let form = 0; form < runs.length; form++) {
    if (runs[form].start === 0 || !COMPANY_FORM_WORD.test(runs[form].word)) {
      continue;
    }

    for (let between = 0; between <= 2; between++) {
      const nameEnd = form - 1 - between;

      if (
        endsWithName(runs, nameEnd, tokens) ||
        endsWithName(runs, nameEnd, full)
      ) {
        return true;
      }
    }
  }

  return false;
}

/** Hela ordet är en bolagsform, se `COMPANY_FORM_WORDS`. */
const COMPANY_FORM_WORD = new RegExp(`^(${COMPANY_FORM_WORDS})$`, "iu");

/**
 * Sant när orden fram till och med `end` slutar med namnets led: de sista
 * leden som hela ord, det första som slutet av ett ord.
 */
function endsWithName(
  runs: readonly { word: string }[],
  end: number,
  nameTokens: readonly string[],
): boolean {
  const first = end - nameTokens.length + 1;

  if (nameTokens.length === 0 || first < 0) {
    return false;
  }

  for (let index = 1; index < nameTokens.length; index++) {
    if (!equalsIgnoringCase(runs[first + index].word, nameTokens[index])) {
      return false;
    }
  }

  return endsWithIgnoringCase(runs[first].word, nameTokens[0]);
}

/**
 * Det andra indiciet. Ett räcker.
 */
export function hasCorroboratingSignal(
  haystack: string,
  hit: { url: string; sourceDomain?: string },
  companyName: string,
  context?: CompanyContext,
): boolean {
  const text = haystack.toLowerCase();

  if (countKeywords(text).length > 0) {
    return true;
  }

  if (CORROBORATING_EVENT_TERMS.some((term) => text.includes(term))) {
    return true;
  }

  return hasCompanyCorroboration(haystack, hit, companyName, context);
}

/**
 * Svensk publicist, läst ur adressen. `.se` och `.nu` — `.nu` för att
 * folkbladet.nu är svensk lokalpress (se språkregelns historik ovan: samma
 * sajt dömdes en gång ut som utländsk på toppdomänen `.nu`).
 */
export function isSwedishSource(
  url: string,
  sourceDomain?: string | null,
): boolean {
  const hosts = [hostnameOf(url), sourceDomain?.toLowerCase() ?? null];

  return hosts.some(
    (host) => host !== null && (host.endsWith(".se") || host.endsWith(".nu")),
  );
}

/**
 * Manuellt utpekade likanamnar — den sista utvägen när de generella reglerna
 * inte greppar än.
 */
const KNOWN_NAMESAKES: readonly {
  /** Varumärkesledet regeln gäller, gement. */
  brand: string;
  /** Fraser/tickers som pekar ut namnen — matchas vid ordgräns. */
  textMarkers: readonly string[];
  /** Källdomäner som bara skriver om namnen. */
  domains: readonly string[];
}[] = [
  // Exempel. De riktiga posterna ingår inte i den publika versionen.
  {
    brand: "exempla",
    textMarkers: ["exempla inc", "exempla pharma"],
    domains: ["example.com"],
  },
];

const LEGAL_NAME_NEIGHBORS = new Set([
  "ab",
  "ag",
  "aps",
  "as",
  "asa",
  "bv",
  "co",
  "corp",
  "gmbh",
  "hb",
  "inc",
  "kb",
  "llc",
  "ltd",
  "oy",
  "oyj",
  "plc",
  "sa",
]);

/**
 * Regeln läser den **oskalade** texten, eftersom versaliseringen är själva
 * beviset. Den är avsiktligt snäv åt släppa-igenom-hållet:
 *
 * Nedgradering och inte bortsortering, som efternamnsregeln: anroparen låter
 * dessutom korroboration väga tyngre, så en artikel som också bär ett
 * affärsord behandlas som vanligt.
 */
export function mentionsOnlyInsideLongerName(
  text: string,
  brand: string,
): boolean {
  if (brand.length < 3) {
    return false;
  }

  if (!mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "giu",
  );

  let sawMention = false;

  for (const match of text.matchAll(pattern)) {
    sawMention = true;

    const start = match.index ?? 0;
    const end = start + match[0].length;
    const charBefore = start > 0 ? text[start - 1] : "";
    const charAfter = end < text.length ? text[end] : "";

    if (charBefore === "/" || charAfter === "/") {
      continue;
    }

    const wordBefore = /([\p{L}]+)[^\p{L}\p{N}]*$/u.exec(text.slice(0, start))?.[1];
    const wordAfter = /^[^\p{L}\p{N}]*([\p{L}]+)/u.exec(text.slice(end))?.[1];

    const isNameNeighbor = (word: string | undefined): boolean =>
      word !== undefined &&
      /^\p{Lu}/u.test(word) &&
      !LEGAL_NAME_NEIGHBORS.has(word.toLowerCase());

    if (charBefore === "-" && isNameNeighbor(wordBefore)) {
      continue;
    }

    if (isNameNeighbor(wordBefore) && isNameNeighbor(wordAfter)) {
      continue;
    }

    if (
      isAllCaps(match[0]) &&
      /\p{Lu}{2,}[ \t]+$/u.test(text.slice(0, start)) &&
      wordBefore !== undefined &&
      isAllCaps(wordBefore) &&
      !LEGAL_NAME_NEIGHBORS.has(wordBefore.toLowerCase()) &&
      // Ett svenskt funktionsord i versaler är rubrikens egen versalstil,
      // inte en del av namnet: *"… FÖR HJULLASTARE FRÅN NORCON"* är bolaget.
      !isSwedishCommonWord(wordBefore)
    ) {
      continue;
    }

    return false;
  }

  return sawMention;
}

/** Minst två bokstäver, alla versaler. */
function isAllCaps(word: string): boolean {
  return word.length >= 2 && word === word.toUpperCase() && word !== word.toLowerCase();
}

const FOREIGN_LEGAL_SUFFIXES = new Set([
  "a/s", "ag", "aps", "as", "asa", "bv", "b.v.", "corp", "corporation",
  "limited",
  "gmbh", "inc", "inc.", "llc", "ltd", "ltd.", "nv", "n.v.", "oy", "oyj",
  "plc", "pte", "sa", "s.a.", "sarl", "spa", "srl",
]);

let foreignLegalSuffixAnywhere: RegExp | null = null;

function mentionsAnyForeignLegalSuffix(text: string): boolean {
  foreignLegalSuffixAnywhere ??= new RegExp(
    `(?<=\\s)(${[...FOREIGN_LEGAL_SUFFIXES]
      .map((suffix) => suffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|")})(?![\\p{L}&./])`,
    "iu",
  );

  return foreignLegalSuffixAnywhere.test(text);
}

const SWEDISH_LEGAL_FORM = /(^|[^\p{L}])(ab|aktiebolag|handelsbolag|hb|kb)([^\p{L}]|$)/iu;

export function namesForeignLegalEntity(
  text: string,
  brand: string,
  companyName: string,
): boolean {
  if (brand.length < 3 || !SWEDISH_LEGAL_FORM.test(companyName)) {
    return false;
  }

  if (!mentionsAnyForeignLegalSuffix(text) || !mayContain(text, brand)) {
    return false;
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(?<![\\p{L}\\p{N}])${escaped}[\\p{L}]*((?:,?\\s+[\\p{L}&./]+){1,3})`,
    "giu",
  );

  for (const match of text.matchAll(pattern)) {
    const words = match[1]
      .split(/[\s,]+/)
      .filter((word) => word.length > 0);

    for (const [index, word] of words.entries()) {
      if (FOREIGN_LEGAL_SUFFIXES.has(word.toLowerCase())) {
        return true;
      }

      if (index >= 2 || !/^\p{Lu}/u.test(word)) {
        break;
      }
    }
  }

  return false;
}

export function matchesKnownNamesake(
  text: string,
  url: string,
  sourceDomain: string | undefined,
  brand: string,
): boolean {
  const rule = KNOWN_NAMESAKES.find((entry) => entry.brand === brand);

  if (!rule) {
    return false;
  }

  const host = hostnameOf(url);
  const source = sourceDomain?.toLowerCase().replace(/^www\./, "") ?? null;

  for (const domain of rule.domains) {
    for (const candidate of [host, source]) {
      if (candidate && (candidate === domain || candidate.endsWith(`.${domain}`))) {
        return true;
      }
    }
  }

  const haystack = text.toLowerCase();

  // Ordgräns, inte delsträng: `ntra` är en ticker men också bokstäverna mitt
  // i "centrala", och en regel som fäller på det hade fällt svensk text.
  return rule.textMarkers.some((marker) =>
    containsBoundedPhrase(haystack, [marker]),
  );
}

/**
 * Hårda spärrar först, sedan poängsättning. Att bolagsnamnet saknas i texten
 * är medvetet *inte* en spärr — det sänker bara till confidence "low".
 */
export function scoreHit(
  hit: SearchHit,
  companyName: string,
  level: SensitivityLevel = DEFAULT_SENSITIVITY,
  matchMode: MatchMode = DEFAULT_MATCH_MODE,
  /**
   * Bolagets egen domän och organisationsnummer, när `CompanyProfile` känner
   * dem.
   *
   * **Ingen anropare skickar in det här ännu, och det är avsiktligt.** Att
   * tråda profilen genom fan-outen kostar en join i nattvågens hetaste väg,
   * och vinsten skulle bli nära noll: artiklar på bolagets egen domän avvisas
   * redan av `isCompanyOwnDomain` innan de kommer hit, och ett
   * organisationsnummer står praktiskt taget aldrig i en nyhetstext. Fältet
   * finns som färdig ingång den dag profilen bär något som faktiskt
   * korroborerar — en verifierad varumärkessträng, till exempel.
   */
  context?: CompanyContext,
): { ok: true; scored: ScoredHit } | { ok: false; reason: string } {
  if (isBlockedDomain(hit.url)) {
    return { ok: false, reason: "blocked-domain" };
  }

  const nonArticle = matchNonArticlePage(hit.url);

  if (nonArticle) {
    return { ok: false, reason: `non-article-${nonArticle}` };
  }

  // Rubrikspärren tar det adresspärren inte ser: Google News krypterade
  // artikel-ID:n gömmer adressen, men maskingenererade rubriker ("… Since
  // Last Earnings Report", "X Fonds") avslöjar sidtypen ändå.
  const generatedTitle = matchGeneratedTitle(hit.title);

  if (generatedTitle) {
    return { ok: false, reason: `generated-title-${generatedTitle}` };
  }

  if (titleIsOnlyCompanyName(hit.title, companyName)) {
    return { ok: false, reason: "title-is-company-name" };
  }

  if (isQuotePage(hit.url)) {
    return { ok: false, reason: "quote-page" };
  }

  if (looksLikeAssetFilename(hit.title)) {
    return { ok: false, reason: "asset-filename-title" };
  }

  // Bara adressen: `sourceDomain` innehåller värdnamnet utan sökväg, och det
  // är sökvägen som skiljer jobbmarknaden från redaktionen på samma sajt.
  if (isJobListingPage(hit.url)) {
    return { ok: false, reason: "job-listing-page" };
  }

  if (looksLikeClassifiedAd(hit)) {
    return { ok: false, reason: "classified-ad" };
  }

  // Både adressen och publicistfältet. Google News krypterade artikel-ID:n gör
  // att adressen nästan alltid är news.google.com, och då är `sourceDomain`
  // den enda platsen där bolagets egen sajt går att känna igen.
  if (
    isCompanyOwnDomain(hit.url, companyName) ||
    isCompanyOwnHost(hit.sourceDomain, companyName)
  ) {
    return { ok: false, reason: "company-own-domain" };
  }

  // Hård spärr på alla nivåer. Ett indiskt bolag med samma namn är inte en
  // tveksam nyhet om det svenska — det är ett annat bolag.
  if (
    looksLikeForeignMarketReport({
      title: hit.title,
      snippet: hit.snippet,
      url: hit.url,
    })
  ) {
    return { ok: false, reason: "foreign-market" };
  }

  const tokens = significantNameTokens(companyName);

  if (tokens.length === 0) {
    return { ok: false, reason: "no-usable-company-tokens" };
  }

  const rawText = `${hit.title} ${hit.snippet}`;
  const swedishSource = isSwedishSource(hit.url, hit.sourceDomain);
  const companyCorroborated = hasCompanyCorroboration(
    `${rawText} ${decodePath(hit.url)}`,
    hit,
    companyName,
    context,
  );

  if (
    !swedishSource &&
    !companyCorroborated &&
    looksLikeForeignEquityChatter(rawText, tokens[0])
  ) {
    return { ok: false, reason: "foreign-equity-chatter" };
  }

  if (
    looksLikeForeignNamesake({
      text: rawText,
      url: hit.url,
      brand: tokens[0],
      companyName,
      companyCorroborated,
      swedishSource,
    })
  ) {
    return { ok: false, reason: "foreign-namesake" };
  }

  const foreignPriceNotice = swedishSource
    ? null
    : looksLikeForeignPriceNotice(rawText);

  if (foreignPriceNotice === "price-list" && !companyCorroborated) {
    return { ok: false, reason: "foreign-price-notice" };
  }

  const onlyPublisher = matchesOnlyPublisher(hit, companyName);

  if (onlyPublisher && level !== "OPEN") {
    return { ok: false, reason: "publisher-not-subject" };
  }

  const aliases = publisherAliases(hit);
  const title = stripPublisherMentions(hit.title, aliases).toLowerCase();
  const snippet = stripPublisherMentions(hit.snippet, aliases).toLowerCase();
  const haystack = `${title} ${snippet}`;

  const matchedInTitle = tokens.filter((token) => title.includes(token));
  const matchedAnywhere = tokens.filter((token) => haystack.includes(token));

  const corroborated = hasCorroboratingSignal(
    `${haystack} ${decodePath(hit.url)}`,
    hit,
    companyName,
    context,
  );

  const financialNotice = isFinancialNotice(hit.title, companyName);
  const nameBelongsToSomethingElse =
    matchesKnownNamesake(haystack, hit.url, hit.sourceDomain, tokens[0]) ||
    (!corroborated && mentionsOnlyAsSurname(haystack, tokens[0])) ||
    (!corroborated &&
      !financialNotice &&
      tokens.length === 1 &&
      mentionsOnlyAsSwedishSurname(`${hit.title}. ${hit.snippet}`, tokens[0])) ||
    (!corroborated &&
      hasWeakNameEvidence(companyName) &&
      mentionsOnlyInsideLongerName(`${hit.title} ${hit.snippet}`, tokens[0])) ||
    (isSwedishCommonWord(tokens[0]) &&
      !mentionsWithCompanyForm(`${hit.title} ${hit.snippet}`, companyName) &&
      isOrdinaryWordMention(
        ordinaryWordUsage(`${hit.title}. ${hit.snippet}`, tokens[0]),
        financialNotice || companyCorroborated,
      )) ||
    namesForeignLegalEntity(`${hit.title} ${hit.snippet}`, tokens[0], companyName) ||
    mentionsOnlyAfterElidedArticle(haystack, tokens[0]) ||
    looksLikeWatercourseReport(`${haystack} ${decodePath(hit.url)}`) ||
    looksLikeDutchRoadReport(`${haystack} ${decodePath(hit.url)}`) ||
    looksLikeAstronomyReport(`${haystack} ${decodePath(hit.url)}`);
  const namesTheCompany =
    matchedAnywhere.includes(tokens[0]) && !nameBelongsToSomethingElse;
  const matchedKeywords = countKeywords(haystack);

  const topic = classifyArticleTopic(
    {
      title: hit.title,
      snippet: hit.snippet,
      url: hit.url,
      sourceDomain: hit.sourceDomain,
      sourceName: hit.sourceName,
    },
    {
      titleNamesCompany:
        matchedInTitle.includes(tokens[0]) &&
        !mentionsOnlyAsSurname(title, tokens[0]),
      companyName,
    },
  );

  if (level === "STRICT" && topic !== "general") {
    return { ok: false, reason: `off-topic-${topic}` };
  }

  // Brusreglering: en `SKARPT`-bevakning vill bara väckas av materiella
  // bolagshändelser, oavsett vilken känslighetsnivå den i övrigt kör på.
  // Oberoende av `level` med flit — ett stort bolag på OPEN ska fortfarande
  // få bort produkt- och kampanjbruset, inte bara sporten och krönikorna.
  if (matchMode === "SKARPT" && !classifyMaterialEvent(haystack).isMaterial) {
    return { ok: false, reason: "not-material-event" };
  }

  const score =
    matchedAnywhere.length * 2 +
    matchedInTitle.length * 3 +
    matchedKeywords.length * 2 +
    (hit.publishedAt ? 1 : 0);

  return {
    ok: true,
    scored: {
      ...hit,
      score,
      matchedKeywords,
      confidence: resolveConfidence({
        level,
        namesTheCompany,
        onlyPublisher,
        topic,
        hasSignalKeyword: matchedKeywords.length > 0,
        weakNameEvidence: hasWeakNameEvidence(companyName),
        corroborated,
        companyCorroborated: hasCompanyCorroboration(
          `${haystack} ${decodePath(hit.url)}`,
          hit,
          companyName,
          context,
        ),
        swedishSource: isSwedishSource(hit.url, hit.sourceDomain),
        // Utan adressen: en engelsk slug på en svensk artikel ska inte kunna
        // stämpla texten som engelsk. Vetot (å/ä/ö, svenska funktionsord)
        // läser också bara texten.
        confidentlyEnglish: isConfidentlyEnglish(haystack),
        // Bara rubriken, oskalad: versalerna är beviset. Se
        // `looksLikeEnglishHeadlineStyle`.
        englishHeadlineStyle:
          looksLikeEnglishHeadlineStyle(hit.title) &&
          !NORDIC_MARKET_CONTEXT.test(rawText),
        foreignCurrency: foreignPriceNotice !== null,
        genericOnlyName: hasGenericOnlyName(companyName),
        genericNameProof:
          hasRegistryProof(`${haystack} ${decodePath(hit.url)}`, hit, context) ||
          mentionsWithCompanyForm(`${hit.title} ${hit.snippet}`, companyName),
        // "Rätt bolag, fel sorts sida" — kurssidor, väderprognoser,
        // medlemserbjudanden och åsiktstexter. Se pageTypeSignals.ts.
        nonEventPageType: matchNonEventPageType(hit.title, hit.snippet, hit.url),
        // Adressen läses med: Google News kapar ingressen, och slugen bär då
        // både språket och affärsordet ensam.
        confidentlyForeign: isConfidentlyForeign(
          `${haystack} ${decodePath(hit.url)}`,
          hit.url,
        ),
        swedishMaterialEvent:
          isConfidentlySwedish(haystack, hit.url) &&
          (namesFullBrand(title, companyName) ||
            namesFullBrand(snippet, companyName)) &&
          classifyMaterialEvent(haystack).isMaterial,
      }),
      topic,
    },
  };
}

interface ConfidenceInput {
  level: SensitivityLevel;
  namesTheCompany: boolean;
  onlyPublisher: boolean;
  topic: ArticleTopic;
  hasSignalKeyword: boolean;
  /** Hela bevisningen är ett kort ord — se `hasWeakNameEvidence`. */
  weakNameEvidence: boolean;
  /** Ett andra, oberoende indicium finns — se `hasCorroboratingSignal`. */
  corroborated: boolean;
  /** Bolagsspecifikt indicium: ortsled, egen domän eller org.nr. */
  companyCorroborated: boolean;
  /** Publicisten är svensk (.se/.nu) — se `isSwedishSource`. */
  swedishSource: boolean;
  /** Texten är säkert på ett främmande språk — se `isConfidentlyForeign`. */
  confidentlyForeign: boolean;
  /** Texten är säkert engelsk — se `isConfidentlyEnglish`. */
  confidentlyEnglish: boolean;
  /**
   * Rubriken är skriven i engelsk rubrikstil och saknar nordisk koppling —
   * se `looksLikeEnglishHeadlineStyle`. Sänker bara, för svaga namn.
   */
  englishHeadlineStyle: boolean;
  /**
   * Belopp i vietnamesisk valuta utan svensk koppling, men inte en ren
   * prisnotis (de avvisas) — se `looksLikeForeignPriceNotice`.
   */
  foreignCurrency: boolean;
  /** Namnets alla led är vardagsord — se `hasGenericOnlyName`. */
  genericOnlyName: boolean;
  /** Org.nr, egen domän eller bolagsform intill namnet i texten. */
  genericNameProof: boolean;
  /** Sidtypen kan inte vara en bolagshändelse — se `matchNonEventPageType`. */
  nonEventPageType: string | null;
  /**
   * Säkert svensk text, hela varumärket i rubrik eller ingress och en
   * materiell händelse (`classifyMaterialEvent`). Se lyftet i
   * `resolveConfidence`.
   */
  swedishMaterialEvent: boolean;
}

/**
 * Vad som når mejlets säkra del, och vad som hamnar under "Kanske relevant".
 *
 * Nedgradering och inte bortsortering är förstahandsvalet överallt utom på
 * `STRICT`, i linje med avvägningen täckning före precision: en missad konkurs
 * hos en kund kostar mer än en extra rad längst ned i mejlet.
 */
function resolveConfidence({
  level,
  namesTheCompany,
  onlyPublisher,
  topic,
  hasSignalKeyword,
  weakNameEvidence,
  corroborated,
  companyCorroborated,
  swedishSource,
  confidentlyForeign,
  confidentlyEnglish,
  englishHeadlineStyle,
  foreignCurrency,
  genericOnlyName,
  genericNameProof,
  nonEventPageType,
  swedishMaterialEvent,
}: ConfidenceInput): HitConfidence {
  if (!namesTheCompany || onlyPublisher) {
    return "low";
  }

  // Sidtypen prövas före allt annat: en kurssida, en väderprognos eller en
  // insändare bär rätt bolagsnamn och klarar därför varje namnbaserad regel
  // nedan. Nedgradering och inte spärr — en rubrikregel kan ta fel på ett
  // sätt en adressregel inte kan. Se pageTypeSignals.ts.
  if (nonEventPageType) {
    return "low";
  }

  const foreignOrEnglish = confidentlyForeign || confidentlyEnglish;

  if (weakNameEvidence && foreignOrEnglish && !companyCorroborated && !swedishSource) {
    return "low";
  }

  if (weakNameEvidence && foreignOrEnglish && !corroborated) {
    return "low";
  }

  if (
    weakNameEvidence &&
    englishHeadlineStyle &&
    !companyCorroborated &&
    !swedishSource
  ) {
    return "low";
  }

  if (foreignCurrency && !companyCorroborated) {
    return "low";
  }

  if (genericOnlyName && !genericNameProof) {
    return "low";
  }

  if (level === "OPEN") {
    return "high";
  }

  if (swedishMaterialEvent && !weakNameEvidence && !genericOnlyName) {
    return "high";
  }

  if (topic !== "general") {
    return "low";
  }

  // Strikt läge kräver dessutom en affärshändelse. Saknas den är artikeln inte
  // fel — den är bara inte det användaren bad om att bli väckt av.
  if (level === "STRICT" && !hasSignalKeyword) {
    return "low";
  }

  return "high";
}

export function filterAndRankHits(
  hits: SearchHit[],
  companyName: string,
  level: SensitivityLevel = DEFAULT_SENSITIVITY,
  matchMode: MatchMode = DEFAULT_MATCH_MODE,
  context?: CompanyContext,
): RelevanceDecision {
  const kept: ScoredHit[] = [];
  const rejected: RelevanceDecision["rejected"] = [];

  for (const hit of hits) {
    const result = scoreHit(hit, companyName, level, matchMode, context);

    if (result.ok) {
      kept.push(result.scored);
    } else {
      rejected.push({ url: hit.url, title: hit.title, reason: result.reason });
    }
  }

  kept.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }

    const aTime = a.publishedAt?.getTime() ?? 0;
    const bTime = b.publishedAt?.getTime() ?? 0;
    return bTime - aTime;
  });

  const highConfidence = kept.filter((hit) => hit.confidence === "high");
  const lowConfidence = kept.filter((hit) => hit.confidence === "low");

  // Avvisningarna har räknats ut sedan filtret byggdes och kastats bort lika
  // länge. Det är därför varje felträff hittills har upptäckts som en rad i
  // någons morgonmejl i stället för som ett mönster: utan orsaksstatistik
  // finns det inget att titta på mellan incidenterna, och då blir varje
  // incident en egen regel. Fyra av dem ligger redan i den här filen.
  //
  // En rad per bolag och körning, med räkneverk i stället för artiklar.
  // Rubriker och adresser hör inte hemma i en logg som körs över hundratals
  // bolag varje natt — det är kunddata, och det gör loggen oläsbar.
  if (rejected.length > 0 || lowConfidence.length > 0) {
    const reasons: Record<string, number> = {};

    for (const item of rejected) {
      reasons[item.reason] = (reasons[item.reason] ?? 0) + 1;
    }

    console.log(
      "relevans",
      JSON.stringify({
        bolag: companyName,
        in: hits.length,
        hog: highConfidence.length,
        lag: lowConfidence.length,
        avvisade: rejected.length,
        orsaker: reasons,
      }),
    );
  }

  return { kept, highConfidence, lowConfidence, rejected };
}
