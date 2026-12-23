import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import {
  MIN_SHARED_ENTITIES,
  significantEntities,
} from "@/lib/search/clusterEvents";
import { isSameStory, normalizeUrl } from "@/lib/deliver/contentDedupe";
import { isSameFinancialNotice } from "@/lib/search/financialNotice";

/**
 * Leveransminnet: samma nyhet ska inte mejlas igen.
 *
 * ## Problemet
 *
 * `dedupeByContent` och `clusterByEvent` gör rätt — men bara inom **en**
 * morgons urval. En ny redaktions vinkel på gårdagens nyhet är en ny
 * `NewsItem`-rad i ett nytt leveransfönster, och ser därför ut som en nyhet.
 *
 * ## Lösningen
 *
 *  (a) är samma berättelse enligt `isSameStory` — samma rubrik, nästan samma
 *      rubrik, samma siffror över språkgränsen;
 *  (b) delar minst `MIN_SHARED_ENTITIES` (2) signifikanta entiteter, som är
 *      minst 40 % av den kortare rubrikens entiteter, **och minst ett av de
 *      delade orden är särskiljande** — inte ett börs-, rapport- eller
 *      rubrikmallsord (`MEMORY_GENERIC`, årtal) och inte ett av bolagets
 *      husord (`houseWords`). Har båda rubrikerna tal och delar inget av dem
 *      gäller (b) bara om något delat ord är ett egennamn (`numbersIn`).
 *      Fönstret är minnets 14 dagar;
 *  (c) har samma normaliserade adress; eller
 *  (d) delar en **namngiven motpart** — se `namedEntities` nedan — som inte
 *      är ett husord, och levererades för högst `NAMED_ENTITY_WINDOW_DAYS`
 *      (7) dagar sedan.
 *
 * Flera av de rader som först såg ut som felaktiga undertryckningar var vid
 * närmare granskning samma händelse från en annan källa och fångas
 * fortfarande, med flit: IDEMIA:s EMVCo-certifiering (två pressreleaser),
 * IonQ-valideringen, Orange/Acceleronix-tillkännagivandet och de
 * autogenererade bokslutsnotiserna om Stuvbutiken Bemanning och Vestre
 * Production.
 *
 * ## Det dyra felet
 *
 * Precis som i klustringen är det dyra felet att dölja en nyhet ingen annan
 * rad täcker. Därför:
 *
 *  - bolagets eget namn räknas aldrig som delad entitet (`significantEntities`
 *    tar bort bolagets ord, och `namedEntities` hoppar över dem) — annars
 *    hade allt om ett bolag varit en upprepning;
 *  - belopps- och enhetsord (`värd`, `miljoner`, `kr`, …) och källnamn i
 *    rubrikslutet (`(Finwire News)`) räknas inte: två olika order "värda"
 *    något, eller två olika Finwire-notiser, är inte samma händelse;
 *  - ett ord som stått i tre av bolagets levererade, *olika*, nyheter inom
 *    fönstret (ett husord) bär aldrig ensamt en upprepning;
 *  - ett ensamt delat egennamn räcker bara inom en vecka;
 *  - varje undertryckt rad loggas med regel och den rubrik den liknade, så
 *    att en felaktig undertryckning går att se i efterhand.
 *
 *  - **Matcher** (`looksLikeMatchTitle`): två matchrubriker är samma händelse
 *    bara om de delar resultat, är samma rubrik/adress eller levererades
 *    högst `MATCH_SAME_EVENT_DAYS` (2) dagar isär. Ett delat lagnamn räcker
 *    inte — Skellefteå AIK möter Björklöven och Rögle gång på gång.
 *  - **Riktkurser** (`analystNumbersDiffer`): samma analyshus två
 *    riktkursändringar delar namn och ibland ett tal; hela talföljden måste
 *    vara densamma. Decimaltal räknas som ett tal (`numberSequence`).
 *  - **Mallord**: klubbförkortningar, `intresse`, `global`, `bdr`,
 *    romanska/tyska småord och källhänvisningen "av Investing.com".
 *
 * Kvarstående risk, känd och accepterad: ett ortsnamn eller en produkt som
 * ännu inte hunnit bli husord (färre än tre levererade nyheter) kan via
 * regel (d) få två olika nyheter inom en vecka att se ut som en — till
 * exempel ett vietnamesiskt ortsled ("Thanh" i Thanh Hoa och Thanh Thanh
 * Cong) eller samma person i två olika affärer (Cathie Woods ARK köper och
 * säljer olika aktier varje vecka). Loggraden `upprepning` är vad man läser
 * om det händer.
 *
 * Ren modul utan Prisma, så att ett fristående replay-skript kan köra samma
 * bedömning mot en export med enbart `{companyName, title, url, date}` — se
 * `replayDeliveredMemory`.
 */

const MS_PER_DAY = 86_400_000;

export const DEFAULT_DELIVERED_MEMORY_DAYS = 14;

/** Andel av den kortare rubrikens entiteter som måste delas — se regel (b). */
export const MIN_SHARED_ENTITY_SHARE = 0.4;

/**
 * Regel (d) — ett enda delat egennamn — gäller bara leveranser så här nya.
 */
export const NAMED_ENTITY_WINDOW_DAYS = 7;

/**
 * Ett ord som står i så många av bolagets levererade rubriker inom fönstret
 * är bolagets vokabulär, inte en händelse — se `houseWords`.
 */
export const HOUSE_WORD_MIN_RECORDS = 3;

/**
 * Hur länge raderna sparas utöver fönstret innan städningen tar dem. En
 * vecka, så att en tillfälligt höjd `DELIVERED_MEMORY_DAYS` har något att
 * minnas direkt i stället för att börja från noll.
 */
export const DELIVERED_MEMORY_RETENTION_MARGIN_DAYS = 7;

export function resolveDeliveredMemoryDays(
  raw: string | undefined = process.env.DELIVERED_MEMORY_DAYS,
): number {
  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_DELIVERED_MEMORY_DAYS;
}

/** Äldsta `deliveredAt` som får finnas kvar efter städningen. */
export function deliveredMemoryCutoff(
  now: Date,
  windowDays: number = resolveDeliveredMemoryDays(),
): Date {
  return new Date(
    now.getTime() -
      (windowDays + DELIVERED_MEMORY_RETENTION_MARGIN_DAYS) * MS_PER_DAY,
  );
}

/**
 * Ord som aldrig bär identitet i minnets jämförelse, utöver klustringens egna
 * stoppord.
 *
 * Källnamn och nyhetsbyråord: Finwire, MFN och Cision skriver om samma bolag
 * varje vecka, och deras namn står ofta i rubriken.
 */
const MEMORY_STOP_WORDS = new Set([
  // belopp och enheter
  "värd", "värt", "värde", "worth", "valued", "kr", "sek", "msek", "mkr",
  "mdkr", "mln", "mn", "miljon", "miljoner", "miljard", "miljarder",
  "million", "millions", "billion", "billions", "kronor", "euro",
  "eur", "usd", "per", "år", "year", "procent", "percent",
  // källor och byråer
  "finwire", "news", "mfn", "cision", "tt", "reuters", "pressmeddelande",
  "press", "release", "nyheter",
  "investing", "com",
  // utfyllnad som klustringens lista saknar
  "ny", "nya", "nytt", "new", "får", "tar", "kan", "ska", "också",
  "da", "do", "dos", "das", "di", "del", "della", "el", "la", "le", "les",
  "des", "du", "il", "et", "und", "der", "die", "von", "zu", "im", "um",
  "auf",
]);

/**
 * Översättningar mellan svenska och engelska, och ett fåtal nära synonymer.
 *
 * Klustringens alias är böjningar och inte synonymer, med flit: inom 48
 * timmar ska två olika händelser hållas isär. Minnet möter ett annat problem
 * — samma händelse rapporterad på två språk med veckors mellanrum — och
 * listan här är därför översättningar. Cell Impact-exemplet: *"evaluate …
 * titanium"*, *"utvärderar … titan"* och *"test … titanium"* är samma
 * utvärdering. `test` → `evaluate` är den enda rena synonymen, och den räcker
 * inte ensam: en andra delad entitet krävs fortfarande.
 */
const MEMORY_ALIASES = new Map<string, string>([
  ["titan", "titanium"],
  ["utvärderar", "evaluate"],
  ["utvärdera", "evaluate"],
  ["utvärdering", "evaluate"],
  ["utvärderingen", "evaluate"],
  ["evaluates", "evaluate"],
  ["evaluating", "evaluate"],
  ["evaluation", "evaluate"],
  ["test", "evaluate"],
  ["tests", "evaluate"],
  ["testing", "evaluate"],
  ["testar", "evaluate"],
  ["testa", "evaluate"],
  ["tillämpningar", "applications"],
  ["tillämpning", "applications"],
  ["application", "applications"],
  ["transportavtalet", "transportavtal"],
  ["ordern", "order"],
  ["orders", "order"],
  ["avtalet", "avtal"],
  ["agreement", "avtal"],
  ["planerar", "plans"],
  ["planning", "plans"],
]);

/**
 * Egennamn som är för vanliga för att peka ut en motpart: månader,
 * veckodagar, länder och nationaliteter. "Cell Impact signs Japanese customer"
 * och "Cell Impact to test Japanese titanium" är inte samma nyhet bara för
 * att båda är japanska.
 */
const NAMED_EXCLUDED = new Set([
  "januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti",
  "september", "oktober", "november", "december", "january", "february",
  "march", "june", "july", "august", "october", "måndag", "tisdag", "onsdag",
  "torsdag", "fredag", "lördag", "söndag", "monday", "tuesday", "wednesday",
  "thursday", "friday", "saturday", "sunday", "sverige", "sweden", "swedish",
  "norge", "norway", "norwegian", "danmark", "denmark", "danish", "finland",
  "finnish", "europa", "europe", "european", "japan", "japanese", "kina",
  "china", "chinese", "tyskland", "germany", "german", "india", "indien",
  "indian", "stockholm", "göteborg", "malmö", "london", "newyork",
  "group", "holding", "börsen", "nasdaq", "first", "north",
]);

/**
 * Källnamnet i rubrikslutet, "(Finwire News)" eller "[MFN]". Tas bort före
 * jämförelsen; det säger vem som skrev, inte vad som hände.
 */
function stripSourceSuffix(title: string): string {
  return title
    .replace(/\s*[([][^()[\]]{1,40}[)\]]\s*$/u, "")
    .replace(/\s+[-–|]\s+[^-–|]{1,30}$/u, "")
    .trim();
}

function canonicalizeMemoryWord(word: string): string {
  return MEMORY_ALIASES.get(word) ?? word;
}

/**
 * Ord som får räknas till regel (b):s två delade entiteter men aldrig ensamma
 * bär den — de är **inte särskiljande**.
 *
 * Orden är inte stoppord: delar två rubriker `riktkursen` **och** analyshusets
 * namn är det samma analys, och då ska `riktkursen` få räknas. Listan tar
 * bort ordens rätt att ensamma bära en upprepning, inte orden.
 *
 * Årtal ("2026", "2024") är generiska av samma skäl — se `isGenericWord`.
 */
const MEMORY_GENERIC = new Set([
  // analys och börs
  "riktkurs", "riktkursen", "kursmål", "köp", "sälj", "behåll", "öka",
  "minska", "neutral", "rekommendation", "rekommendationen", "upprepar",
  "sänker", "höjer", "sänks", "höjs", "analys", "analytiker", "aktie",
  "aktien", "aktier", "aktiens", "börsen", "buy", "sell", "hold",
  "overweight", "underweight", "outperform", "underperform", "reiterates",
  "raises", "lowers", "cuts", "target", "price", "rating", "share", "shares",
  "stock", "stake",
  // rapporter och siffror
  "rapport", "rapporten", "delårsrapport", "delårsrapporten",
  "kvartalsrapport", "bokslutskommuniké", "årsredovisning", "kvartal",
  "kvartalet", "första", "andra", "tredje", "fjärde", "quarter", "quarterly",
  "first", "second", "third", "fourth", "q1", "q2", "q3", "q4", "results",
  "report", "inbjudan", "presentation", "invitation", "webcast",
  "omsättning", "omsättningen", "intäkter", "intäkterna", "revenue", "sales",
  "resultat", "resultatet", "rörelseresultat", "vinst", "vinsten",
  "förlust", "profit", "loss", "ökade", "ökar", "ökning", "ökningen",
  "minskade", "minskar", "increased", "decreased", "fjol",
  // roller, källhänvisningar och rubrikmallar
  "vd", "ceo", "cfo", "ordförande", "styrelse", "styrelsen", "board",
  "startar", "uppdaterad", "statistik", "källor", "uppgifter", "sources",
  "reportedly", "ipo", "börsnotering", "launch", "ai", "jag", "vi", "we",
  "åring", "besked", "beskedet",
  // priser — bilsajternas "priser från … VND" var en egen rubrikgenre
  "pris", "priser", "priset", "prislista", "rabatt", "rabatter", "vnd",
  // matchrapporter
  "seger", "segern", "vann", "förlust", "målfest", "match", "matchen",
  "följ", "odds", "stream", "speltips", "upp", "topp",
  "aik", "ifk", "bk", "hc", "if", "ik", "fc", "ff", "gif", "sk",
  "intresse", "intresset", "interest",
  "global", "bdr",
  // månader: "ökade … procent i september" är varje fonds månadsrapport
  "januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti",
  "september", "oktober", "november", "december", "january", "february",
  "march", "june", "july", "august", "october",
]);

const YEAR = /^(19|20)\d\d$/u;
/** Åldersklass i lagnamn: "U16", "J18". Laget, inte händelsen. */
const AGE_CLASS = /^[uj]\d\d$/u;

function isGenericWord(word: string): boolean {
  return MEMORY_GENERIC.has(word) || YEAR.test(word) || AGE_CLASS.test(word);
}

/**
 * Talen i en rubrik, utom årtal: "75 kronor (85)" ger `75` och `85`.
 *
 * Används som spärr i regel (b): har båda rubrikerna tal och delar inget av
 * dem är det i granskningens material nästan alltid två olika händelser av
 * samma slag — två analyshus riktkurser, två fonders månadsavkastning, två
 * husförsäljningar i samma kommun ("79 kvadratmeter … sålt" mot "117
 * kvadratmeter … köpt för 820 000 kronor"). Samma nyhet på två språk behåller
 * sina tal ("0,88 procent" / "0,88 %").
 */
function numbersIn(title: string): Set<string> {
  return new Set(numberSequence(title));
}

/**
 * Talen i rubrikens ordning, med decimaltal som **ett** tal och decimalkomma
 * normaliserat till punkt: "2,91 procent" och "2.91 percent" ger båda
 * `2.91`.
 */
function numberSequence(title: string): string[] {
  return (stripSourceSuffix(title).match(/\d+(?:[.,]\d+)?/gu) ?? [])
    .map((number) => number.replace(",", "."))
    .filter((number) => !YEAR.test(number));
}

/**
 * Analysrubriker: riktkurs, kursmål, price target. Se `analystNumbersDiffer`.
 */
const ANALYST_TARGET = /riktkurs|kursmål|kursziel|price target|target price/iu;

/**
 * Sant när minst en av rubrikerna är en riktkursändring och talföljderna
 * skiljer sig.
 */
function analystNumbersDiffer(left: string, right: string): boolean {
  if (!ANALYST_TARGET.test(left) && !ANALYST_TARGET.test(right)) {
    return false;
  }

  const leftNumbers = numberSequence(left);
  const rightNumbers = numberSequence(right);

  return (
    leftNumbers.length > 0 &&
    rightNumbers.length > 0 &&
    leftNumbers.join(" ") !== rightNumbers.join(" ")
  );
}

/** Regel (d) och (b) för matchrapporter — se `looksLikeMatchTitle`. */
export const MATCH_SAME_EVENT_DAYS = 2;

/**
 * Resultat som "3–2", "4 – 3" eller "6-7". Inte del av ett längre tal, ett
 * datum ("31/10"), en åldersklass ("U18 – 3-0" ger bara `3-0`) eller en
 * procentsats.
 */
const MATCH_SCORE =
  /(?<![\p{L}\p{N}.,:/])(\d{1,2})\s*[–—-]\s*(\d{1,2})(?![\p{L}\p{N}.,:/%])/gu;

/** Matchord som hela ord. `vinner` saknas med flit — "vinner upphandlingen". */
const MATCH_WORDS = new Set([
  "match", "matchen", "matcher", "matchens", "möter", "möts", "mötet",
  "besegrade", "besegrar", "föll", "förlorade", "förlorar", "segrade",
  "segrar", "vann", "kryss", "kryssade", "derby", "derbyt", "straffar",
  "övertid", "speltips", "odds", "stream", "tabell", "tabellen", "gästar",
  "avgjorde", "toppmötet", "hemmaplan", "bortaplan", "periodsiffror",
]);

/** Matchord som sammansättningsled: "arbetsseger", "kvartsfinalen". */
const MATCH_WORD_ENDINGS = [
  "seger", "segern", "förlust", "förlusten", "match", "matchen", "derby",
  "derbyt", "final", "finalen", "finaler", "finalerna",
];

/** Matchord som förled: "segersviten", "kryssade". */
const MATCH_WORD_STARTS = ["segersvit", "kryss"];

/**
 * Affärsord som gör att en rubrik aldrig räknas som matchrapport, även om den
 * har `förlust` eller ett tal med bindestreck. Förled, gement.
 */
const MATCH_BUSINESS_VETO = [
  "avtal", "order", "upphandl", "förvärv", "köper", "varsl", "varsel",
  "miljon", "miljard", "kronor", "mkr", "msek", "rapport", "kvartal",
  "omsättning", "rörelseresultat", "aktie", "konkurs", "investera",
  "investering", "nyemission", "procent", "contract", "deal", "acquisition",
  "revenue", "profit",
];

/** Klubbförkortning eller åldersklass i den oskalade rubriken. */
const CLUB_OR_AGE_CLASS =
  /(?<![\p{L}\p{N}])(AIK|BK|FC|FF|GIF|HC|IF|IFK|IK|IS|SK|[UJ]\d\d)(?![\p{L}\p{N}])/u;

/**
 * Sant när rubriken ser ut som en matchrapport eller matchnotis: ett
 * resultat, ett matchord, eller `mot` tillsammans med en klubbförkortning
 * eller åldersklass — och inget affärsord.
 */
export function looksLikeMatchTitle(title: string): boolean {
  const stripped = stripSourceSuffix(title);
  const words = stripped
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);

  if (
    words.some((word) =>
      MATCH_BUSINESS_VETO.some((stem) => word.startsWith(stem)),
    )
  ) {
    return false;
  }

  if (matchScores(stripped).size > 0) {
    return true;
  }

  if (
    words.some(
      (word) =>
        MATCH_WORDS.has(word) ||
        MATCH_WORD_ENDINGS.some((ending) => word.endsWith(ending)) ||
        MATCH_WORD_STARTS.some((start) => word.startsWith(start)),
    )
  ) {
    return true;
  }

  return words.includes("mot") && CLUB_OR_AGE_CLASS.test(stripped);
}

/** Resultaten i en rubrik, sorterade per par: "3–0" och "0-3" ger `0-3`. */
function matchScores(title: string): Set<string> {
  const scores = new Set<string>();

  for (const match of title.matchAll(MATCH_SCORE)) {
    const [low, high] = [Number(match[1]), Number(match[2])].sort(
      (a, b) => a - b,
    );
    scores.add(`${low}-${high}`);
  }

  return scores;
}

/**
 * Sant när två matchrubriker **inte** kan vara samma match: båda ser ut som
 * matchrapporter, leveranserna ligger mer än `MATCH_SAME_EVENT_DAYS` isär och
 * rubrikerna delar inget resultat.
 *
 * Gäller bara regel (b) och (d). Samma adress och samma berättelse
 * (`isSameStory`) fångar fortfarande samma referat från två källor.
 */
function differentMatches(
  candidateTitle: string,
  record: DeliveredRecord,
  now: Date,
): boolean {
  if (!looksLikeMatchTitle(candidateTitle) || !looksLikeMatchTitle(record.title)) {
    return false;
  }

  if (now.getTime() - record.deliveredAt.getTime() <= MATCH_SAME_EVENT_DAYS * MS_PER_DAY) {
    return false;
  }

  const candidateScores = matchScores(stripSourceSuffix(candidateTitle));
  const recordScores = matchScores(stripSourceSuffix(record.title));

  return ![...candidateScores].some((score) => recordScores.has(score));
}

/**
 * Som `differentMatches`, men bara när **båda** rubrikerna har ett resultat
 * och resultaten skiljer sig. Det enda som får gå före `isSameStory`.
 */
function scoresProveDifferentMatches(
  candidateTitle: string,
  record: DeliveredRecord,
  now: Date,
): boolean {
  return (
    matchScores(stripSourceSuffix(candidateTitle)).size > 0 &&
    matchScores(stripSourceSuffix(record.title)).size > 0 &&
    differentMatches(candidateTitle, record, now)
  );
}

/**
 * Bolagsformer som inte är en del av det namn redaktionerna skriver.
 */
const LEGAL_SUFFIXES = new Set([
  "ab", "publ", "aktiebolag", "asa", "as", "oy", "oyj", "ltd", "inc", "plc",
  "gmbh", "ag", "sa", "llc",
]);

function companyVariants(companyName: string): Set<string> {
  const tokens = companyName
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((token) => token.length > 0 && !LEGAL_SUFFIXES.has(token));
  const variants = new Set<string>();

  for (const token of tokens) {
    if (token.length < 4) {
      continue;
    }

    variants.add(`${token}s`);

    if (token.endsWith("s")) {
      variants.add(token.slice(0, -1));
    }
  }

  for (let index = 0; index + 1 < tokens.length; index += 1) {
    variants.add(tokens[index] + tokens[index + 1]);
  }

  return variants;
}

/**
 * Bolagets **husord**: entiteter som står i minst `HOUSE_WORD_MIN_RECORDS`
 * av bolagets levererade rubriker inom fönstret.
 *
 * Måttet är självbegränsande åt rätt håll: en riktig upprepning levereras
 * inte, och kan därför inte göra sina egna ord till husord. Det enda sättet
 * att få ett husord är att tre olika nyheter faktiskt gått fram med det.
 */
function houseWords(entitySets: readonly Set<string>[]): Set<string> {
  const counts = new Map<string, number>();

  for (const entities of entitySets) {
    for (const word of entities) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }

  return new Set(
    [...counts]
      .filter(([, count]) => count >= HOUSE_WORD_MIN_RECORDS)
      .map(([word]) => word),
  );
}

function removeOwnCompounds(text: string, companyName: string): string {
  const companyTokens = new Set(
    companyName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter(Boolean),
  );

  return text
    .split(/\s+/)
    .filter(
      (word) =>
        !(
          word.includes("-") &&
          word
            .toLowerCase()
            .split("-")
            .some((part) => companyTokens.has(part.replace(/[^\p{L}\p{N}]/gu, "")))
        ),
    )
    .join(" ");
}

/**
 * Klustringens entiteter, med minnets översättningar och stoppord pålagda.
 * Bolagsnamnets ord tar `significantEntities` bort; deras genitiv- och
 * hopskrivna former tar `companyVariants` bort här.
 */
export function memoryEntities(title: string, companyName: string): Set<string> {
  const base = significantEntities(
    removeOwnCompounds(stripSourceSuffix(title), companyName),
    companyName,
  );
  const variants = companyVariants(companyName);
  const result = new Set<string>();

  for (const word of base) {
    const canonical = canonicalizeMemoryWord(word);

    if (!MEMORY_STOP_WORDS.has(canonical) && !variants.has(word)) {
      result.add(canonical);
    }
  }

  return result;
}

const LETTER = /\p{L}/u;
const UPPER = /\p{Lu}/u;

/**
 * Egennamnen i en rubrik: ord med versal som inte står först och inte är en
 * del av bolagsnamnet.
 *
 * Två slags rubriker säger ingenting om vad som är namn, och ger därför
 * inga egennamn alls:
 */
export function namedEntities(title: string, companyName: string): Set<string> {
  const stripped = stripSourceSuffix(title);
  const letters = [...stripped].filter((char) => LETTER.test(char));
  const upper = letters.filter((char) => UPPER.test(char));

  if (letters.length === 0 || upper.length / letters.length > 0.6) {
    return new Set();
  }

  const companyTokens = new Set(
    companyName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter(Boolean),
  );

  const withoutOwnCompounds = removeOwnCompounds(stripped, companyName);

  const tokens = withoutOwnCompounds
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .slice(1)
    .filter((token) => !companyTokens.has(token.toLowerCase()));

  const long = tokens.filter((token) => token.length >= 4);
  const capitalized = long.filter((token) => UPPER.test(token[0]));

  if (long.length > 0 && capitalized.length / long.length > 0.5) {
    return new Set();
  }

  const entities = memoryEntities(title, companyName);
  const named = new Set<string>();

  for (const token of capitalized) {
    const word = canonicalizeMemoryWord(token.toLowerCase());

    if (!NAMED_EXCLUDED.has(word) && entities.has(word)) {
      named.add(word);
    }
  }

  return named;
}

function sameCompany(left: string, right: string): boolean {
  const leftKey = companyMatchKey(left);
  const rightKey = companyMatchKey(right);

  if (leftKey.length > 0 && rightKey.length > 0) {
    return leftKey === rightKey;
  }

  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export interface MemoryCandidate {
  companyName: string;
  title: string;
  url: string;
  /** Ingressen, när den finns — `isSameStory` jämför även den. */
  snippet?: string | null;
  /**
   * Publiceringen, när den finns. Bokslutsregeln (`same-report`) jämför den
   * med när den tidigare skrivningen levererades; saknas den används
   * morgonens tid.
   */
  publishedAt?: Date | null;
}

export interface DeliveredRecord {
  companyName: string;
  title: string;
  url: string;
  deliveredAt: Date;
  /** `companyMatchKey(companyName)`, när den redan är uträknad (databasraden). */
  companyKey?: string;
}

export type RepeatRule =
  | "same-url"
  | "same-story"
  | "same-report"
  | "shared-entities"
  | "named-entity";

export interface DeliveredMatch {
  rule: RepeatRule;
  record: DeliveredRecord;
  /** De delade orden för regel (b) och (d), till loggen. */
  shared: string[];
}

/**
 * Den första tidigare levererade raden kandidaten är en upprepning av, eller
 * null. Regelordningen är billigast-och-säkrast först: adress, berättelse,
 * entiteter, egennamn.
 */
export function findDeliveredMatch(
  candidate: MemoryCandidate,
  delivered: readonly DeliveredRecord[],
  now: Date,
  windowDays: number = resolveDeliveredMemoryDays(),
): DeliveredMatch | null {
  const oldest = now.getTime() - windowDays * MS_PER_DAY;
  const candidateKey = companyMatchKey(candidate.companyName);

  const relevant = delivered.filter((record) => {
    if (record.deliveredAt.getTime() < oldest) {
      return false;
    }

    if (record.companyKey && candidateKey.length > 0) {
      return record.companyKey === candidateKey;
    }

    return sameCompany(record.companyName, candidate.companyName);
  });

  if (relevant.length === 0) {
    return null;
  }

  const candidateUrl = normalizeUrl(candidate.url);

  for (const record of relevant) {
    if (normalizeUrl(record.url) === candidateUrl) {
      return { rule: "same-url", record, shared: [] };
    }
  }

  for (const record of relevant) {
    if (scoresProveDifferentMatches(candidate.title, record, now)) {
      continue;
    }

    if (
      isSameStory(
        { title: candidate.title, snippet: candidate.snippet ?? null },
        { title: record.title, snippet: null },
      )
    ) {
      return { rule: "same-story", record, shared: [] };
    }

    if (
      isSameFinancialNotice(
        {
          title: candidate.title,
          companyName: candidate.companyName,
          publishedAt: candidate.publishedAt ?? now,
        },
        {
          title: record.title,
          companyName: record.companyName,
          publishedAt: record.deliveredAt,
        },
      )
    ) {
      return { rule: "same-report", record, shared: [] };
    }
  }

  const candidateEntities = memoryEntities(candidate.title, candidate.companyName);
  const candidateNamed = namedEntities(candidate.title, candidate.companyName);
  const candidateNumbers = numbersIn(candidate.title);
  const recordEntitySets = relevant.map((record) =>
    memoryEntities(record.title, record.companyName),
  );
  const house = houseWords(recordEntitySets);
  const distinctive = (word: string) => !isGenericWord(word) && !house.has(word);
  const namedOldest =
    now.getTime() - Math.min(windowDays, NAMED_ENTITY_WINDOW_DAYS) * MS_PER_DAY;

  let namedMatch: DeliveredMatch | null = null;

  for (const [index, record] of relevant.entries()) {
    if (
      differentMatches(candidate.title, record, now) ||
      analystNumbersDiffer(candidate.title, record.title)
    ) {
      continue;
    }

    const recordEntities = recordEntitySets[index];
    const shared = [...candidateEntities].filter((word) =>
      recordEntities.has(word),
    );

    const smaller = Math.min(candidateEntities.size, recordEntities.size);

    if (
      shared.length >= MIN_SHARED_ENTITIES &&
      shared.length >= smaller * MIN_SHARED_ENTITY_SHARE &&
      shared.some(distinctive)
    ) {
      const recordNamed = namedEntities(record.title, record.companyName);
      const sharesName = shared.some(
        (word) => candidateNamed.has(word) || recordNamed.has(word),
      );

      if (sharesName || !numbersDisagree(candidateNumbers, numbersIn(record.title))) {
        return { rule: "shared-entities", record, shared };
      }
    }

    // Regel (d): ett delat egennamn, men bara ett som inte är bolagets husord
    // och bara inom `NAMED_ENTITY_WINDOW_DAYS`.
    if (
      namedMatch === null &&
      shared.length > 0 &&
      record.deliveredAt.getTime() >= namedOldest
    ) {
      const recordNamed = namedEntities(record.title, record.companyName);
      const named = shared.filter(
        (word) =>
          (candidateNamed.has(word) || recordNamed.has(word)) &&
          distinctive(word),
      );

      if (named.length > 0) {
        namedMatch = { rule: "named-entity", record, shared: named };
      }
    }
  }

  return namedMatch;
}

function numbersDisagree(left: Set<string>, right: Set<string>): boolean {
  return (
    left.size > 0 &&
    right.size > 0 &&
    ![...left].some((number) => right.has(number))
  );
}

export interface RepeatVerdict<T> {
  item: T;
  match: DeliveredMatch;
}

/**
 * Delar morgonens kandidater i färska och upprepningar.
 *
 * Kandidaterna jämförs bara mot *tidigare levererade* rader, aldrig mot
 * varandra — två nya rader om samma händelse samma morgon är dedupens och
 * klustringens sak, och de slår ihop dem till en rad i stället för att tysta
 * båda.
 */
export function splitByDeliveredMemory<T extends MemoryCandidate>(
  candidates: readonly T[],
  delivered: readonly DeliveredRecord[],
  now: Date,
  windowDays: number = resolveDeliveredMemoryDays(),
): { fresh: T[]; repeats: RepeatVerdict<T>[] } {
  const fresh: T[] = [];
  const repeats: RepeatVerdict<T>[] = [];

  if (delivered.length === 0) {
    return { fresh: [...candidates], repeats };
  }

  for (const item of candidates) {
    const match = findDeliveredMatch(item, delivered, now, windowDays);

    if (match) {
      repeats.push({ item, match });
    } else {
      fresh.push(item);
    }
  }

  return { fresh, repeats };
}

export interface ReplayItem {
  companyName: string;
  title: string;
  url: string;
  publishedAt?: Date | string | null;
  date?: Date | string | null;
}

export interface ReplayVerdict {
  item: ReplayItem;
  at: Date | null;
  repeat: boolean;
  rule: RepeatRule | null;
  matchedTitle: string | null;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (value == null) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Spelar upp en lista rader som om de mejlats i tidsordning, för ett
 * fristående replay-skript mot en export av gamla morgonmejl.
 *
 * Varje rad som inte är en upprepning räknas som levererad vid sin egen tid
 * och blir minne för raderna efter den. Rader utan tid hamnar sist och
 * jämförs mot allt. Skillnad mot driften: här jämförs även rader från samma
 * morgon med varandra, eftersom exporten inte vet vad dedupen redan slagit
 * ihop.
 */
export function replayDeliveredMemory(
  items: readonly ReplayItem[],
  windowDays: number = resolveDeliveredMemoryDays(),
): ReplayVerdict[] {
  const ordered = items
    .map((item) => ({ item, at: toDate(item.date ?? item.publishedAt) }))
    .sort(
      (a, b) =>
        (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity),
    );

  const delivered: DeliveredRecord[] = [];
  const verdicts: ReplayVerdict[] = [];
  let latest: Date | null = null;

  for (const { item, at } of ordered) {
    // En rad utan tid jämförs som om den kom samtidigt som den senaste
    // daterade — annars hade fönstret räknats från en påhittad tidpunkt.
    const now = at ?? latest ?? new Date();
    latest = at ?? latest;
    // `publishedAt` kan vara en sträng i en export; regeln vill ha datumet.
    const match = findDeliveredMatch(
      { ...item, publishedAt: at },
      delivered,
      now,
      windowDays,
    );

    verdicts.push({
      item,
      at,
      repeat: match !== null,
      rule: match?.rule ?? null,
      matchedTitle: match?.record.title ?? null,
    });

    if (!match) {
      delivered.push({
        companyName: item.companyName,
        title: item.title,
        url: item.url,
        deliveredAt: now,
      });
    }
  }

  return verdicts;
}
