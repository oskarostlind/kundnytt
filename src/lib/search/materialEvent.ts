/**
 * Materiella bolagshändelser — vad `MatchMode.SKARPT` kräver för att en träff
 * ska mejlas.
 *
 * Ett stort bolag som Hyundai genererar en strid ström produkt- och
 * kampanjnyheter som alla korrekt nämner bolaget men som ingen account
 * manager behöver väckas av. `SKARPT` är en hårdare spärr än
 * `NewsSensitivity`: den bryr sig inte om ämnet är sport eller börskrönika
 * (det gör känslighetsnivån redan), utan kräver att artikeln beskriver en av
 * de sju händelsetyper nedan. Allt annat — produktlanseringar, tester,
 * kampanjer, allmän branschbevakning — filtreras bort för just det bolaget.
 *
 * **Stammar, matchade som delsträng ("anywhere").** Svenska sammansättningar
 * sätter det betydelsebärande ledet sist — "storförvärvet", "personalvarsel"
 * — så en regel som bara läser ordets början missar dem. Kravet för att stå i
 * en "anywhere"-lista är att stammen inte förekommer inuti vanliga ord som
 * betyder något annat.
 *
 * **Ord med kända kollisioner matchas bara på ordgräns** ("vd" i avdelning,
 * "order" i border, "ipo" i en löpande text). De listorna matchas med
 * `\b`-liknande gränser som känner å, ä, ö.
 */

export type MaterialEventCategory =
  | "forvarv"
  | "konkurs"
  | "personal"
  | "ledning"
  | "affar"
  | "kapital"
  | "expansion";

export const MATERIAL_EVENT_CATEGORIES: readonly MaterialEventCategory[] = [
  "forvarv",
  "konkurs",
  "personal",
  "ledning",
  "affar",
  "kapital",
  "expansion",
];

export const MATERIAL_EVENT_LABELS: Record<MaterialEventCategory, string> = {
  forvarv: "Förvärv, fusion eller uppköp",
  konkurs: "Konkurs, rekonstruktion eller obestånd",
  personal: "Varsel eller neddragning",
  ledning: "Vd-byte, styrelse- eller ledningsbyte",
  affar: "Större order, avtal eller kontrakt",
  kapital: "Nyemission, kapitalanskaffning eller börsnotering",
  expansion: "Expansion eller nyetablering",
};

/**
 * Matchas var som helst i ordet — se motiveringen i filhuvudet. `order`
 * (utan ordgräns, till skillnad från `relevance.ts`) med flit: svenska
 * skriver "orderingång", "stororder", "miljonorder" och "jätteorder", och en
 * ordgräns hade missat samtliga. Kollisionsrisken är låg — "order" som
 * delsträng förekommer i praktiken inte inuti andra svenska ord.
 */
const STEMS_ANYWHERE: Record<MaterialEventCategory, readonly string[]> = {
  forvarv: ["förvärv", "uppköp", "fusion", "samgående", "sammanslagning"],
  konkurs: [
    "konkurs",
    "rekonstruktion",
    "obestånd",
    "likvidation",
    "insolvens",
    "betalningsinställelse",
  ],
  personal: [
    "varsel",
    "varsl",
    "neddragning",
    "nedskär",
    "uppsägning",
    "uppsäg",
    "permitter",
    "personalminskning",
  ],
  ledning: [
    "styrelseordförande",
    "ledningsbyte",
    "ledningsgrupp",
    "koncernchef",
    "verkställande direktör",
  ],
  affar: ["avtal", "kontrakt", "upphandling", "ramavtal", "order"],
  kapital: [
    "nyemission",
    "kapitalanskaffning",
    "kapitalrunda",
    "finansieringsrunda",
    "riskkapital",
    "investering",
    "investerar",
    "börsnoter",
    "börsintroduktion",
    "riktad emission",
  ],
  expansion: [
    "expansion",
    "expander",
    "etabler",
    "nyetablering",
    "filialöppning",
    "ny fabrik",
    "nytt kontor",
  ],
};

/**
 * Matchas bara på ordgräns. `vd` är den enda med en känd kollision —
 * "avdelning" — så det är den enda som behöver skyddas här.
 */
const STEMS_AT_WORD_BOUNDARY: Record<MaterialEventCategory, readonly string[]> = {
  forvarv: [],
  konkurs: [],
  personal: [],
  ledning: ["vd"],
  affar: [],
  kapital: ["ipo"],
  expansion: [],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * `\b` bygger på `\w` och känner inte å, ä, ö — samma lucka som i
 * `relevance.ts`. Lookbehind/lookahead på "inte bokstav eller siffra" gör
 * rätt sak på svenska.
 */
function buildBoundaryPattern(phrase: string): RegExp {
  const escaped = escapeRegExp(phrase);
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu",
  );
}

function boundaryPatternsFor(
  category: MaterialEventCategory,
): ReadonlyArray<{ phrase: string; pattern: RegExp }> {
  return STEMS_AT_WORD_BOUNDARY[category].map((phrase) => ({
    phrase,
    pattern: buildBoundaryPattern(phrase),
  }));
}

const BOUNDARY_PATTERNS: Record<
  MaterialEventCategory,
  ReadonlyArray<{ phrase: string; pattern: RegExp }>
> = {
  forvarv: boundaryPatternsFor("forvarv"),
  konkurs: boundaryPatternsFor("konkurs"),
  personal: boundaryPatternsFor("personal"),
  ledning: boundaryPatternsFor("ledning"),
  affar: boundaryPatternsFor("affar"),
  kapital: boundaryPatternsFor("kapital"),
  expansion: boundaryPatternsFor("expansion"),
};

export interface MaterialEventResult {
  /** Sant när minst en kategori träffade. */
  isMaterial: boolean;
  categories: MaterialEventCategory[];
}

/**
 * Klassar en text (rubrik + ingress, redan gemener) mot de sju
 * händelsekategorierna.
 *
 * Ren ordmatchning, samma avvägning som resten av relevansfiltret: hellre en
 * träff för mycket (en artikel som råkar nämna "avtal" i förbigående) än en
 * missad konkurs. Skärpt handlar om att sålla *volym*, inte om att vara
 * kirurgiskt exakt.
 */
export function classifyMaterialEvent(text: string): MaterialEventResult {
  const haystack = text.toLowerCase();
  const categories: MaterialEventCategory[] = [];

  for (const category of MATERIAL_EVENT_CATEGORIES) {
    const anywhereHit = STEMS_ANYWHERE[category].some((stem) =>
      haystack.includes(stem),
    );
    const boundaryHit = BOUNDARY_PATTERNS[category].some(({ pattern }) =>
      pattern.test(haystack),
    );

    if (anywhereHit || boundaryHit) {
      categories.push(category);
    }
  }

  return { isMaterial: categories.length > 0, categories };
}
