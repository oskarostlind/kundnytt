import { normalizeTitle, titleSimilarity } from "@/lib/search/dedupeHits";

/**
 * Innehållsdedup inom samma bolag och samma mejl.
 *
 * Två likhetsmått, samma tröskel som `dedupeHits`:
 *
 *  - **Rubriklikhet** (normaliserat ordöverlapp ≥ 0,8) — TT-notiser hos
 *    olika redaktioner.
 *  - **Ordagrant identisk brödtext** — kurs- och registersidor som
 *    genererar samma beskrivning under olika rubriker. Kravet på längd
 *    håller korta eller tomma ingresser utanför: två olika notiser utan
 *    ingress är inte samma nyhet.
 *
 * Först inkommen vinner. Anroparen sätter ordningen — morgonleveransen
 * lägger de säkra träffarna först, så att dubblettens säkra variant är den
 * som står kvar i NYHETER och inte den osäkra i KANSKE RELEVANT.
 */

const SNIPPET_MIN_LENGTH = 40;
const TITLE_SIMILARITY_THRESHOLD = 0.8;

function normalizeSnippet(snippet: string | null): string | null {
  if (!snippet) {
    return null;
  }

  const normalized = snippet.toLowerCase().replace(/\s+/g, " ").trim();

  return normalized.length >= SNIPPET_MIN_LENGTH ? normalized : null;
}

export interface DedupableContent {
  title: string;
  snippet: string | null;
}

/**
 * Siffrorna i en text, normaliserade (decimalkomma → punkt). Årtal räknas
 * inte som särskiljande — de står i varannan rubrik.
 */
function figuresOf(text: string): Set<string> {
  const figures = new Set<string>();

  for (const match of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    figures.add(match[0].replace(",", "."));
  }

  return figures;
}

const YEAR_PATTERN = /^(19|20)\d\d$/;

/**
 * Samma händelse på två språk — siffrorna är det som överlever
 * översättningen.
 *
 * Avsiktligt strängt, åt släppa-igenom-hållet: båda texterna måste bära
 * minst två siffror, sifferuppsättningarna måste vara **identiska**, och
 * minst en siffra får inte vara ett årtal (annars vore "två nyheter från
 * 2026 med 10 punkter var" samma händelse). Två olika nyheter om samma
 * bolag delar i praktiken aldrig hela sin sifferuppsättning.
 */
function sameFiguresAcrossLanguages(
  a: DedupableContent,
  b: DedupableContent,
): boolean {
  const figuresA = figuresOf(`${a.title} ${a.snippet ?? ""}`);
  const figuresB = figuresOf(`${b.title} ${b.snippet ?? ""}`);

  if (figuresA.size < 2 || figuresA.size !== figuresB.size) {
    return false;
  }

  let hasNonYear = false;

  for (const figure of figuresA) {
    if (!figuresB.has(figure)) {
      return false;
    }

    if (!YEAR_PATTERN.test(figure)) {
      hasNonYear = true;
    }
  }

  return hasNonYear;
}

export function isSameStory(a: DedupableContent, b: DedupableContent): boolean {
  const titleA = normalizeTitle(a.title);
  const titleB = normalizeTitle(b.title);

  if (titleA.length > 0 && titleA === titleB) {
    return true;
  }

  if (titleSimilarity(a.title, b.title) >= TITLE_SIMILARITY_THRESHOLD) {
    return true;
  }

  if (sameFiguresAcrossLanguages(a, b)) {
    return true;
  }

  const snippetA = normalizeSnippet(a.snippet);
  const snippetB = normalizeSnippet(b.snippet);

  return snippetA !== null && snippetA === snippetB;
}

/** Behåller första förekomsten av varje berättelse, i given ordning. */
export function dedupeByContent<T extends DedupableContent>(
  items: readonly T[],
): T[] {
  const kept: T[] = [];

  for (const item of items) {
    if (!kept.some((existing) => isSameStory(existing, item))) {
      kept.push(item);
    }
  }

  return kept;
}

/**
 * Samma adress under två bolag — dedup över hela mejlet.
 *
 * Raden faller inte, den slås ihop: bolagsnamnen läggs samman på den rad som
 * står kvar, så att koncernkopplingen syns i stället för att döljas. Första
 * förekomsten vinner, och anroparen sätter ordningen — NYHETER före "Kanske
 * relevant" före BAKGRUND, så att den säkraste placeringen är den som blir
 * kvar.
 */

/** Adressen utan fragment och spårningsparametrar. */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);

    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|oc$|ref$)/i.test(key)) {
        parsed.searchParams.delete(key);
      }
    }

    return `${parsed.hostname.toLowerCase().replace(/^www\./, "")}${parsed.pathname.replace(/\/$/, "")}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** Svensk uppräkning: "A och B", "A, B och C". */
export function joinCompanyNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }

  return `${names.slice(0, -1).join(", ")} och ${names[names.length - 1]}`;
}

export interface CrossCompanyItem {
  url: string;
  companyName: string;
}

/**
 * Tar bort dubbletter på adress över bolagsgränsen och slår ihop
 * bolagsnamnen på den rad som står kvar.
 *
 * Listorna behandlas i given ordning och som **en** mängd: en rad som redan
 * stått under NYHETER ska inte dyka upp igen under "Kanske relevant".
 */
export function dedupeAcrossCompanies<T extends CrossCompanyItem>(
  groups: readonly T[][],
): T[][] {
  const seen = new Map<string, { item: T; names: string[] }>();
  const result: T[][] = [];

  for (const group of groups) {
    const kept: T[] = [];

    for (const item of group) {
      const key = normalizeUrl(item.url);
      const existing = seen.get(key);

      if (existing) {
        if (!existing.names.includes(item.companyName)) {
          existing.names.push(item.companyName);
          existing.item.companyName = joinCompanyNames(existing.names);
        }

        continue;
      }

      seen.set(key, { item, names: [item.companyName] });
      kept.push(item);
    }

    result.push(kept);
  }

  return result;
}
