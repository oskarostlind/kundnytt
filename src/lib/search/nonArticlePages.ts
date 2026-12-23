/**
 * Sidtyper som per definition aldrig är en bolagshändelse.
 *
 * Samma resonemang som `QUOTE_PAGE_PATTERNS` i relevance.ts: sajterna
 * publicerar också riktiga nyheter, så domänen kan inte blockeras — men
 * sökvägen skiljer registret från redaktionen. En kurssida är inte en tveksam
 * nyhet, den är inte en nyhet alls, och hör därför till de hårda spärrarna
 * (principen täckning före precision handlar om tveksamma nyheter, inte om
 * sidtyper).
 *
 * Egen modul och en datalista i stället för villkor i kod: nästa bov ska
 * kosta en rad här, inte en ny funktion. Mönstren prövas av
 * `matchNonArticlePage`, som körs FÖRE all klassificering i `scoreHit` och
 * som extra bälte i morgonleveransens läsning (rader sparade innan spärren
 * fanns ska inte heller mejlas).
 */

export interface NonArticlePagePattern {
  /** Utan domän gäller mönstret alla sajter — t.ex. sportsektioner. */
  domain?: string;
  /** Prövas mot URL-decodad, gemen sökväg. */
  path: RegExp;
  /**
   * Prövas mot frågesträngens parameternamn, gement, ett i taget. Sätts bara
   * för sidtyper som *bara* går att känna igen på frågan — sökresultatsidor
   * på sajter vars sökväg är rotens `/`.
   */
  queryParam?: RegExp;
  /** Kort etikett till avvisningsstatistiken i relevansloggen. */
  label: string;
}

/**
 * Sportsektioner och matchreferat, oavsett sajt.
 */
const SPORT_PATH_SEGMENTS = [
  "bandy",
  "damfotboll",
  "fotboll",
  "handboll",
  "herrfotboll",
  "hockey",
  "innebandy",
  "ishockey",
  "livescore",
  "matchreferat",
  "shl",
  "speedway",
  "sport",
  "sporten",
] as const;

const SPORT_PATH_PATTERN = new RegExp(
  `(^|/)(${SPORT_PATH_SEGMENTS.join("|")})(/|$)`,
);

/**
 * Vädersektioner, oavsett sajt.
 *
 * `vader` utan diakrit står med eftersom slugar sällan bär `ä`, och sökvägen
 * läses avkodad — `/väder/` fångas av bägge.
 */
const WEATHER_PATH_SEGMENTS = [
  "pegelstand",
  "vader",
  "väder",
  "vaderprognos",
  "väderprognos",
  "vejr",
  "weather",
  "wetter",
] as const;

const WEATHER_PATH_PATTERN = new RegExp(
  `(^|/)(${WEATHER_PATH_SEGMENTS.join("|")})(/|$)`,
);

/**
 * Sökresultatsidor, oavsett sajt.
 */
const SEARCH_PATH_PATTERN = /(^|\/)(search|sok|soek|sök|sokresultat)(\/|$)/;

/**
 * Parameternamn som gör en adress till en sökning.
 *
 * `s` står medvetet inte här, trots att rapporten föreslog det: det är också
 * Twitters spårningsparameter (`?s=20`) och förekommer som förkortning i
 * annat skräp. `q`, `query` och `search` bär ingen sådan dubbelroll.
 */
const SEARCH_QUERY_PARAM = /^(q|query|search|sok|sök)$/;

export const NON_ARTICLE_PAGE_PATTERNS: readonly NonArticlePagePattern[] = [
  // DI:s fondkurssidor. Systersidor till /bors/ och /amnen/ som redan spärras
  // i QUOTE_PAGE_PATTERNS: sidan sätter om sitt datum varje dygn och bär
  // fondens namn som rubrik — för fondbevakningar (SPP Generation 80-tal)
  // blir varje natt en "nyhet".
  { domain: "di.se", path: /^\/fonder(\/|$)/, label: "fondkurssida" },
  // Marketscreeners insiderregister: en personprofil med innehav och
  // transaktioner, inte en artikel. Matchar även lokalutgåvornas subdomäner.
  { domain: "marketscreener.com", path: /^\/insider(\/|$)/, label: "insiderregister" },
  // Finanznachrichtens kurssidor per aktie. Nyhetsartiklarna ligger under
  // andra sökvägar och rörs inte — men de faller ofta ändå på språkreglerna.
  {
    domain: "finanznachrichten.de",
    path: /^\/nachrichten-aktien(\/|$)/,
    label: "aktiekurssida",
  },
  {
    domain: "morningstar.com",
    path: /^\/stocks\/[^/]+\/[^/]+\/(quote|analysis)(\/|$)/,
    label: "aktiekurssida",
  },
  { domain: "morningstar.com", path: /^\/funds(\/|$)/, label: "fondkurssida" },
  { domain: "investing.com", path: /^\/funds(\/|$)/, label: "fondkurssida" },
  { domain: "finanzen.net", path: /^\/fonds(\/|$)/, label: "fondkurssida" },
  {
    domain: "lse.co.uk",
    path: /(^|\/)(share-(price|chat)|regulatory-news)(\/|$)/,
    label: "aktiekurssida",
  },
  { domain: "barrons.com", path: /^\/market-data(\/|$)/, label: "aktiekurssida" },
  { domain: "borskollen.se", path: /^\/fond(er)?(\/|$)/, label: "fondkurssida" },
  { domain: "stockinvest.us", path: /^\//, label: "kursanalysfarm" },
  { domain: "ad-hoc-news.de", path: /^\//, label: "kursanalysfarm" },
  { domain: "sharewise.com", path: /^\//, label: "kursanalysfarm" },
  // RTTNews är en nyhetsbyrå till namnet men flödet är maskingenererade
  // earnings- och kursnotiser om noterade bolag — för svenska bevakningar
  // har den aldrig burit en riktig rad, bara likanamnsbrus (EnerSys Inc).
  { domain: "rttnews.com", path: /^\//, label: "kursanalysfarm" },
  { domain: "wallmine.com", path: /^\//, label: "kursanalysfarm" },
  { domain: "simplywall.st", path: /^\//, label: "kursanalysfarm" },
  { domain: "tipranks.com", path: /^\//, label: "kursanalysfarm" },
  { domain: "marketbeat.com", path: /^\//, label: "kursanalysfarm" },
  { domain: "barchart.com", path: /^\//, label: "kursanalysfarm" },
  { domain: "zacks.com", path: /^\//, label: "kursanalysfarm" },
  {
    domain: "morningstar.se",
    path: /(^|\/)(fond|fonder|funds)(\/|$)/,
    label: "fondkurssida",
  },
  { domain: "avanza.se", path: /^\/fonder(\/|$)/, label: "fondkurssida" },
  { domain: "nordnet.se", path: /^\/fonder(\/|$)/, label: "fondkurssida" },
  { domain: "moviefone.com", path: /^\//, label: "katalogsida" },
  { domain: "primevideo.com", path: /^\//, label: "katalogsida" },
  {
    domain: "ikea.com",
    path: /^\/[a-z]{2}\/[a-z]{2}\/p\//,
    label: "produktsida",
  },
  {
    domain: "architonic.com",
    path: /(^|\/)(catalogs?|pr\/b)(\/|$)/,
    label: "katalogsida",
  },
  { domain: "builtin.com", path: /^\/company\//, label: "bolagsprofilsida" },
  // "Var kan jag se filmen"-sidor på vilken sajt som helst.
  { path: /(^|\/)where-to-watch(\/|$)/, label: "katalogsida" },
  // Sport på vilken sajt som helst — se SPORT_PATH_SEGMENTS ovan.
  { path: SPORT_PATH_PATTERN, label: "sportsektion" },
  // Väder på vilken sajt som helst — se WEATHER_PATH_SEGMENTS ovan.
  { path: WEATHER_PATH_PATTERN, label: "vadersida" },
  // Sökresultatsidor, både på sökväg och på frågesträng.
  { path: SEARCH_PATH_PATTERN, label: "sokresultatsida" },
  { path: /^\//, queryParam: SEARCH_QUERY_PARAM, label: "sokresultatsida" },
];

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function decodedPathOf(url: string): string | null {
  try {
    const path = new URL(url).pathname;

    try {
      return decodeURIComponent(path).toLowerCase();
    } catch {
      return path.toLowerCase();
    }
  } catch {
    return null;
  }
}

/** Frågesträngens parameternamn, gemena. Tom lista när adressen är trasig. */
function queryParamsOf(url: string): string[] {
  try {
    return [...new URL(url).searchParams.keys()].map((name) =>
      name.toLowerCase(),
    );
  } catch {
    return [];
  }
}

/**
 * Etiketten för det mönster adressen träffar, eller null när adressen kan
 * vara en artikel. Etiketten går in i avvisningsorsaken, så att statistiken
 * visar *vilken* sidtyp som stod för bruset.
 */
export function matchNonArticlePage(url: string): string | null {
  const host = hostnameOf(url);
  const path = decodedPathOf(url);

  if (!host || path === null) {
    return null;
  }

  const queryParams = queryParamsOf(url);

  for (const pattern of NON_ARTICLE_PAGE_PATTERNS) {
    const domainMatches =
      !pattern.domain ||
      host === pattern.domain ||
      host.endsWith(`.${pattern.domain}`);

    if (!domainMatches || !pattern.path.test(path)) {
      continue;
    }

    if (
      pattern.queryParam &&
      !queryParams.some((name) => pattern.queryParam!.test(name))
    ) {
      continue;
    }

    return pattern.label;
  }

  return null;
}
