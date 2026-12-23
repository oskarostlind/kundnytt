/**
 * Samma nyhet från flera källor, visad som en rad.
 *
 * **Skillnaden mot `clusterByEvent`.** Den klustringen körs i leveransen och
 * letar delade *entiteter* (orter, datum) inom 48 timmar — byggd för en
 * internationell nyhet som skrivs om på två språk. Här är frågan smalare och
 * vanligare: rubriker som är samma mening med små variationer
 * ("kliver in som" / "blir"), eller exakt samma rubrik under två adresser.
 * Därför tokenlikhet över normaliserade rubriker, och ett fönster på fyra
 * dygn: branschpress och pressmeddelandetjänster släpar efter dagspressen
 * med ett par dagar.
 *
 * Ren modul utan IO. Raderna i databasen rörs aldrig — det här är visning.
 */

import { isSameStory } from "@/lib/deliver/contentDedupe";
import { splitTrailingSource } from "@/lib/news/newsSource";
import { isSameFinancialNotice } from "@/lib/search/financialNotice";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hur långt ifrån varandra två publiceringar får ligga och ändå vara samma nyhet. */
const WINDOW_MS = 4 * DAY_MS;

/**
 * Jaccardlikhet som räcker för "samma nyhet".
 *
 * 0,55 och inte högre: "Skrotfrag kliver in som ensam ägare till …" och
 * "Skrotfrag blir ensam ägare till …" delar sex av åtta ord (0,75), och
 * redaktioner byter ofta just ett verb. Inte lägre heller: två olika
 * nyheter om samma bolag delar gärna hälften av orden när bolagsnamnet räknas
 * med — därför räknas det inte med (se `similarityTokens`).
 */
const JACCARD_THRESHOLD = 0.55;

/**
 * Kortaste rubrik (i ord) som får "innehållas" i en annan. Utan golvet hade
 * en rubrik som bara är bolagsnamnet slukat varje artikel om bolaget.
 */
const MIN_CONTAINMENT_TOKENS = 4;

/** En ingress kortare än så här är ett fragment, inte en sammanfattning. */
const MIN_SNIPPET_LENGTH = 40;

/**
 * Funktionsord på svenska och engelska. Kort med flit — ämnesord som
 * "köper" och "ägare" ska räknas, för det är de som bär händelsen.
 */
const STOP_WORDS = new Set([
  "att", "av", "blir", "de", "den", "det", "efter", "eller", "en", "ett",
  "för", "från", "har", "hos", "i", "in", "inte", "med", "mot", "nu", "och",
  "om", "på", "sig", "sin", "sitt", "som", "till", "under", "vid", "är",
  "över", "a", "an", "and", "for", "in", "of", "on", "the", "to", "with",
]);

/** Bolagsformer som inte säger något om vad nyheten handlar om. */
const LEGAL_FORMS = new Set(["ab", "publ", "hb", "kb", "aktiebolag"]);

const STEM_WINDOW_MS = 3 * DAY_MS;

/**
 * Böjningar och avledningar som bär samma händelse, normaliserade till en
 * stam.
 *
 * Samma princip som aliasen i `clusterEvents.ts`: böjningar och
 * substantivformer av *samma* ord, aldrig synonymer. `växa`→`öka` hade slagit
 * ihop "växer i Luleå" med "ökar förlusten".
 */
const EVENT_STEMS = new Map<string, string>([
  ...[
    "växa", "växer", "växte", "vuxit", "växande", "tillväxt", "tillväxten",
  ].map((word) => [word, "växa"] as const),
  ...[
    "öka", "ökar", "ökade", "ökat", "ökning", "ökningen",
  ].map((word) => [word, "öka"] as const),
  ...[
    "minska", "minskar", "minskade", "minskat", "minskning", "minskningen",
  ].map((word) => [word, "minska"] as const),
  ...[
    "expandera", "expanderar", "expanderade", "expanderat", "expansion",
    "expansionen",
  ].map((word) => [word, "expandera"] as const),
  ...[
    "förvärva", "förvärvar", "förvärvade", "förvärvat", "förvärv",
    "förvärvet",
  ].map((word) => [word, "förvärva"] as const),
  ...[
    "varsla", "varslar", "varslade", "varslat", "varsel", "varslet",
  ].map((word) => [word, "varsla"] as const),
  ...[
    "öppna", "öppnar", "öppnade", "öppnat", "öppning", "öppningen",
    "nyöppning",
  ].map((word) => [word, "öppna"] as const),
  ...[
    "lansera", "lanserar", "lanserade", "lanserat", "lansering",
    "lanseringen",
  ].map((word) => [word, "lansera"] as const),
  ...[
    "investera", "investerar", "investerade", "investerat", "investering",
    "investeringen",
  ].map((word) => [word, "investera"] as const),
]);

/**
 * Ord som beskriver *hur* något rapporteras, inte *vad* som händer:
 * "**visar fortsatt** tillväxt", "**fortsätter** växa". De räknas bort ur
 * stamjämförelsen så att formuleringen inte skiljer två rubriker åt.
 */
const FRAMING_WORDS = new Set([
  "visar", "visade", "fortsatt", "fortsatta", "fortsätter", "fortsatte",
  "fortsätta", "igen", "stark", "starkt", "starka", "kraftig", "kraftigt",
  "kraftiga", "fortfarande",
]);

export interface GroupableNews {
  id: string;
  companyId: string;
  /** Används för att räkna bort bolagsnamnet ur likheten. Frivilligt. */
  companyName?: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
  createdAt?: Date;
}

export interface NewsGroup<T extends GroupableNews> {
  /** Raden som visas. */
  lead: T;
  /** Samma nyhet från andra källor, äldst först. Tom för en ensam artikel. */
  others: T[];
}

/**
 * Tar bort källnamnet i slutet av en rubrik: "Titel - Transportnytt",
 * "Titel | INDUSTRInyheter.se". Samma regel som källvisningen
 * (`newsSource.ts`), så att det som visas som källa och det som räknas bort
 * ur likheten alltid är samma sak.
 */
export function stripTrailingSource(title: string): string {
  return splitTrailingSource(title).head;
}

/** Gemener, utan skiljetecken och funktionsord. Ordningen behålls. */
export function normalizeTitleTokens(title: string): string[] {
  return stripTrailingSource(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token));
}

/**
 * Orden som jämförs i likheten: rubriken utan bolagsnamnet.
 *
 * Bolagsnamnet står i nästan varje rubrik om bolaget och drar därför upp
 * likheten mellan två *olika* nyheter. Blir ingenting kvar (rubriken var
 * bara namnet) jämförs hela rubriken i stället.
 */
function similarityTokens(tokens: string[], companyName?: string): Set<string> {
  if (!companyName) {
    return new Set(tokens);
  }

  const nameTokens = new Set(
    normalizeTitleTokens(companyName).filter((token) => !LEGAL_FORMS.has(token)),
  );
  const rest = tokens.filter(
    (token) => !nameTokens.has(token) && !LEGAL_FORMS.has(token),
  );

  return new Set(rest.length > 0 ? rest : tokens);
}

/**
 * Rubrikens händelseord: jämförelseorden utan inramning, med böjningarna
 * normaliserade till sin stam (`EVENT_STEMS`).
 */
function stemTokens(compare: Set<string>): Set<string> {
  const stems = new Set<string>();

  for (const token of compare) {
    if (!FRAMING_WORDS.has(token)) {
      stems.add(EVENT_STEMS.get(token) ?? token);
    }
  }

  return stems;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }

  let shared = 0;

  for (const token of a) {
    if (b.has(token)) {
      shared += 1;
    }
  }

  return shared / (a.size + b.size - shared);
}

function itemTime(item: GroupableNews): number | null {
  const date = item.publishedAt ?? item.createdAt ?? null;

  return date ? date.getTime() : null;
}

/** En ingress som är mer än rubriken en gång till. */
function sensibleSnippetLength(item: GroupableNews): number {
  const snippet = item.snippet?.trim() ?? "";

  if (snippet.length < MIN_SNIPPET_LENGTH) {
    return 0;
  }

  const normalizedSnippet = normalizeTitleTokens(snippet).join(" ");
  const normalizedTitle = normalizeTitleTokens(item.title).join(" ");

  // Google News ingress är ofta rubriken plus publicisten — den tillför
  // ingenting och ska inte vinna lead-platsen på sin längd.
  if (
    normalizedSnippet === normalizedTitle ||
    (normalizedTitle.length > 0 &&
      normalizedSnippet.startsWith(normalizedTitle) &&
      normalizedSnippet.length - normalizedTitle.length < 25)
  ) {
    return 0;
  }

  return snippet.length;
}

/** Äldst först, datumlösa sist, id som slutlig skiljelinje — deterministiskt. */
function compareOldestFirst(a: GroupableNews, b: GroupableNews): number {
  const at = itemTime(a);
  const bt = itemTime(b);

  if (at !== bt) {
    if (at === null) return 1;
    if (bt === null) return -1;
    return at - bt;
  }

  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function pickLead<T extends GroupableNews>(members: T[]): T {
  return [...members].sort((a, b) => {
    const diff = sensibleSnippetLength(b) - sensibleSnippetLength(a);

    return diff !== 0 ? diff : compareOldestFirst(a, b);
  })[0];
}

interface Prepared {
  item: GroupableNews;
  tokens: string[];
  joined: string;
  compare: Set<string>;
  stems: Set<string>;
  time: number | null;
}

/**
 * Två vägar, båda inom `STEM_WINDOW_MS` och bara när båda har datum:
 */
function isSameEvent(a: Prepared, b: Prepared): boolean {
  if (a.time === null || b.time === null) {
    return false;
  }

  if (Math.abs(a.time - b.time) > STEM_WINDOW_MS) {
    return false;
  }

  if (isSameStory(a.item, b.item)) {
    return true;
  }

  if (
    isSameFinancialNotice(noticeOf(a), noticeOf(b))
  ) {
    return true;
  }

  const sharesEventStem = [...a.stems].some(
    (stem) => b.stems.has(stem) && EVENT_STEMS.has(stem),
  );

  return sharesEventStem && jaccard(a.stems, b.stems) >= JACCARD_THRESHOLD;
}

/** Raden som bokslutsjämförelsen vill ha, med samma tidsstämpel som fönstret ovan. */
function noticeOf(prepared: Prepared) {
  return {
    title: prepared.item.title,
    companyName: prepared.item.companyName ?? "",
    publishedAt: prepared.time === null ? null : new Date(prepared.time),
  };
}

function isSameNews(a: Prepared, b: Prepared): boolean {
  if (isSameEvent(a, b)) {
    return true;
  }

  // Saknas datum på båda kan vi inte säga att de ligger nära i tid — men en
  // identisk rubrik är ändå samma nyhet. Saknas det på en räcker det inte.
  if (a.time !== null && b.time !== null) {
    if (Math.abs(a.time - b.time) > WINDOW_MS) {
      return false;
    }
  } else if (a.time !== b.time) {
    return false;
  }

  if (a.joined.length > 0 && a.joined === b.joined) {
    return true;
  }

  if (jaccard(a.compare, b.compare) >= JACCARD_THRESHOLD) {
    return true;
  }

  const [shorter, longer] =
    a.tokens.length <= b.tokens.length ? [a, b] : [b, a];

  return (
    shorter.tokens.length >= MIN_CONTAINMENT_TOKENS &&
    ` ${longer.joined} `.includes(` ${shorter.joined} `)
  );
}

/**
 * Grupperar artiklar som är samma nyhet om samma bolag.
 *
 * Transitiv: liknar A B och B C hamnar alla tre i samma grupp, även om A och
 * C inte liknar varandra direkt — det är precis så en rubrik muterar mellan
 * redaktioner. Grupperna kommer nyast först (efter gruppens senaste
 * publicering), som flödena de visas i.
 */
export function groupDuplicateNews<T extends GroupableNews>(
  items: readonly T[],
): NewsGroup<T>[] {
  const prepared: Prepared[] = items.map((item) => {
    const tokens = normalizeTitleTokens(item.title);
    const compare = similarityTokens(tokens, item.companyName);

    return {
      item,
      tokens,
      joined: tokens.join(" "),
      compare,
      stems: stemTokens(compare),
      time: itemTime(item),
    };
  });

  // Union–find över indexen. Listorna är tiotal till hundratal rader per
  // vy, och jämförelsen görs bara inom samma bolag — kvadratiskt är billigt.
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }

    return index;
  };

  const byCompany = new Map<string, number[]>();

  items.forEach((item, index) => {
    const list = byCompany.get(item.companyId) ?? [];
    list.push(index);
    byCompany.set(item.companyId, list);
  });

  for (const indexes of byCompany.values()) {
    for (let i = 0; i < indexes.length; i += 1) {
      for (let j = i + 1; j < indexes.length; j += 1) {
        const a = indexes[i];
        const b = indexes[j];

        if (find(a) !== find(b) && isSameNews(prepared[a], prepared[b])) {
          parent[find(b)] = find(a);
        }
      }
    }
  }

  const clusters = new Map<number, T[]>();

  items.forEach((item, index) => {
    const root = find(index);
    const list = clusters.get(root) ?? [];
    list.push(item);
    clusters.set(root, list);
  });

  const groups = [...clusters.values()].map((members) => {
    const lead = pickLead(members);

    return {
      lead,
      others: members
        .filter((member) => member !== lead)
        .sort(compareOldestFirst),
    };
  });

  const newest = (group: NewsGroup<T>): number =>
    Math.max(
      ...[group.lead, ...group.others].map(
        (item) => itemTime(item) ?? Number.NEGATIVE_INFINITY,
      ),
    );

  return groups.sort((a, b) => {
    const diff = newest(b) - newest(a);

    if (diff !== 0 && !Number.isNaN(diff)) {
      return diff;
    }

    return a.lead.id < b.lead.id ? -1 : a.lead.id > b.lead.id ? 1 : 0;
  });
}
