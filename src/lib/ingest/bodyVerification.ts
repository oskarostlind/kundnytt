import * as cheerio from "cheerio";
import { resolveArticleSnippet } from "@/lib/email/articlePresentation";
import {
  significantNameTokens,
  splitCompanyName,
  stripLegalSuffix,
} from "@/lib/search/companyQuery";
import { classifyMaterialEvent } from "@/lib/search/materialEvent";
import { isSwedishCommonWord } from "@/lib/search/ordinaryWordName";
import {
  hasGenericOnlyName,
  hasWeakNameEvidence,
  isConfidentlyEnglish,
  isConfidentlyForeign,
  mayBeNordicText,
  mentionsOnlyAsSurname,
  namesFullBrand,
  stripPublisherMentions,
} from "@/lib/search/relevance";

/**
 * Två vägar till ett belägg, i den ordningen:
 *
 *  1. **Artikeltexten.** Står hela varumärket i brödtexten (eller i sidans
 *     egna meta-ingress) är raden verifierad — samma namnregler som filtret.
 *  2. **Ortsreserven.** Går sidan inte att läsa — betalvägg, robotspärr eller
 *     Google Nyheters krypterade länk — räcker det att rubriken nämner
 *     bolagets egen ort ("Hudikföretag", "Lidköpingskontor"). Sökträffen kom
 *     från en fråga på bolagsnamnet; orten är det andra, oberoende indiciet.
 *
 * Läst sida där namnet saknas betyder *ingen ändring*: då har vi ett belägg
 * åt andra hållet, och ortsreserven får inte köra över det.
 *
 * Modulen är ren — hämtning och databas ligger i `verifyArticleBodies.ts`.
 */

export const BODY_VERDICTS = ["NAMED", "TOWN", "UNREADABLE", "ABSENT"] as const;

/**
 * `NAMED` — namnet står i artikeltexten (lyft).
 * `TOWN` — sidan oläsbar, rubriken nämner bolagets ort (lyft).
 * `UNREADABLE` — sidan oläsbar och ingen ort i rubriken (ingen ändring).
 * `ABSENT` — sidan läst, namnet saknas (ingen ändring).
 */
export type BodyVerdict = (typeof BODY_VERDICTS)[number];

/** Domar som betyder att raden lyfts till `confident`. */
export const LIFTING_VERDICTS: readonly BodyVerdict[] = ["NAMED", "TOWN"];

export function isLiftingVerdict(value: string | null | undefined): boolean {
  return value === "NAMED" || value === "TOWN";
}

// --- Kandidaturval ---------------------------------------------------------

export function hasEvidenceFreeName(companyName: string): boolean {
  if (hasGenericOnlyName(companyName)) {
    return true;
  }

  const tokens = significantNameTokens(splitCompanyName(companyName).brand);

  return tokens.length > 0 && tokens.every((token) => isSwedishCommonWord(token));
}

export interface BodyCheckRow {
  title: string;
  snippet: string | null;
  url: string;
  confident: boolean;
}

/**
 * Nedläggning som rubrikhändelse — bara för kandidaturvalet här.
 */
const CLOSURE_HEADLINE =
  /(?<![\p{L}])(stänger|stängs|stängas|nedläggning\p{L}*|läggs\s+ne[dr]|lägger\s+ne[dr]|läggas\s+ne[dr])(?![\p{L}])/iu;

export function headlineHasMaterialEvent(text: string): boolean {
  return classifyMaterialEvent(text).isMaterial || CLOSURE_HEADLINE.test(text);
}

/**
 * Sant när raden är värd att verifiera mot artikeltexten.
 */
export function needsBodyVerification(
  row: BodyCheckRow,
  companyName: string,
): boolean {
  if (row.confident) {
    return false;
  }

  if (significantNameTokens(companyName).length === 0) {
    return false;
  }

  if (hasEvidenceFreeName(companyName)) {
    return false;
  }

  const snippet = row.snippet ?? "";
  const text = `${row.title} ${snippet}`;

  if (
    isConfidentlyForeign(text, row.url) ||
    isConfidentlyEnglish(text) ||
    !mayBeNordicText(text, { umlautsCount: true })
  ) {
    return false;
  }

  if (!headlineHasMaterialEvent(text)) {
    return false;
  }

  return !namesFullBrand(row.title, companyName) && !namesFullBrand(snippet, companyName);
}

export interface BodyCandidateInput extends BodyCheckRow {
  id: string;
  subjectId: string;
}

/**
 * Väljer kandidaterna under taken: högst `perSubject` per bolag och
 * `perWave` totalt. Raderna förväntas komma nyast först; turordningen mellan
 * bolagen är rundgång, så att ett bolag med tio namnlösa rubriker inte äter
 * hela vågens budget.
 */
export function planBodyCandidates<T extends BodyCandidateInput>(
  rows: readonly T[],
  nameBySubject: ReadonlyMap<string, string>,
  { perSubject, perWave }: { perSubject: number; perWave: number },
): T[] {
  const bySubject = new Map<string, T[]>();

  for (const row of rows) {
    const name = nameBySubject.get(row.subjectId);

    if (!name || !needsBodyVerification(row, name)) {
      continue;
    }

    const list = bySubject.get(row.subjectId) ?? [];

    if (list.length < perSubject) {
      list.push(row);
      bySubject.set(row.subjectId, list);
    }
  }

  const queues = [...bySubject.values()];
  const picked: T[] = [];

  for (let round = 0; picked.length < perWave; round += 1) {
    let tookAny = false;

    for (const queue of queues) {
      if (round < queue.length && picked.length < perWave) {
        picked.push(queue[round]);
        tookAny = true;
      }
    }

    if (!tookAny) {
      break;
    }
  }

  return picked;
}

// --- Taken -------------------------------------------------------------------

export interface BodyCheckLimits {
  /** Kandidater per våg. 0 stänger av steget. */
  perWave: number;
  perSubject: number;
  concurrency: number;
  timeoutMs: number;
  /** Hämta även Google Nyheters länkar — se `isGoogleNewsUrl`. */
  followGoogle: boolean;
}

function intFrom(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }

  const parsed = Number(raw);

  if (!Number.isFinite(parsed) || parsed < min) {
    return fallback;
  }

  return Math.min(Math.floor(parsed), max);
}

/**
 * Taken, env-styrbara. Förvalen är satta mot vågens tidsbudget: 30 hämtningar
 * fyra åt gången med 4 s timeout är i värsta fall ~32 s, och steget slutar
 * dessutom frivilligt när vågens klocka tar slut (se `verifyArticleBodies`).
 * `BODY_CHECK_PER_WAVE=0` stänger av steget helt.
 */
export function resolveBodyCheckLimits(
  env: Record<string, string | undefined> = process.env,
): BodyCheckLimits {
  return {
    perWave: intFrom(env.BODY_CHECK_PER_WAVE, 30, 0, 200),
    perSubject: intFrom(env.BODY_CHECK_PER_SUBJECT, 3, 1, 20),
    concurrency: intFrom(env.BODY_CHECK_CONCURRENCY, 4, 1, 10),
    timeoutMs: intFrom(env.BODY_CHECK_TIMEOUT_MS, 4_000, 500, 10_000),
    followGoogle: env.BODY_CHECK_FOLLOW_GOOGLE === "1",
  };
}

// --- Artikeltexten -----------------------------------------------------------

/** Tak på inläst storlek. Huvudet och ingressen ryms nästan alltid långt före. */
export const MAX_BODY_BYTES = 300_000;

/** Antal stycken brödtext som läses — ingressen och lite till, inte artikeln. */
const MAX_PARAGRAPHS = 8;

/** Kortare stycken än så är bildtexter, bylines och knappar. */
const MIN_PARAGRAPH_CHARS = 40;

export interface ArticleEvidence {
  ogTitle: string | null;
  ogDescription: string | null;
  metaDescription: string | null;
  title: string | null;
  /** Publicistens namn ur `og:site_name` — strippas innan namnet prövas. */
  siteName: string | null;
  paragraphs: string[];
  /** Sidan säger själv att innehållet är låst. */
  paywalled: boolean;
}

function clean(value: string | undefined | null): string | null {
  const normalized = value?.replace(/\s+/g, " ").trim();
  return normalized ? normalized : null;
}

/**
 * Betalväggens egna markörer: schema.org `isAccessibleForFree: false` och
 * `content_tier`-metan. Bara det sidan själv deklarerar — att gissa betalvägg
 * ur klassnamn är att gissa.
 */
const PAYWALL_JSONLD = /"isAccessibleForFree"\s*:\s*(false|"false")/i;

/**
 * Plockar det som säger vad artikeln handlar om: Open Graph, meta-ingress,
 * `<title>` och de första styckena brödtext.
 */
export function extractArticleEvidence(html: string): ArticleEvidence {
  const capped = html.length > MAX_BODY_BYTES ? html.slice(0, MAX_BODY_BYTES) : html;
  const $ = cheerio.load(capped);

  const meta = (key: string): string | null =>
    clean(
      $(`meta[property="${key}"]`).attr("content") ??
        $(`meta[name="${key}"]`).attr("content"),
    );

  const contentTier = meta("article:content_tier")?.toLowerCase();
  const paywalled =
    PAYWALL_JSONLD.test(capped) ||
    contentTier === "locked" ||
    contentTier === "metered";

  const title = clean($("title").first().text());

  $("script, style, noscript, template, header, footer, nav, aside, form, iframe").remove();
  $('[role="navigation"], [role="contentinfo"], [role="banner"], [role="complementary"]').remove();

  // Artikelelementet först; finns inget sådant tas sidans stycken i ordning.
  const scope = $("article").length > 0 ? $("article").first() : $("main").length > 0 ? $("main").first() : $("body");
  const paragraphs: string[] = [];

  for (const element of scope.find("p").toArray()) {
    const text = clean($(element).text());

    if (text && text.length >= MIN_PARAGRAPH_CHARS) {
      paragraphs.push(text);
    }

    if (paragraphs.length >= MAX_PARAGRAPHS) {
      break;
    }
  }

  return {
    ogTitle: meta("og:title"),
    ogDescription: meta("og:description"),
    metaDescription: meta("description"),
    title,
    siteName: meta("og:site_name"),
    paragraphs,
    paywalled,
  };
}

/** Under så här mycket text har sidan inte gått att läsa, oavsett statuskod. */
const MIN_READABLE_CHARS = 120;

/**
 * Sant när sidan bär text nog att döma på. En JavaScript-app, en
 * samtyckesvägg eller en tom mall ger HTTP 200 och ingenting att läsa — och
 * att döma `ABSENT` på en sådan sida hade stängt ortsreserven på falska
 * grunder.
 */
export function isReadableEvidence(evidence: ArticleEvidence): boolean {
  const total = [
    evidence.ogDescription,
    evidence.metaDescription,
    ...evidence.paragraphs,
  ]
    .filter(Boolean)
    .join(" ").length;

  return total >= MIN_READABLE_CHARS;
}

const ESCAPE = /[.*+?^${}()|[\]\\]/g;

function mentionsAsProperNoun(text: string, companyName: string): boolean {
  const { brand } = splitCompanyName(companyName);
  const tokens = significantNameTokens(brand);

  if (tokens.length === 0) {
    return false;
  }

  const phrase = tokens
    .map((token) => token.replace(ESCAPE, "\\$&"))
    .join("[^\\p{L}\\p{N}]+");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${phrase}(?![\\p{L}\\p{N}])`, "giu");
  const ownSpelling = stripLegalSuffix(brand);

  for (const match of text.matchAll(pattern)) {
    if (match[0] === ownSpelling || /^\p{Lu}/u.test(match[0])) {
      return true;
    }
  }

  return false;
}

/**
 * Sant när hela varumärket står i artikelns text — och inte bara som
 * publicist.
 *
 * Samma namnregel som lyftet i filtret (`namesFullBrand`: alla led, i
 * ordning), prövad text för text så att ett varumärke inte kan sättas ihop
 * över gränsen mellan två fält. Publicistens namn (`og:site_name`, och
 * `<title>`-ledet efter sista `|`) strippas först: en artikel i bolagets egen
 * kundtidning handlar inte om bolaget för att bolaget gav ut den. Sidfoten är
 * redan borta i `extractArticleEvidence`.
 */
export function bodyNamesCompany(
  evidence: ArticleEvidence,
  companyName: string,
): boolean {
  const tokens = significantNameTokens(companyName);

  if (tokens.length === 0 || hasEvidenceFreeName(companyName)) {
    return false;
  }

  const aliases = evidence.siteName ? [evidence.siteName.toLowerCase()] : [];
  const pageTitle = evidence.title?.replace(/\s+\|\s+[^|]*$/, "") ?? null;
  const needsProperNoun =
    hasWeakNameEvidence(companyName) || isSwedishCommonWord(tokens[0]);

  const texts = [
    evidence.ogTitle,
    evidence.ogDescription,
    evidence.metaDescription,
    pageTitle,
    ...evidence.paragraphs,
  ]
    .filter((text): text is string => Boolean(text))
    .map((text) => stripPublisherMentions(text, aliases));

  return texts.some(
    (text) =>
      namesFullBrand(text, companyName) &&
      !mentionsOnlyAsSurname(text.toLowerCase(), tokens[0]) &&
      (!needsProperNoun || mentionsAsProperNoun(text, companyName)),
  );
}

// --- Ortsreserven ----------------------------------------------------------

/**
 * Vedertagna kortformer i sammansättning. Få och säkra med flit: bara former
 * som lokalpressen skriver i rubriker och som inte är ord i sig. `Skellefte-`
 * och `Sollefte-` är hur orterna faktiskt sätts ihop ("Skelleftebo",
 * "Solleftebor") — å:et faller.
 */
export const HOME_TOWN_ALIASES: Readonly<Record<string, readonly string[]>> = {
  hudiksvall: ["hudik"],
  örnsköldsvik: ["övik", "ö-vik"],
  skellefteå: ["skellefte"],
  sollefteå: ["sollefte"],
};

/**
 * Efterled som gör en ortssammansättning till en bolagsrubrik:
 * "Lidköpings**kontor**", "Hudik**företag**", "Övik**fabriken**". Lista och
 * inte "vilket efterled som helst": `Mora` + "liskt" är inte Mora, och
 * `Vara` + "n" är inte Vara.
 */
const COMPOUND_HEADS = [
  "företag",
  "bolag",
  "kontor",
  "fabrik",
  "firma",
  "koncern",
  "industri",
  "verkstad",
  "butik",
  "lager",
  "enhet",
  "filial",
  "anläggning",
  "åkeri",
  "varv",
  "bruk",
  "sågverk",
  "jobb",
  "anställd",
  "arbetsplats",
  "personal",
  "entreprenör",
  "tillverkare",
  "grossist",
  "handlare",
  "ägare",
  "ägd",
  "etablering",
  "satsning",
];

/**
 * `Lidköpings kommun` → `lidköping`; `531 30 LIDKÖPING` → `lidköping`.
 */
export function homeTownsFrom(input: {
  companyName: string;
  municipality?: string | null;
  address?: string | null;
  seat?: string | null;
}): string[] {
  const raw: string[] = [];

  const { location } = splitCompanyName(input.companyName);

  if (location) {
    raw.push(location);
  }

  if (input.municipality) {
    raw.push(input.municipality);
  }

  if (input.seat) {
    raw.push(input.seat);
  }

  if (input.address) {
    // Postorten står sist, efter postnumret: "Storgatan 1, 531 30 LIDKÖPING".
    const lastPart = input.address.split(",").at(-1) ?? "";
    const postort = /\d{3}\s?\d{2}\s+(.+)$/.exec(lastPart.trim())?.[1];

    if (postort) {
      raw.push(postort);
    }
  }

  const towns = new Set<string>();

  for (const value of raw) {
    let town = value
      .toLowerCase()
      .replace(/\d+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const kommun = /^(.+?)\s+kommun$/.exec(town);

    if (kommun) {
      town = kommun[1];
      // "Lidköpings kommun" — genitiv-s:et hör inte till orten. "Borås
      // kommun" har inget att ta bort, och "Borå" vore fel; därför bara när
      // ett s följer på en konsonant som inte själv slutar orten på s.
      if (town.endsWith("s") && !town.endsWith("ss") && !/[åäöaeiouy]s$/.test(town)) {
        towns.add(town.slice(0, -1));
      }
    }

    // Kortare än tre bokstäver ("Ed") säger ingenting i en rubrik.
    if (town.length >= 3) {
      towns.add(town);
    }
  }

  return [...towns];
}

/** Alla stavningar en ort kan ha i en rubrik, inklusive kortformerna. */
function townStems(towns: readonly string[]): string[] {
  const stems = new Set<string>();

  for (const town of towns) {
    const lower = town.toLowerCase();
    stems.add(lower);

    for (const alias of HOME_TOWN_ALIASES[lower] ?? []) {
      stems.add(alias);
    }
  }

  return [...stems];
}

/**
 * Sant när rubriken nämner någon av bolagets orter — som eget ord, i genitiv
 * ("Lidköpings") eller i en sammansättning med ett bolagsord
 * ("Lidköpingskontor", "Hudikföretag", "Skellefte-företaget").
 *
 * Orten måste stå med versal. "Vara" är en kommun och ett verb, "Mora" ett
 * namn och början på "moraliskt" — versalen är det billigaste beviset för att
 * ordet är ett ortnamn, och rubriker skriver ortnamn med versal.
 */
export function titleNamesHomeTown(title: string, towns: readonly string[]): boolean {
  for (const stem of townStems(towns)) {
    if (stem.length < 3) {
      continue;
    }

    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(${stem.replace(ESCAPE, "\\$&")})(s?)(-?)(\\p{L}*)(?![\\p{L}\\p{N}])`,
      "giu",
    );

    for (const match of title.matchAll(pattern)) {
      if (!/^\p{Lu}/u.test(match[1])) {
        continue;
      }

      const tail = match[4].toLowerCase();

      if (tail === "") {
        return true;
      }

      // Fogemorfemet `s` kan lika gärna vara efterledets första bokstav
      // ("Hudik" + "sågverk"), så båda läsningarna prövas.
      const withJoint = `${match[2]}${tail}`.toLowerCase();

      if (
        COMPOUND_HEADS.some(
          (head) => tail.startsWith(head) || withJoint.startsWith(head),
        )
      ) {
        return true;
      }
    }
  }

  return false;
}

// --- Domen -----------------------------------------------------------------

export type FetchOutcome =
  | { kind: "read"; evidence: ArticleEvidence }
  | { kind: "unreadable"; reason: string };

/**
 * Domen för en kandidat.
 *
 *  - Sidan läst och namnet står där → `NAMED`.
 *  - Sidan oläsbar, *eller* betalvägg utan namnet i det som syns → prövas
 *    orten: `TOWN` om rubriken nämner bolagets ort och namnet varken är svagt
 *    eller generiskt och artikeln inte redan hör till ett annat bolag
 *    (`sharedWithOtherSubject`), annars `UNREADABLE`.
 *  - Sidan läst, ingen betalvägg, namnet saknas → `ABSENT`. Ett belägg åt
 *    andra hållet; orten prövas inte.
 */
export function decideBodyVerdict(input: {
  outcome: FetchOutcome;
  title: string;
  companyName: string;
  homeTowns: readonly string[];
  sharedWithOtherSubject: boolean;
}): BodyVerdict {
  const { outcome, title, companyName } = input;

  if (outcome.kind === "read" && bodyNamesCompany(outcome.evidence, companyName)) {
    return "NAMED";
  }

  const blind =
    outcome.kind === "unreadable" ||
    outcome.evidence.paywalled ||
    !isReadableEvidence(outcome.evidence);

  if (!blind) {
    return "ABSENT";
  }

  const townAllowed =
    !hasWeakNameEvidence(companyName) &&
    !hasEvidenceFreeName(companyName) &&
    !input.sharedWithOtherSubject;

  if (townAllowed && titleNamesHomeTown(title, input.homeTowns)) {
    return "TOWN";
  }

  return "UNREADABLE";
}

// --- Ingressen ---------------------------------------------------------------

/** Samma längd som ett mejl tål under en rubrik. */
export const BODY_SNIPPET_MAX_CHARS = 300;

export function capSnippet(text: string, max: number = BODY_SNIPPET_MAX_CHARS): string {
  const normalized = text.replace(/\s+/g, " ").trim();

  if (normalized.length <= max) {
    return normalized;
  }

  const cut = normalized.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Ingressen att spara efter ett `NAMED`, eller `null` när raden redan har en
 * riktig ingress. Google Nyheters "ingress" är rubriken plus publicisten —
 * det räknas som ingen, samma bedömning som `resolveArticleSnippet` gör i
 * mejlet.
 */
export function snippetToStore(
  row: { title: string; snippet: string | null },
  evidence: ArticleEvidence,
): string | null {
  if (resolveArticleSnippet(row.title, row.snippet) !== null) {
    return null;
  }

  const description = evidence.ogDescription ?? evidence.metaDescription;

  return description ? capSnippet(description) : null;
}

// --- Adressen ------------------------------------------------------------------

/**
 * Att ändå hämta sidan kostar ~590 kB per rad mot samma värd som hela
 * insamlingen hänger på. Den hoppas därför över och räknas som oläsbar, så
 * länge inte `BODY_CHECK_FOLLOW_GOOGLE=1` säger annat (den dag Google byter
 * tillbaka till en vanlig redirect).
 */
export function isGoogleNewsUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "news.google.com" || host.endsWith(".news.google.com");
  } catch {
    return false;
  }
}

// --- Leveransen ----------------------------------------------------------------

/**
 * Nyckeln leveransen slår upp en verifierad rad på: bolagets
 * `companyMatchKey` plus adressen. `NewsItem` (som mejlet läser) och
 * `Article` (som verifieringen skriver) delar adressen men inte id:t, och
 * kopplingen mellan bevakarens `Company` och artikelns `Subject` är
 * `companyMatchKey` — samma som i vågen.
 */
export function bodyVerifiedKey(subjectKey: string, url: string): string {
  return `${subjectKey}\n${url}`;
}
