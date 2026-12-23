import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { isBlockedDomain } from "@/lib/search/relevance";
import { RssFeedService, type RssProvider } from "@/lib/search/RssFeedService";
import type { SearchHit } from "@/lib/search/types";

/** Det enda `RssFeedService` faktiskt behöver kunna här — injicerbart för test. */
export interface NewsFeedSearcher {
  searchForCompany(
    companyName: string,
    providers?: readonly RssProvider[],
  ): Promise<SearchHit[]>;
}

/**
 * Billig volymuppskattning vid tillägg av ett bolag.
 *
 * **Lätt med flit.** En körning här är synkron med ett formulär användaren
 * sitter och tittar på, så den måste vara snabb och får aldrig blockera
 * tillägget: ett timeout-fönster kortare än källans egen timeout, ett
 * cache-lager så att samma namn inte kostar ett nytt anrop inom en timme, och
 * ett resultat som alltid är `ok: false` i stället för ett kastat fel när
 * något går snett. Gränssnittet visar varningen om den hinner komma, och
 * lägger annars aldrig märke till att den försökte.
 */

export interface VolumeEstimate {
  ok: boolean;
  /** Antal färska poster i flödet, efter bortfiltrerade register/kataloger. */
  itemCount: number;
  /** Grov uppskattning av nyheter/dag, baserat på spridningen i `publishedAt`. */
  estimatedPerDay: number;
  /** Sant när volymen är hög nog att varna för. */
  isHighVolume: boolean;
}

const OK_EMPTY: VolumeEstimate = {
  ok: true,
  itemCount: 0,
  estimatedPerDay: 0,
  isHighVolume: false,
};

const FAILED: VolumeEstimate = {
  ok: false,
  itemCount: 0,
  estimatedPerDay: 0,
  isHighVolume: false,
};

/**
 * Över den här träffvolymen i flödet räknas bolaget som stort, oavsett
 * datumspridning — ett Google News-flöde som är fullt av färska poster är
 * en varningssignal även utan en tillförlitlig per-dag-siffra.
 */
const ITEM_COUNT_THRESHOLD = 12;

/** Uppskattat dagligt tempo som ensamt räcker för att varna. */
const PER_DAY_THRESHOLD = 2;

/**
 * Färre poster än så här litar vi inte på per-dag-talet — två artiklar ett
 * dygn ifrån varandra är inte ett tempo, det är två artiklar. Volymen får då
 * avgöras av `ITEM_COUNT_THRESHOLD` i stället.
 */
const MIN_ITEMS_FOR_RATE = 5;

/** Kortare än `RssFeedService`s egen 12 s — det här är ett formulär någon väntar på. */
const TIMEOUT_MS = 5_000;

/** Cachen lever i processminnet, best effort. Ett värde är giltigt en timme. */
const CACHE_TTL_MS = 60 * 60 * 1000;

/** Tak för hur många namn cachen minns samtidigt — en gräns, inte en gissning. */
const CACHE_MAX_ENTRIES = 500;

const cache = new Map<string, { expiresAt: number; value: VolumeEstimate }>();

function readCache(key: string): VolumeEstimate | null {
  const entry = cache.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }

  return entry.value;
}

function writeCache(key: string, value: VolumeEstimate): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    // Enklast möjliga avhysning: den äldst tillagda posten. En LRU hade varit
    // mer rättvis, men det här är ett formulärhjälpmedel, inte en databas —
    // det viktiga är taket, inte vilken post som åker ut.
    const oldest = cache.keys().next().value;

    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }

  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("volume-estimate-timeout")), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Grov nyheter/dag ur spridningen mellan äldsta och färskaste daterade
 * posten i flödet. Räcker inte dateringen till (färre än två daterade
 * poster) faller uppskattningen tillbaka på det råa antalet — en försiktig
 * överskattning, vilket är rätt riktning för en varning.
 */
function estimatePerDay(publishedDates: readonly Date[], itemCount: number): number {
  const times = publishedDates
    .map((date) => date.getTime())
    .filter((time) => Number.isFinite(time));

  if (times.length < 2) {
    return itemCount;
  }

  const spanDays = Math.max(
    (Math.max(...times) - Math.min(...times)) / 86_400_000,
    1,
  );

  return itemCount / spanDays;
}

export async function estimateCompanyNewsVolume(
  companyName: string,
  rssFeedService: NewsFeedSearcher = new RssFeedService(),
): Promise<VolumeEstimate> {
  const name = companyName.trim();

  if (name.length === 0) {
    return OK_EMPTY;
  }

  const key = companyMatchKey(name);

  if (key.length === 0) {
    return OK_EMPTY;
  }

  const cached = readCache(key);

  if (cached) {
    return cached;
  }

  try {
    const hits = await withTimeout(
      rssFeedService.searchForCompany(name, ["googleNews"]),
      TIMEOUT_MS,
    );

    const relevantHits = hits.filter((hit) => !isBlockedDomain(hit.url));
    const itemCount = relevantHits.length;
    const estimatedPerDay = estimatePerDay(
      relevantHits
        .map((hit) => hit.publishedAt)
        .filter((date): date is Date => date !== null),
      itemCount,
    );

    const result: VolumeEstimate = {
      ok: true,
      itemCount,
      estimatedPerDay,
      isHighVolume:
        itemCount >= ITEM_COUNT_THRESHOLD ||
        (itemCount >= MIN_ITEMS_FOR_RATE && estimatedPerDay >= PER_DAY_THRESHOLD),
    };

    writeCache(key, result);
    return result;
  } catch {
    // Källan svarade inte i tid, eller kastade. Varningen är en hjälp, inte
    // ett krav — tillägget av bolaget får aldrig hänga på att den lyckas.
    // Misslyckandet cachas medvetet inte: nästa försök ska få en ny chans.
    return FAILED;
  }
}
