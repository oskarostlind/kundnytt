import { cachedRegExp, mayContain } from "@/lib/search/regexCache";

/**
 * Bolagsnamn som också är ett vanligt svenskt ord.
 *
 * ## Regeln
 *
 * Tre sorters förekomst, och bara två av dem bär information:
 *
 * Regeln fäller när ordet förekommer men **aldrig versalt mitt i en mening**.
 * För ett ord som redan står i den svenska ordlistan nedan är frånvaron av
 * egennamnsbevis själv beviset: hade texten handlat om bolaget hade namnet
 * stått versalt någon gång där versalen inte var obligatorisk.
 *
 * ## Grinden: ordet måste vara ett vanligt svenskt ord
 *
 * Nedgradering, aldrig bortsortering: raden står kvar under "Kanske
 * relevant" och i dashboarden.
 */

/** Tecken som avslutar en mening. Kolon räknas med — lokalpressens rubriker
 * lägger genren först: *"Fotogalleri: Hanoi - mötesplatsen för…"*. */
const SENTENCE_END = /[.!?:;–—-]/;

/**
 * Sant när förekomsten står först i en mening, och versalen därför inte bär
 * information. Allt före positionen som inte är bokstav eller siffra hoppas
 * över; är det som återstår tomt eller slutar på skiljetecken, är det en
 * meningsstart.
 */
function startsSentence(text: string, index: number): boolean {
  const before = text.slice(0, index).trimEnd();

  if (before.length === 0) {
    return true;
  }

  // Citattecken och parenteser hör till den nya meningen, inte den gamla.
  const trimmed = before
    .replace(/["'“”„‘’«»(\[]+$/, "")
    .trimEnd();

  return trimmed.length === 0 || SENTENCE_END.test(trimmed.slice(-1));
}

/**
 * Hur varumärkesledet används i texten, läst ur versaliseringen.
 *
 *  - `proper` — minst en gång versalt mitt i en mening: egennamn. Ett sådant
 *    räcker för att hela artikeln ska behandlas som vanligt.
 *  - `ordinary` — minst en gång gement mitt i en mening, och aldrig versalt
 *    där versalen inte var obligatorisk: ordet används som vanligt ord.
 *  - `sentence-start` — bara först i en mening, där versalen ändå är
 *    obligatorisk. Säger ingenting åt något håll.
 *  - `none` — ordet står inte i texten.
 *
 * Texten ska vara **oskalad**: versaliseringen är beviset.
 */
export type OrdinaryWordUsage = "proper" | "ordinary" | "sentence-start" | "none";

export function ordinaryWordUsage(text: string, brand: string): OrdinaryWordUsage {
  if (brand.length < 3 || !mayContain(text, brand)) {
    return "none";
  }

  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = cachedRegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "giu",
  );

  let sawMention = false;
  let sawLowercase = false;

  for (const match of text.matchAll(pattern)) {
    sawMention = true;

    const index = match.index ?? 0;

    if (startsSentence(text, index)) {
      // Meningens första ord versaliseras oavsett ordklass. Varken bevis för
      // eller emot — hoppa över den.
      continue;
    }

    if (/^\p{Lu}/u.test(match[0])) {
      return "proper";
    }

    sawLowercase = true;
  }

  if (!sawMention) {
    return "none";
  }

  return sawLowercase ? "ordinary" : "sentence-start";
}

/**
 * Sant när varumärkesledet bara förekommer som vanligt ord — gement mitt i en
 * mening, aldrig versalt annat än där versalen ändå är obligatorisk.
 *
 * Texten ska vara **oskalad**: versaliseringen är beviset.
 */
export function mentionsBrandAsOrdinaryWord(
  text: string,
  brand: string,
): boolean {
  const usage = ordinaryWordUsage(text, brand);

  return usage === "ordinary" || usage === "sentence-start";
}

/**
 * Svenska ord som också förekommer som varumärkesled i bevakningarna.
 */
const SWEDISH_CLOSED_CLASS_WORDS = new Set([
  // Pronomen och possessiver
  "jag", "mig", "min", "mitt", "mina", "du", "dig", "din", "ditt", "dina",
  "han", "honom", "hans", "hon", "henne", "hennes", "den", "det", "dess",
  "vi", "oss", "vår", "vårt", "våra", "ni", "er", "ert", "era", "de", "dem",
  "deras", "sig", "sin", "sitt", "sina", "som", "vad", "vem", "vilken",
  "vilket", "vilka", "denna", "detta", "dessa", "någon", "något", "några",
  "ingen", "inget", "inga", "alla", "allt", "varje", "man",
  // Prepositioner och subjunktioner
  "av", "på", "till", "från", "med", "utan", "under", "över", "vid", "mot",
  "genom", "efter", "före", "hos", "åt", "mellan", "bland", "inom", "utom",
  "kring", "trots", "enligt", "sedan", "medan", "eftersom", "innan",
  // Konjunktioner och adverb
  "och", "eller", "men", "att", "om", "när", "då", "så", "samt", "här",
  "där", "nu", "redan", "bara", "också", "mer", "mest", "inte", "aldrig",
  "alltid", "ännu", "igen", "ofta", "kanske", "bättre", "bäst",
  // Hjälpverb och de vanligaste verbformerna
  "är", "var", "har", "hade", "ska", "skulle", "kan", "kunde", "vill",
  "ville", "måste", "blir", "blev", "får", "fick", "gör", "gjorde",
]);

/**
 * Vardagssubstantiv och -adjektiv i grundform. Böjda former täcks av
 * suffixavdraget i `isSwedishCommonWord`.
 */
const SWEDISH_EVERYDAY_WORDS = new Set([
  "mötesplats",      
  "spång",           
  "serpentin",       // Serpentin — festdekorationer
  "säkerhetspartner", // Säkerhetspartner — "årets säkerhetspartner i USA"
  // Näraliggande ord av samma form. De står här för att de är lika
  // ofarliga att fälla på — ett bolag som heter så skriver ändå sitt namn
  // med versal mitt i en mening — och lika sannolika att dyka upp.
  "trevnad", "samlingsplats", "träffpunkt", "knutpunkt", "anläggning",
  "verkstad", "handelsplats", "arena", "hamn", "brygga", "bro", "park",
  "aktör", "resa", "koncept", "räddningstjänst",
]);

/**
 * Efterled som gör en sammansättning till ett vanligt ord: `byggaktör`,
 * `gruppresa`, `elkoncept`. Förledet måste vara minst två bokstäver — ett
 * ensamt huvudord prövas redan mot listan ovan.
 *
 * En falsk träff här är billig av samma skäl som suffixavdraget: ordet får
 * bara versalprövas, och ett bolag som heter så skriver sitt namn versalt
 * mitt i en mening.
 */
const COMPOUND_HEADS = ["aktör", "resa", "koncept"] as const;

const MIN_COMPOUND_PREFIX = 2;

function isEverydayStem(stem: string): boolean {
  if (stem.length < 3) {
    return false;
  }

  if (SWEDISH_EVERYDAY_WORDS.has(stem)) {
    return true;
  }

  return COMPOUND_HEADS.some(
    (head) =>
      stem.endsWith(head) && stem.length - head.length >= MIN_COMPOUND_PREFIX,
  );
}

/** Böjningssuffix som inte ändrar att ordet är ett vanligt svenskt ord. */
const INFLECTION_SUFFIXES = [
  "arna", "erna", "orna", "ande", "ens", "ets", "ars", "ers", "en", "et",
  "er", "ar", "or", "na", "ns", "s", "n", "t", "a",
] as const;

/**
 * Sant när ordet är ett vanligt svenskt ord, i grundform eller böjt.
 *
 * Suffixavdraget är avsiktligt grovt: en falsk träff kostar bara att
 * versaliseringsregeln får pröva ordet, och den regeln fäller aldrig ett ord
 * som står versalt mitt i en mening.
 */
export function isSwedishCommonWord(word: string): boolean {
  const lower = word.toLowerCase();

  if (SWEDISH_CLOSED_CLASS_WORDS.has(lower) || isEverydayStem(lower)) {
    return true;
  }

  for (const suffix of INFLECTION_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      const stem = lower.slice(0, -suffix.length);

      if (isEverydayStem(stem)) {
        return true;
      }

      // Första deklinationens plural: resa → resor, resorna.
      if ((suffix === "or" || suffix === "orna") && isEverydayStem(`${stem}a`)) {
        return true;
      }
    }
  }

  return false;
}
