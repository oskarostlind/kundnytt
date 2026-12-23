/**
 * Vad en artikel *handlar om*, till skillnad från vilket bolag den nämner.
 *
 * Det tredje fallet är inte en ämnesfråga utan en identitetsfråga, och
 * hanteras därför som en hård spärr (`looksLikeForeignMarketReport`) och inte
 * som ett ämne. De två första är bedömningsfrågor, och det är dem
 * känslighetsnivån styr över.
 */

import { significantNameTokens } from "@/lib/search/companyQuery";
import { containsWholeWord } from "@/lib/search/regexCache";

export type ArticleTopic =
  | "sport"
  | "market-commentary"
  | "local-traffic"
  | "general";

/**
 * Ord som i praktiken bara förekommer i sportjournalistik.
 *
 * Medvetet utan `mål`, `poäng`, `back` och `final`: de förekommer lika gärna
 * i "mål för året", "poäng i upphandlingen" och "finalist". Ett filter som
 * slänger affärsnyheter för att de innehåller ordet mål är värre än det
 * problem det löser.
 */
const SPORT_TERMS = [
  "a-laget",
  "allsvenskan",
  "assist",
  "backlinje",
  "bortamatch",
  "damlaget",
  "derby",
  "elitserien",
  "forward",
  "fotboll",
  "hemmamatch",
  "herrlaget",
  "hockey",
  "hockeyallsvenskan",
  "ishockey",
  "juniorlaget",
  "landslaget",
  "matchen",
  "målvakt",
  "nhl",
  "poängligan",
  "seriepremiär",
  "seriestart",
  "shl",
  "slutspel",
  "spelare",
  "sportchef",
  "startlista",
  "starttider",
  "superettan",
  "säsongen",
  "tränare",
  "träningsmatch",
  "utvisning",
] as const;

/**
 * Ordstammar som bara förekommer i sportsammanhang. Matchas som delsträng och
 * inte på ordgräns, eftersom svenskan sätter ihop ord: `forwardslösning` och
 * `hockeyns` är samma signal som `forward` och `hockey`, och en ordgräns hade
 * missat båda.
 *
 * Listan är kortare än ordlistan ovan just därför — en delsträngsmatchning är
 * trubbigare, så bara stammar som inte kan betyda något annat får vara med.
 */
const SPORT_STEMS = [
  "allsvensk",
  "maraton",
  "backlinje",
  "elitserie",
  "forward",
  "hockey",
  "ishockey",
  "landslag",
  "målvakt",
  "poängliga",
  "seriepremiär",
  "slutspel",
  "sportchef",
  "träningsmatch",
] as const;

/**
 * Ord som är sport **i sportsammanhang** men inte annars.
 */
const SPORT_CONTEXT_TERMS = [
  "arenan",
  "assist",
  "comeback",
  "derby",
  "guldhjälte",
  "isen",
  "junior",
  "klubben",
  "laget",
  "matchen",
  "mästarna",
  "skadad",
  "spelare",
  "straff",
  "säsongen",
  "trupp",
  "tränare",
  "utvisning",
  "värvar",
] as const;

/**
 * Sportstammar som bara får matchas i sportsammanhang, och då som delsträng.
 *
 * Listan hålls kort med flit. `isen` står till exempel inte här — som
 * delsträng matchar det `krisen`.
 */
const SPORT_CONTEXT_STEMS = ["junior", "stjärn", "träning", "värvn"] as const;

const SPORTS_CLUB_MARKERS = [
  "aik",
  "bandy",
  "basket",
  "bk",
  "fc",
  "fotboll",
  "gif",
  "handboll",
  "hockey",
  "idrottsförening",
  "idrottssällskap",
  "if",
  "ifk",
  "ik",
  "innebandy",
  "ishockey",
  "sk",
  "sportklubb",
] as const;

/**
 * Resultatord ur en matchrapport.
 *
 * Räknas **bara** i sportsammanhang eller tillsammans med ett sammanslaget
 * lagnamn — se `looksLikeCombinedTeamName`. Ensamma är de inte sport: "seger i
 * upphandlingen", "förlust på 40 miljoner" och "bolaget vann kontraktet" är
 * alla affärsnyheter som skriver precis så här.
 */
const SPORT_RESULT_TERMS = [
  "besegrade",
  "bortaseger",
  "förlust",
  "hemmaseger",
  "kryss",
  "matchhjälte",
  "målskytt",
  "oavgjort",
  "seger",
  "segern",
  "storseger",
  "vann",
] as const;

/**
 * Utgangsord som bara vags in nar rubriken redan **har lagnamnsform**.
 *
 * Stammar och inte hela ord, eftersom det ar bojningen som faller:
 * `forlustsviten` bar `forlust` men matchar inte ordet `forlust`.
 *
 * Listan far vara bred just for att den bara provas bakom lagnamnsformen --
 * `<ort>s <bolag>` eller `<bolag>/<lag>`. Ett affarsord
 * (`AFFAIR_OVERRIDE_STEMS`) vager fortfarande tyngre.
 */
const SPORT_OUTCOME_STEMS = [
  "besegra",
  "betyg",
  "chanslös",
  "förlora",
  "förlust",
  "målskytt",
  "nederlag",
  "oavgjort",
  "poäng",
  "seger",
  "sviten",
  "utklassa",
  "vann",
  "vändning",
  "övertyga",
] as const;

function brandTokenOf(companyName: string): string | null {
  const brand = companyName
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)[0];

  return brand && brand.length >= 3 ? brand : null;
}

function looksLikeCombinedTeamName(
  title: string,
  companyName: string,
): boolean {
  const brand = brandTokenOf(companyName);

  if (brand === null) {
    return false;
  }

  const lowered = title.toLowerCase();

  if (!lowered.includes(brand)) {
    return false;
  }

  if (lowered.includes(`/${brand}`)) {
    return true;
  }

  for (
    let at = lowered.indexOf(`${brand}/`);
    at !== -1;
    at = lowered.indexOf(`${brand}/`, at + 1)
  ) {
    const before = at > 0 && ASCII_WORD_CHAR.test(lowered[at - 1]);

    if (before !== ASCII_WORD_CHAR.test(lowered[at])) {
      return true;
    }
  }

  return false;
}

/** Ordtecken så som `\b` räknar dem i en regex med u- men utan i-flagga. */
const ASCII_WORD_CHAR = /^[A-Za-z0-9_]$/;

function looksLikePossessivePlaceTeamName(
  title: string,
  companyName: string,
): boolean {
  const brand = brandTokenOf(companyName);

  if (brand === null) {
    return false;
  }

  const lowered = title.toLowerCase();

  if (!lowered.includes(brand)) {
    return false;
  }

  for (
    let at = lowered.indexOf(brand);
    at !== -1;
    at = lowered.indexOf(brand, at + 1)
  ) {
    const genitive = possessiveBefore(lowered, at);

    if (genitive === null || !endsAtWordBoundary(lowered, at + brand.length)) {
      continue;
    }

    return !genitive.startsWith(brand);
  }

  return false;
}

const LETTER = /^\p{L}$/u;
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
const WHITESPACE = /^\s$/u;

/** Tecknet (kodpunkten) som slutar precis före `end`, och var det börjar. */
function charBefore(text: string, end: number): [string, number] | null {
  if (end <= 0) {
    return null;
  }

  const low = text.charCodeAt(end - 1);

  if (low >= 0xdc00 && low <= 0xdfff && end >= 2) {
    const high = text.charCodeAt(end - 2);

    if (high >= 0xd800 && high <= 0xdbff) {
      return [text.slice(end - 2, end), end - 2];
    }
  }

  return [text[end - 1], end - 1];
}

/**
 * Genitivledet före varumärket som börjar på `brandAt`: blanksteg, och före
 * dem ett helt ord av minst fyra bokstäver som slutar på `s` och börjar på
 * ordgräns. `null` när formen inte håller.
 */
function possessiveBefore(text: string, brandAt: number): string | null {
  let wordEnd = brandAt;
  let spaces = 0;

  for (;;) {
    const prev = charBefore(text, wordEnd);

    if (prev === null || !WHITESPACE.test(prev[0])) {
      break;
    }

    wordEnd = prev[1];
    spaces++;
  }

  if (spaces === 0 || text[wordEnd - 1] !== "s") {
    return null;
  }

  let wordStart = wordEnd;
  let letters = 0;

  for (;;) {
    const prev = charBefore(text, wordStart);

    if (prev === null || !LETTER.test(prev[0])) {
      break;
    }

    wordStart = prev[1];
    letters++;
  }

  const before = charBefore(text, wordStart);

  if (letters < 4 || (before !== null && LETTER_OR_DIGIT.test(before[0]))) {
    return null;
  }

  return text.slice(wordStart, wordEnd);
}

/**
 * Sant om varumärket (som slutar på `from`) plus eventuella böjningsbokstäver
 * följs av radslut eller ett tecken som varken är bokstav eller siffra.
 */
function endsAtWordBoundary(text: string, from: number): boolean {
  let at = from;

  while (at < text.length) {
    const ch = String.fromCodePoint(text.codePointAt(at)!);

    if (!LETTER.test(ch)) {
      return !LETTER_OR_DIGIT.test(ch);
    }

    at += ch.length;
  }

  return true;
}

/**
 * Affärsord som väger tyngre än lagnamnsregeln ovan.
 *
 * Ett kontrakt eller en upphandling som bolaget `vann` är en affärsnyhet, även
 * när rubriken råkar ha formen `<ort>s <bolag>`.
 */
const AFFAIR_OVERRIDE_STEMS = [
  "anbud",
  "avtal",
  "kontrakt",
  "order",
  "upphandling",
] as const;

/**
 * Bolag som är uppkallade efter en trafikanläggning.
 */
const PLACE_NAME_SUFFIXES = [
  "avfarten",
  "bron",
  "infarten",
  "korsningen",
  "leden",
  "rondell",
  "rondellen",
  "trafikplatsen",
  "tunneln",
  "viadukten",
] as const;

/** Ord som beskriver störd trafik, inte en händelse i ett bolag. */
const TRAFFIC_DISRUPTION_TERMS = [
  "avstängd",
  "avstängt",
  "kollision",
  "krock",
  "krockade",
  "köbildning",
  "köer",
  "olycka",
  "olyckan",
  "olyckor",
  "påkörd",
  "singelolycka",
  "trafikkaos",
  "trafikstockning",
  "viltolycka",
] as const;

/**
 * Affärshändelser som alltid väger tyngre än trafikregeln.
 *
 * En rubrik som säger både "konkurs" och "olycka" handlar om bolaget. Regeln
 * ovan är byggd för att tysta trafiknotiser, och får inte kunna tysta det som
 * tjänsten finns för att fånga.
 */
const BUSINESS_OVERRIDE_STEMS = [
  "förvärv",
  "konkurs",
  "miljard",
  "nyemission",
  "rekonstruktion",
  "uppköp",
  "varsel",
  "varslar",
] as const;

/** Sajter som inte publicerar annat än sport. */
const SPORT_DOMAINS = [
  "everysport.com",
  "fotbollskanalen.se",
  "hockeynews.se",
  "hockeypuls.se",
  "hockeysverige.se",
  "laget.se",
  "shl.se",
  "sportbladet.se",
  "sportexpressen.se",
  "svenskafans.com",
] as const;

/** Sportavdelningen på en tidning som i övrigt skriver om annat. */
const SPORT_PATH_PATTERN =
  /^\/(sport|sporten|sportbladet|hockey|ishockey|fotboll|shl)(\/|$)/;

/**
 * Börs- och fondkrönikor. Listan är bred med flit, eftersom den bara får
 * verkan när bolaget *inte* står i rubriken — se `classifyArticleTopic`.
 */
const MARKET_TERMS = [
  "aktie",
  "aktien",
  "aktier",
  "aktierna",
  "aktietips",
  "analytiker",
  "börsen",
  "direktavkastning",
  "fond",
  "fonder",
  "fondtips",
  "index",
  "kursutveckling",
  "portfölj",
  "riktkurs",
  "småbolag",
  "utdelning",
] as const;

/**
 * Formuleringar som ensamma räcker för att peka ut en krönika. En rubrik som
 * rankar bolag mot varandra är per definition inte en nyhet om ett av dem.
 */
const MARKET_PHRASES = [
  "bästa och sämsta",
  "vinnare och förlorare",
  "veckans aktie",
  "aktietips",
  "månadens fond",
  "så investerar",
] as const;

/**
 * Marknadsmarkörer som inte kan förekomma i en svensk artikel om ett svenskt
 * bolag. Sökningarna körs med `lang=sv` och `country=se`, så en träff som
 * räknar i crore på Bombaybörsen handlar med säkerhet om ett likanamnat bolag
 * i ett annat land.
 */
const FOREIGN_MARKET_MARKERS: readonly RegExp[] = [
  /\bcrore\b/,
  /\blakh\b/,
  /\brupees?\b/,
  /\bsensex\b/,
  /\bnifty\b/,
  /\bbse\b/,
  /\bnse\b/,
  /\by-o-y\b/,
  /\bq-o-q\b/,
  /\brs\.?\s*\d/,
  /₹/,
  /**
   * Amerikansk notering och amerikansk rapportvokabulär.
   *
   * Markörerna är valda så att de inte kan stå i en svensk artikel om ett
   * svenskt bolag: `NYSE` är en börs inget bolag i målgruppen är noterat på,
   * `adjusted EPS` och `fiscal year` är amerikansk redovisningsengelska
   * (svenskan skriver räkenskapsår), `exercice fiscal` är dess franska
   * motsvarighet, och `(ENS-US)`-formen är en tickerreferens med
   * marknadssuffix.
   *
   * `NASDAQ` är medvetet **inte** med: Nasdaq Stockholm är en svensk börs, och
   * en spärr på det ordet hade tystat riktiga nyheter om noterade kunder.
   */
  /\bnyse\b/,
  /\badjusted eps\b/,
  /\bfiscal (year|quarter)\b/,
  /\bexercice fiscal\b/,
  /\(\s*[a-z]{1,5}\s*-\s*us\s*\)/,
];

/**
 * Markörer som bara gäller i **rubriken**, eftersom de är för vanliga i löpande
 * text för att kunna spärra på.
 */
const FOREIGN_ENTITY_TITLE_MARKERS: readonly RegExp[] = [
  /\(india\)/,
  /\bltd\.?(\s|$)/,
  /\bpvt\b/,
  /\bshare price\b/,
  /**
   * `(TICKER) Stock` är amerikansk finansmedias husstil. Parentesen ensam
   * duger inte som markör — svenska rubriker sätter gärna orten i parentes —
   * utan det är kombinationen med engelskans `stock` direkt efter som bara
   * förekommer i amerikansk aktiekrönika. Sökningarna körs med `lang=sv`.
   */
  /\([a-z]{1,5}\)\s+stock\b/,
];

export interface TopicInput {
  title: string;
  snippet: string;
  url: string;
  /**
   * Publicistens domän, när flödet uppger den.
   */
  sourceDomain?: string;
  sourceName?: string;
}

function normalize(text: string): string {
  return text.toLowerCase();
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function pathnameOf(url: string): string | null {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Ordgränser och inte `includes`. Utan dem matchar "shl" inuti "Wishlist" och
 * "nse" inuti "response" — och en spärr som slår slumpmässigt är svårare att
 * felsöka än ingen spärr alls.
 */
function containsWord(haystack: string, word: string): boolean {
  return containsWholeWord(haystack, word);
}

function countTerms(haystack: string, terms: readonly string[]): number {
  return terms.filter((term) => containsWord(haystack, term)).length;
}

function countStems(haystack: string, stems: readonly string[]): number {
  return stems.filter((stem) => haystack.includes(stem)).length;
}

function isSportHost(host: string | null | undefined): boolean {
  if (!host) {
    return false;
  }

  const normalized = host.toLowerCase().replace(/^www\./, "");

  return SPORT_DOMAINS.some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
  );
}

/**
 * Sant när träffen kommer från en renodlad sportsajt.
 *
 * Läser både adressen och publicistfältet, eftersom adressen ofta pekar på
 * Google News och inte på tidningen — se `TopicInput.sourceDomain`.
 */
export function isSportDomain(input: TopicInput | string): boolean {
  if (typeof input === "string") {
    return isSportHost(hostnameOf(input));
  }

  return isSportHost(hostnameOf(input.url)) || isSportHost(input.sourceDomain);
}

/**
 * Bygger på vad användaren själv skrivit in, vilket är en säkrare uppgift om
 * sammanhanget än något som går att gissa ur en enskild rubrik.
 */
/**
 * Klubbforkortning som versal fristaende token i rubriken.
 *
 * Versal och fristaende, last i den oskalade rubriken: gemena `if` och `is`
 * ar engelska ord, och `BK` mitt i ett ord ar ingen klubb.
 */
const SPORT_CLUB_TOKEN_IN_TITLE =
  /(^|[^\p{L}\p{N}])(AIK|BK|FC|FF|GIF|HC|IF|IFK|IK|IS|SK)([^\p{L}\p{N}]|$)/u;

export function hasSportClubTokenInTitle(title: string): boolean {
  return SPORT_CLUB_TOKEN_IN_TITLE.test(title);
}

export function looksLikeSportsClub(companyName: string): boolean {
  const normalized = companyName.toLowerCase();

  return SPORTS_CLUB_MARKERS.some((marker) =>
    containsWord(normalized, marker),
  );
}

/**
 * Tyskspråkig finanspress husstil: `<Bolag> Aktie: <vad som hänt med aktien>`.
 *
 * Nedgradering och inte spärr, i linje med principen täckning före precision:
 * skulle bolaget mot förmodan vara nyheten hamnar raden under "Kanske relevant"
 * och inte i papperskorgen.
 */
export function looksLikeShareColumnHeadline(
  title: string,
  companyName: string,
): boolean {
  const match = /^(.{1,60}?)\s+aktie:\s/.exec(normalize(title));

  if (match === null) {
    return false;
  }

  const [brandToken] = significantNameTokens(companyName);

  // Utan användbart varumärkesled går subjektet inte att avgöra, och då är
  // ingen nedgradering försvarbar.
  return brandToken !== undefined && !match[1].includes(brandToken);
}

export function isSportSection(url: string): boolean {
  const path = pathnameOf(url);

  return path !== null && SPORT_PATH_PATTERN.test(path);
}

/**
 * En artikel om ett likanamnat bolag på en annan marknad.
 *
 * Hård spärr på alla känslighetsnivåer, av samma skäl som kurssidorna: det är
 * inte en tveksam nyhet om bolaget, det är inte bolaget.
 */
export function looksLikeForeignMarketReport(input: TopicInput): boolean {
  const title = normalize(input.title);
  const haystack = `${title} ${normalize(input.snippet)}`;

  return (
    FOREIGN_MARKET_MARKERS.some((marker) => marker.test(haystack)) ||
    FOREIGN_ENTITY_TITLE_MARKERS.some((marker) => marker.test(title))
  );
}

export interface TopicOptions {
  /**
   * Sant när bolagets varumärkesled står i rubriken.
   *
   * Avgörande för börskrönikor: "Bästa och sämsta svenska aktierna" är en
   * krönika, medan "Volvo höjer utdelningen" är en nyhet om Volvo trots att
   * båda handlar om aktier. Skillnaden är om bolaget är rubrikens subjekt.
   */
  titleNamesCompany: boolean;
  /**
   * Bevakningens namn. Används enbart för att avgöra om sammanhanget är
   * idrott — se `looksLikeSportsClub`.
   */
  companyName?: string;
}

export function classifyArticleTopic(
  input: TopicInput,
  { titleNamesCompany, companyName = "" }: TopicOptions,
): ArticleTopic {
  const haystack = normalize(`${input.title} ${input.snippet}`);

  /**
   * I sportsammanhang sänks kraven på två sätt: en enda term räcker, och den
   * bredare ordlistan används.
   */
  const sportsContext =
    looksLikeSportsClub(companyName) ||
    hasSportClubTokenInTitle(input.title) ||
    isSportDomain(input) ||
    isSportSection(input.url);

  /**
   * Ett sammanslaget lagnamn plus ett resultatord är en matchrapport, oavsett
   * om något annat sportord finns i rubriken. Se `looksLikeCombinedTeamName`.
   */
  const teamNameForm =
    looksLikeCombinedTeamName(input.title, companyName) ||
    (looksLikePossessivePlaceTeamName(input.title, companyName) &&
      countStems(haystack, BUSINESS_OVERRIDE_STEMS) === 0 &&
      countStems(haystack, AFFAIR_OVERRIDE_STEMS) === 0);

  const matchReport =
    teamNameForm &&
    (countTerms(haystack, SPORT_RESULT_TERMS) >= 1 ||
      countStems(haystack, SPORT_OUTCOME_STEMS) >= 1);

  if (matchReport) {
    return "sport";
  }

  const sportSignals =
    countTerms(haystack, SPORT_TERMS) +
    countStems(haystack, SPORT_STEMS) +
    (sportsContext
      ? countTerms(haystack, SPORT_CONTEXT_TERMS) +
        countStems(haystack, SPORT_CONTEXT_STEMS) +
        countTerms(haystack, SPORT_RESULT_TERMS)
      : 0);

  // En ensam term i en affärsartikel — "tränare" i en notis om ett
  // ledarskapsprogram — får inte räcka utanför sportsammanhanget.
  if (sportSignals >= (sportsContext ? 1 : 2)) {
    return "sport";
  }

  /**
   * Trafiknotis om den anläggning bolaget är uppkallat efter.
   */
  const placeNamedCompany = PLACE_NAME_SUFFIXES.some((suffix) =>
    normalize(companyName).includes(suffix),
  );

  if (
    placeNamedCompany &&
    countTerms(haystack, TRAFFIC_DISRUPTION_TERMS) >= 1 &&
    countStems(haystack, BUSINESS_OVERRIDE_STEMS) === 0
  ) {
    return "local-traffic";
  }

  /**
   * Prövas före frisedeln nedan, av samma skäl som trafiknotisen: regeln
   * gäller just de rubriker som *innehåller* namnet, fast som objekt efter
   * kolonet i stället för som subjekt före det.
   */
  if (looksLikeShareColumnHeadline(input.title, companyName)) {
    return "market-commentary";
  }

  if (titleNamesCompany) {
    // Står bolaget i rubriken är artikeln om bolaget, även när den handlar om
    // aktien. Utan det villkoret hade "Bolaget höjer utdelningen och aktien
    // stiger" klassats som krönika och sänkts — en riktig affärsnyhet, tyst
    // nedgraderad.
    return "general";
  }

  const marketPhrase = MARKET_PHRASES.some((phrase) =>
    haystack.includes(phrase),
  );

  if (marketPhrase || countTerms(haystack, MARKET_TERMS) >= 2) {
    return "market-commentary";
  }

  return "general";
}
