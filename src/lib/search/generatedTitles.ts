import { normalizeTitle } from "@/lib/search/dedupeHits";
import { stripLegalSuffix } from "@/lib/search/companyQuery";

/**
 * Autogenererade rubriker — kurs-, fond- och registersidors maskintext.
 *
 * Bakgrund: morgonrapporten 2026-09-21. Sidtypsspärren (nonArticlePages.ts)
 * läser adressen, men en del skräp kommer via Google News med krypterade
 * artikel-ID:n där adressen inte säger något — då är rubriken det enda som
 * avslöjar sidtypen. Mönstren här är mallar som ingen journalist skriver:
 * Zacks jämförelsegenerator, earnings-uppföljaren, den tyska kursnotisens
 * "X-Aktie stabilisiert sich", fondsidans "X Fonds".
 *
 * Samma kontrakt som sidtypsspärren: en träff är inte en tveksam nyhet, den
 * är inte en nyhet alls — hård spärr i scoreHit och filter i leveransen.
 * Listan är data: nästa mall ska kosta en rad, inte en funktion.
 */
const GENERATED_TITLE_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /^välkommen till .{0,60}$/i, label: "valkomstsida" },
  { pattern: /^senaste nyheterna?\b.{0,40}$/i, label: "nyhetsflodesida" },
  {
    pattern: /which is (the |a )?better (value )?(stock|investment|buy)/i,
    label: "kursanalys",
  },
  { pattern: /since (its )?last earnings report/i, label: "kursanalys" },
  { pattern: /^is .{0,80} outperforming/i, label: "kursanalys" },
  { pattern: /aktie (stabilisiert|verliert|gewinnt|schwächelt)/i, label: "kursanalys" },
  { pattern: /\sfonds$/i, label: "fondkurssida" },
  {
    pattern:
      /^(ämnen|artiklar om|regioner|taggar|kategorier):\s*[^\s.!?:"”]+(\s+[^\s.!?:"”]+){0,3}$/i,
    label: "amnessida",
  },
  {
    pattern: /to report .{0,30}earnings.{0,40}what to expect/i,
    label: "rapportforhandsvisning",
  },
  {
    pattern: /^ausblick: .{1,60} (zieht bilanz|legt (quartals)?zahlen|öffnet die bücher)/i,
    label: "rapportforhandsvisning",
  },
  {
    pattern: /^\p{Ll}[\p{L} -]{2,40}\s([Ff]otograf|[Ff]oto|[Pp]hoto):?\s+\p{Lu}\p{L}+\s+\p{Lu}\p{L}+/u,
    label: "bildtext",
  },
];

/**
 * Etiketten för mönstret rubriken träffar, eller null. Etiketten går in i
 * avvisningsorsaken, som för sidtyperna.
 */
export function matchGeneratedTitle(title: string): string | null {
  const trimmed = title.trim();

  for (const { pattern, label } of GENERATED_TITLE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return label;
    }
  }

  return null;
}

/**
 * Rubriken är bolagsnamnet och ingenting mer.
 *
 * En artikel har en rubrik som säger vad som hänt; en rubrik som bara är
 * namnet är en instrument-, register- eller profilsida. Jämförs
 * normaliserat och även utan bolagsform, så "Exempla" träffar "Exempla AB".
 */
export function titleIsOnlyCompanyName(
  title: string,
  companyName: string,
): boolean {
  const normalizedTitle = normalizeTitle(title);

  if (normalizedTitle.length === 0) {
    return false;
  }

  return (
    normalizedTitle === normalizeTitle(companyName) ||
    normalizedTitle === normalizeTitle(stripLegalSuffix(companyName))
  );
}
