import { scoreHit } from "@/lib/search/relevance";

/**
 * Besluten i backfillen, skilda från databasfrågorna som utför dem.
 *
 * Samma uppdelning och samma skäl som `portfolioCapacity` mot
 * `portfolioLimit`: `backfillSubjects.ts` importerar Prisma-klienten, och en
 * modul som gör det går inte att ladda i en testkörning utan databas. De två
 * besluten här är dessutom precis de som kan gå fel *tyst* — en backfill som
 * skriver fel tidsstämpel ser ut att lyckas.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * När ett bolag ska sökas första gången efter flytten.
 *
 * Ett dygn efter senaste kontroll, eller nu om bolaget aldrig kontrollerats.
 * Aldrig kontrollerade bolag prioriteras alltså högst, precis som
 * `Company.lastCheckedAt` gör idag med `nulls: "first"`.
 *
 * Utan det här skulle varje bolag bli förfallet i samma sekund som kön
 * startar — inklusive de som söktes igenom timmen innan — och första natten
 * efter växlingen skulle bränna en hel dygnsbudget på arbete som redan var
 * gjort.
 */
export function dueAtFrom(lastCheckedAt: Date | null, now: Date): Date {
  if (!lastCheckedAt) {
    return now;
  }

  const next = new Date(lastCheckedAt.getTime() + DAY_MS);

  return next > now ? next : now;
}

export interface StoredNewsItem {
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
}

/**
 * Härleder `Article.confident` ur en sparad artikel.
 *
 * **En artikel som dagens filter skulle avvisa helt** — spärrad domän,
 * kurssida — backfillas ändå, som `confident: false`. Två skäl: att kasta
 * historik för att filtret blivit strängare är att skriva om det förflutna,
 * och dedupliceringen behöver raden för att inte spara om artikeln i morgon
 * som en nyhet.
 */
export function deriveConfident(
  item: StoredNewsItem,
  companyName: string,
): boolean {
  const result = scoreHit(
    {
      title: item.title,
      url: item.url,
      // `snippet` är obligatorisk i `SearchHit` men nullbar i `NewsItem`.
      // Rubriken är rätt reserv: det är vad `runCompanyDiscovery` redan
      // skickar in när källan inte gav någon ingress.
      snippet: item.snippet ?? item.title,
      publishedAt: item.publishedAt,
    },
    companyName,
  );

  return result.ok && result.scored.confidence === "high";
}
