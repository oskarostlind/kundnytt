import { significantNameTokens } from "@/lib/search/companyQuery";

/**
 * Bokslutsnotiser — lokalpressens autogenererade rader om ett bolags
 * årsredovisning.
 *
 * Generatorn har ett fåtal mallar, och det är mallens **ämne** och
 * **riktning** som bär händelsen:
 *
 *  - lönsamhet mot branschen — *"slår branschsnittet"*, *"bland de bästa i
 *    branschen"*, *"få företag var vassare än …"*
 *  - resultat — *"negativt resultat"*, *"resultatkurvan är negativ"*,
 *    *"röda tal"*, *"kraftig resultatökning"*
 *  - intäkt/omsättning — *"intäkten upp/ner"*, *"sjunkande intäkt"*,
 *    *"intäkterna på stadiga nivåer"*
 *  - året — *"utmanande år igen"*, *"stabilt år"*
 *  - redovisningen klar — *"så gick det för företaget"*, *"här är
 *    siffrorna"*
 *
 * Samma bolag, samma ämne och samma riktning inom tre dygn är samma nyhet
 * (`isSameFinancialNotice`). **Motsatt riktning slås aldrig ihop**: "Intäkten
 * upp för Grus & Cement" och "… redovisar sjunkande intäkt" är två olika
 * årsredovisningar, även om de skulle råka komma nära varandra.
 *
 * Avsiktligt snävt: bara rubriken läses, och rubriken måste vara en notis —
 * högst `MAX_FREE_WORDS` ord får stå kvar när bolagsnamnet, mallorden och
 * siffrorna räknats bort. *"Volvo ökar omsättningen i Kina efter
 * jätteorder från …"* är en nyhet med eget innehåll, inte en mall, och ska
 * aldrig slukas av en annan omsättningsrubrik om samma bolag.
 *
 * Används på tre ställen: som korroboration i relevansfiltret (en
 * bokslutsnotis om ett bolag med vardagsordsnamn handlar om bolaget, se
 * `scoreHit`), i ihopslagningen på bolagssidan och i mejlet
 * (`groupDuplicateNews`, `clusterByEvent`) och i leveransminnet.
 */

export type NoticeTopic =
  | "lonsamhet"
  | "resultat"
  | "intakt"
  | "aret"
  | "redovisning";

export type NoticeDirection = "upp" | "ner" | "stabil" | "neutral" | "blandad";

export interface FinancialNotice {
  topic: NoticeTopic;
  direction: NoticeDirection;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hur långt ifrån varandra två skrivningar av samma notis får ligga. */
export const FINANCIAL_NOTICE_WINDOW_MS = 3 * DAY_MS;

const MAX_FREE_WORDS = 3;

const TOPIC_PATTERNS: readonly { topic: NoticeTopic; pattern: RegExp }[] = [
  {
    topic: "lonsamhet",
    pattern:
      /branschsnitt|branschgenomsnitt|bästa i branschen|vassare än|(?<![\p{L}])(rörelse)?marginal/u,
  },
  { topic: "resultat", pattern: /resultat|vinst|förlust|röda tal/u },
  { topic: "intakt", pattern: /intäkt|omsättning/u },
  {
    topic: "aret",
    pattern: /(utmanande|tufft|tuff|svårt|stabilt|starkt|rekord)\s+år(?![\p{L}])/u,
  },
  {
    topic: "redovisning",
    pattern: /redovisningen\s+(är\s+)?klar|årsredovisning|siffrorna|så gick det för/u,
  },
];

const UP_PATTERN =
  /ökar|ökad|ökat|ökade|ökande|ökning|växer|växa|växte|tillväxt|bättrad|förbättr|stiger|(?<![\p{L}])steg(?![\p{L}])|lyft|(?<![\p{L}])upp(åt)?(?![\p{L}])|positiv|slår branschsnittet|bästa i branschen|vassare|god marginal|solid|starkt|rekord/u;

const DOWN_PATTERN =
  /minsk|sjunk|tappa|nedgång|nedåt|negativ|förlust|röda tal|faller|föll|backar|rasar|försämr|(?<![\p{L}])(ner|ned)(?![\p{L}])|utmanande|tufft|tuff|svårt|under branschsnittet|sämre än/u;

const FLAT_PATTERN = /stabil|stadig|oförändr/u;

const SPORT_PATTERN =
  /(?<![\p{L}])[uj]\d{2}(?![\p{L}\p{N}])|(?<![\p{L}])mot(?![\p{L}])|match|derby|straff|seger|vinstsvit|poäng|säsong/u;

/**
 * Mallens fyllnadsord. De bär ingen händelse och räknas därför inte som
 * "eget innehåll" i rubriken — se `MAX_FREE_WORDS`.
 */
const TEMPLATE_WORDS = new Set([
  "för", "i", "på", "av", "med", "som", "är", "var", "det", "de", "en",
  "ett", "och", "men", "till", "från", "efter", "så", "här", "nu", "ser",
  "ut", "gick", "igen", "nytt", "ny", "nya", "god", "bra", "kraftig",
  "kraftigt", "rejält", "knapp", "fortsätter", "fortsatt", "visar",
  "redovisar", "rapporterar", "slår", "klar", "få", "företag", "företaget",
  "bolaget", "fjol", "året", "år", "procent", "tredje", "andra", "följd",
  "viktigaste", "nivåer", "nivå", "siffror", "långt", "ifrån", "bland",
  "bästa", "branschen", "än", "tal", "röda",
]);

const LEGAL_FORMS = new Set(["ab", "publ", "hb", "kb", "aktiebolag"]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/** Rubrikens ord som varken är bolagsnamn, mallord, ämne, riktning eller tal. */
function freeWordCount(title: string, companyName: string): number {
  const nameTokens = significantNameTokens(companyName);
  let free = 0;

  for (const word of words(title)) {
    if (
      TEMPLATE_WORDS.has(word) ||
      LEGAL_FORMS.has(word) ||
      /^\d+$/u.test(word) ||
      nameTokens.some(
        (token) => word.startsWith(token) && word.length - token.length <= 2,
      ) ||
      TOPIC_PATTERNS.some(({ pattern }) => pattern.test(word)) ||
      UP_PATTERN.test(word) ||
      DOWN_PATTERN.test(word) ||
      FLAT_PATTERN.test(word)
    ) {
      continue;
    }

    free += 1;
  }

  return free;
}

/**
 * Ämne och riktning för en bokslutsnotis, eller null när rubriken inte är
 * en. Läser bara rubriken.
 */
export function classifyFinancialNotice(
  title: string,
  companyName: string,
): FinancialNotice | null {
  const text = title.toLowerCase();
  const topic = TOPIC_PATTERNS.find(({ pattern }) => pattern.test(text))?.topic;

  if (!topic || SPORT_PATTERN.test(text)) {
    return null;
  }

  if (freeWordCount(title, companyName) > MAX_FREE_WORDS) {
    return null;
  }

  const up = UP_PATTERN.test(text);
  const down = DOWN_PATTERN.test(text);

  const direction: NoticeDirection =
    up && down
      ? "blandad"
      : up
        ? "upp"
        : down
          ? "ner"
          : FLAT_PATTERN.test(text)
            ? "stabil"
            : "neutral";

  return { topic, direction };
}

/** Sant när rubriken är en bokslutsnotis om bolaget. */
export function isFinancialNotice(title: string, companyName: string): boolean {
  return classifyFinancialNotice(title, companyName) !== null;
}

export interface NoticeItem {
  title: string;
  companyName: string;
  publishedAt: Date | null;
}

/**
 * Samma bokslutsnotis i två skrivningar: samma bolag (anroparen jämför bara
 * inom bolaget), samma ämne, samma riktning och högst tre dygn mellan
 * publiceringarna. Utan datum på båda kan det inte avgöras — då nej.
 *
 * "Blandad" riktning slås aldrig ihop: en rubrik som både ökar och minskar
 * är inte mallmässig nog för att likställas med en annan.
 */
export function isSameFinancialNotice(a: NoticeItem, b: NoticeItem): boolean {
  if (!a.publishedAt || !b.publishedAt) {
    return false;
  }

  if (
    Math.abs(a.publishedAt.getTime() - b.publishedAt.getTime()) >
    FINANCIAL_NOTICE_WINDOW_MS
  ) {
    return false;
  }

  const left = classifyFinancialNotice(a.title, a.companyName);

  if (!left || left.direction === "blandad") {
    return false;
  }

  const right = classifyFinancialNotice(b.title, b.companyName);

  return (
    right !== null &&
    left.topic === right.topic &&
    left.direction === right.direction
  );
}
