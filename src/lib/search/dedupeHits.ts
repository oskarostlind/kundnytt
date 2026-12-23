import type { SearchHit } from "@/lib/search/types";

/**
 * Samma nyhet, tre tidningar, tre kort i mejlet.
 *
 * Notistexter är dessutom nästan ordagrant TT-material hos alla tre, så
 * rubriken duger som identitet. Vi jämför normaliserat och, för de fall där
 * en redaktion lagt till eller dragit ifrån ett ord, på ordöverlapp.
 */

/**
 * Etiketter redaktioner sätter framför en rubrik. "Uppgifter: X" och "X" är
 * samma nyhet en timme isär, och läsaren behöver bara den ena.
 */
const LEADING_LABEL_PATTERN =
  /^(uppgifter|bekräftat|klart|just nu|live|nyhet|senaste nytt|breaking|update|uppdaterad|analys|rapport)\s*[:\-–—]\s*/i;

/** Ord som inte bär betydelse och därför inte ska påverka överlappet. */
const NOISE_WORDS = new Set([
  "att",
  "av",
  "de",
  "den",
  "det",
  "efter",
  "en",
  "ett",
  "för",
  "har",
  "i",
  "med",
  "och",
  "om",
  "på",
  "som",
  "till",
  "är",
]);

/**
 * Hur stort ordöverlapp som räknas som samma nyhet.
 *
 * 0,8 och inte lägre: två olika nyheter om samma bolag delar ofta bolagsnamnet
 * och ett verb, och ett för tillåtande tröskelvärde slänger då en verklig
 * nyhet — vilket är det dyra felet enligt principen täckning före precision.
 */
const SIMILARITY_THRESHOLD = 0.8;

export function normalizeTitle(title: string): string {
  return title
    .replace(LEADING_LABEL_PATTERN, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function significantWords(normalizedTitle: string): Set<string> {
  return new Set(
    normalizedTitle
      .split(" ")
      .filter((word) => word.length > 1 && !NOISE_WORDS.has(word)),
  );
}

export function titleSimilarity(a: string, b: string): number {
  const left = significantWords(normalizeTitle(a));
  const right = significantWords(normalizeTitle(b));

  if (left.size === 0 || right.size === 0) {
    return 0;
  }

  let shared = 0;
  for (const word of left) {
    if (right.has(word)) {
      shared += 1;
    }
  }

  return shared / (left.size + right.size - shared);
}

/**
 * Slår ihop träffar som är samma artikel eller samma nyhet.
 *
 * Den först inkomna vinner. Ordningen sätts av anroparen, som lägger
 * leverantörerna i den ordning den litar mest på — det är billigare än att
 * försöka rangordna publicister här, och gör funktionen förutsägbar.
 *
 * Körs **före** sparandet och inte bara före mejlet: en dubblett i databasen
 * dyker upp igen i dashboardens historik, och den historiken är halva
 * produkten.
 */
export function dedupeHits(hits: readonly SearchHit[]): SearchHit[] {
  const kept: SearchHit[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();

  for (const hit of hits) {
    if (seenUrls.has(hit.url)) {
      continue;
    }

    const normalized = normalizeTitle(hit.title);

    if (normalized.length > 0 && seenTitles.has(normalized)) {
      continue;
    }

    const nearDuplicate = kept.some(
      (existing) => titleSimilarity(existing.title, hit.title) >= SIMILARITY_THRESHOLD,
    );

    if (nearDuplicate) {
      continue;
    }

    seenUrls.add(hit.url);

    if (normalized.length > 0) {
      seenTitles.add(normalized);
    }

    kept.push(hit);
  }

  return kept;
}
