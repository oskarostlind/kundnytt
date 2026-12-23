import { isSameFinancialNotice } from "@/lib/search/financialNotice";

/**
 * En händelse, inte en publicering.
 *
 * ## Problemet
 *
 * `dedupeHits` slår ihop rader vars *rubriker* liknar varandra. Det räcker för
 * TT-material, som är nästan ordagrant hos alla som publicerar det. Det räcker
 * inte när en nyhet plockas upp brett och varje redaktion skriver sin egen
 * rubrik på sitt eget språk.
 *
 * Två svenska, tre engelska, ingen delar mer än ett par ord med någon annan.
 * Vid tröskeln 0,8 är de fem olika nyheter. Det de delar är inte formuleringen
 * utan **entiteterna**: New York, USA, september, öppnar.
 *
 * Det gör problemet värre ju bättre nyheten är. En stor händelse hos ett
 * bevakat bolag plockas upp av fler redaktioner, och varje ny publicering blir
 * en ny rad — så mejlet försämras i takt med att nyheten blir viktigare.
 *
 * ## Varför här och inte i `dedupeHits`
 *
 * Klustringen körs vid **leveransen**, inte vid insamlingen. Alla fem raderna
 * ska finnas kvar i databasen och i dashboarden: de är olika artiklar med
 * olika innehåll, och den som vill läsa tre av dem ska kunna det. Det är bara
 * mejlet som ska säga "en händelse".
 *
 * Det är också skillnaden mot att sänka `SIMILARITY_THRESHOLD`: en lägre
 * tröskel där hade raderat rader permanent, och gjort det på ett underlag
 * (ordöverlapp) som inte skiljer "samma händelse" från "samma ämne".
 */

const MS_PER_HOUR = 3_600_000;

/**
 * Hur nära i tid två publiceringar måste ligga för att kunna vara samma
 * händelse.
 *
 * Inte längre heller. Ett bolag som är i pressen två gånger på en vecka har
 * oftast två olika saker på gång, och att slå ihop dem vore att dölja den ena.
 */
const CLUSTER_WINDOW_HOURS = 48;

/**
 * Hur många delade entiteter som krävs.
 *
 * Två, utöver bolagsnamnet. Ett ensamt delat ord är för svagt — två artiklar
 * om samma bolag delar nästan alltid ett verb eller en plats. Två delade ord
 * som *inte* är bolagsnamnet betyder i praktiken att artiklarna namnger samma
 * sak som händer på samma ställe.
 */
export const MIN_SHARED_ENTITIES = 2;

/**
 * Ord som är för vanliga för att bära identitet.
 *
 * Både svenska och engelska, eftersom klustret typiskt spänner båda språken —
 * det är hela skälet till att modulen finns. Listan är medvetet kort: den ska
 * ta bort funktionsord, inte ämnesord. `öppnar`/`opens` ska räknas, för det är
 * just den sortens ord som identifierar händelsen.
 */
const STOP_WORDS = new Set([
  // svenska
  "att", "av", "de", "den", "det", "efter", "eller", "en", "ett", "för",
  "från", "har", "hos", "i", "inte", "med", "mot", "nu", "och", "om", "på",
  "sin", "sitt", "som", "till", "under", "vid", "är", "över",
  // engelska
  "a", "after", "an", "and", "are", "as", "at", "be", "by", "for", "from",
  "has", "in", "is", "it", "its", "of", "on", "or", "the", "to", "will",
  "with",
]);

/**
 * Skrivsätt som betyder samma sak i olika redaktioners rubriker.
 *
 * Utan den här normaliseringen delar "U.S." och "US" inget alls, och
 * "September" och "Sept" inte heller — trots att de är samma entitet, vilket
 * är precis vad klustringen ska mäta.
 */
/**
 * Flerordsentiteter, och förkortningar med punkter i.
 *
 * Måste hanteras **före** tokeniseringen, till skillnad från
 * `ENTITY_ALIASES`. "New York" är två ord som är en entitet, och "U.S." blir
 * `u` + `s` av en tokenisering som delar på skiljetecken — två fragment som
 * inte betyder något var för sig. Båda felen fångades av testerna första
 * gången modulen kördes.
 */
const PHRASE_ALIASES: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: /\bu\.\s?s\.?a?\b/g, replacement: " us " },
  { pattern: /\bnew york\b/g, replacement: " newyork " },
  { pattern: /\bsan francisco\b/g, replacement: " sanfrancisco " },
  { pattern: /\blos angeles\b/g, replacement: " losangeles " },
  { pattern: /\bstorbritannien\b/g, replacement: " uk " },
  { pattern: /\bgreat britain\b/g, replacement: " uk " },
  { pattern: /\bunited kingdom\b/g, replacement: " uk " },
];

const ENTITY_ALIASES = new Map<string, string>([
  ["usa", "us"],
  ["america", "us"],
  ["american", "us"],
  ["amerika", "us"],
  ["nyc", "newyork"],
  ["manhattan", "newyork"],
  ["soho", "newyork"],
  ["sept", "september"],
  ["opens", "open"],
  ["opening", "open"],
  ["öppnar", "open"],
  ["öppna", "open"],
  ["expanderar", "expand"],
  ["expands", "expand"],
  ["expansion", "expand"],
  ["launches", "launch"],
  ["lanserar", "launch"],
  /**
   * Aliasen är böjningar av samma ord och inte synonymer. Det är avsiktligt:
   * `olycka`→`brand` hade slagit ihop två skilda händelser, medan
   * `olyckor`→`olycka` bara reparerar det som tokeniseringen råkade dela på.
   */
  ["olyckor", "olycka"],
  ["olyckan", "olycka"],
  ["olyckorna", "olycka"],
  ["accidents", "olycka"],
  ["accident", "olycka"],
  ["kön", "köer"],
  ["köerna", "köer"],
  ["köbildning", "köer"],
  /**
   * Precis som olycksaliasen ovan: böjningar av samma ord, inte synonymer.
   * `acquisition`→`merger` hade slagit ihop två skilda affärer. Det här
   * reparerar bara det som engelskans particip och plural råkade dela på.
   * Att ett ensamt affärsord fortfarande inte räcker är testat.
   */
  ["completed", "complete"],
  ["completes", "complete"],
  ["completion", "complete"],
  ["acquisitions", "acquisition"],
  ["investments", "investment"],
]);

function canonicalize(word: string): string {
  return ENTITY_ALIASES.get(word) ?? word;
}

/**
 * De betydelsebärande orden i en rubrik, med bolagets eget namn borttaget.
 *
 * Bolagsnamnet måste bort: varje rad i klustret handlar per definition om
 * samma bolag, så det ordet delas alltid och skulle ensamt kunna nå tröskeln.
 * Det som ska mätas är vad som *händer*, inte vem det händer med.
 */
export function significantEntities(
  title: string,
  companyName: string,
): Set<string> {
  const companyTokens = new Set(
    companyName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter(Boolean),
  );

  let text = title.toLowerCase();

  for (const { pattern, replacement } of PHRASE_ALIASES) {
    text = text.replace(pattern, replacement);
  }

  // Kanoniseringen sker före längdfiltret, inte efter. Annars faller korta
  // former bort innan de hunnit växa till sin fulla form.
  const words = text
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map(canonicalize)
    .filter((word) => word.length > 1)
    .filter((word) => !STOP_WORDS.has(word))
    .filter((word) => !companyTokens.has(word));

  return new Set(words);
}

function sharedEntityCount(left: Set<string>, right: Set<string>): number {
  let shared = 0;

  for (const word of left) {
    if (right.has(word)) {
      shared += 1;
    }
  }

  return shared;
}

export interface ClusterableItem {
  title: string;
  publishedAt: Date | null;
  companyName: string;
}

export interface EventCluster<T> {
  /** Raden som representerar händelsen i mejlet. */
  lead: T;
  /** Övriga publiceringar av samma händelse, i datumordning. */
  others: T[];
}

/**
 * Grupperar poster som beskriver samma händelse.
 *
 * Poster utan publiceringsdatum klustras aldrig. Utan datum går tidsvillkoret
 * inte att pröva, och att gissa vore att riskera att dölja en artikel som
 * ingen annan täcker — vilket är det dyra felet.
 *
 * **Ledaren är den äldsta i klustret.** Det är den publicering som ligger
 * närmast själva händelsen, och därmed oftast originalkällan snarare än ett
 * referat av ett referat. Valet är medvetet och kan diskuteras: alternativet
 * vore att föredra svenskspråkig eller nyaste. Det ligger samlat här just för
 * att vara lätt att ändra om mätningen säger något annat.
 */
export function clusterByEvent<T extends ClusterableItem>(
  items: readonly T[],
  windowHours: number = CLUSTER_WINDOW_HOURS,
  minShared: number = MIN_SHARED_ENTITIES,
): EventCluster<T>[] {
  const clusters: { members: T[]; entities: Set<string> }[] = [];

  // Äldst först, så att ledaren blir den första som läggs i varje kluster och
  // ordningen inom klustret är kronologisk utan extra sortering.
  const ordered = [...items].sort(
    (a, b) =>
      (a.publishedAt?.getTime() ?? Infinity) -
      (b.publishedAt?.getTime() ?? Infinity),
  );

  for (const item of ordered) {
    const entities = significantEntities(item.title, item.companyName);

    if (!item.publishedAt) {
      clusters.push({ members: [item], entities });
      continue;
    }

    const match = clusters.find((cluster) => {
      const [lead] = cluster.members;

      if (lead.companyName !== item.companyName || !lead.publishedAt) {
        return false;
      }

      if (isSameFinancialNotice(lead, item)) {
        return true;
      }

      const hoursApart =
        Math.abs(item.publishedAt!.getTime() - lead.publishedAt.getTime()) /
        MS_PER_HOUR;

      if (hoursApart > windowHours) {
        return false;
      }

      return sharedEntityCount(cluster.entities, entities) >= minShared;
    });

    if (match) {
      match.members.push(item);
      continue;
    }

    clusters.push({ members: [item], entities });
  }

  return clusters.map(({ members }) => ({
    lead: members[0],
    others: members.slice(1),
  }));
}
