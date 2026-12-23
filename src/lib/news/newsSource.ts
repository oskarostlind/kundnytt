/**
 * Vem som skrev artikeln — inte vem som förmedlade den.
 *
 *  - i rubriken, som "Rubrik - Dalademokraten" (äldre rader, eller när
 *    `stripSourceSuffix` inte kände till källan), eller
 *  - i ingressen, som Google News bygger som "Rubrik Dalademokraten" utan
 *    avskiljare.
 *
 * Regeln: en riktig adress vinner (domänen), annars publicisten ur rubrik
 * eller ingress, annars ingen källa alls — hellre tomt än "news.google.com".
 *
 * Ren modul utan IO. `splitTrailingSource` delas med dubblettgrupperingen,
 * så att "samma rubrik från två publicister" och "rubrik utan publicist" ser
 * likadana ut för båda.
 */

/** Värdar som förmedlar andras artiklar och aldrig själva är källan. */
const AGGREGATOR_HOSTS = ["news.google.com", "bing.com", "msn.com", "news.yahoo.com"];

/** Längsta publicistnamn vi tror på (ord). "Hela Hälsingland" ja, en bisats nej. */
const MAX_SOURCE_WORDS = 4;

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isAggregatorUrl(url: string): boolean {
  const host = hostOf(url);

  return (
    host !== null &&
    AGGREGATOR_HOSTS.some((aggregator) => host === aggregator || host.endsWith(`.${aggregator}`))
  );
}

function looksLikeSourceName(tail: string): boolean {
  const trimmed = tail.trim();
  const words = trimmed.split(/\s+/);

  return (
    trimmed.length > 0 &&
    words.length <= MAX_SOURCE_WORDS &&
    (/^\p{Lu}/u.test(trimmed) || /\.[a-z]{2,}$/i.test(trimmed))
  );
}

/**
 * Delar "Rubrik - Källa" / "Rubrik | Källa" i rubrik och källa.
 *
 * Bara när sista ledet ser ut som ett namn — högst fyra ord och versal i
 * början, eller en domän. "Målare föll från stege – skadade foten" har ett
 * tankstreck men ingen källa.
 */
export function splitTrailingSource(title: string): { head: string; source: string | null } {
  const match = title.match(/^(.*\S)\s+[-|–—]\s+([^-|–—]+)$/u);

  if (!match || !looksLikeSourceName(match[2])) {
    return { head: title.trim(), source: null };
  }

  return { head: match[1].trim(), source: match[2].trim() };
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLocaleLowerCase("sv");
}

/**
 * Publicisten ur en Google News-ingress: "Rubrik Publicist". Bara när
 * ingressen börjar med rubriken och resten är kort nog att vara ett namn.
 */
function sourceFromSnippet(title: string, snippet: string | null): string | null {
  if (!snippet) {
    return null;
  }

  const cleanSnippet = snippet.replace(/\s+/g, " ").trim();
  const cleanTitle = title.replace(/\s+/g, " ").trim();

  if (!normalize(cleanSnippet).startsWith(normalize(cleanTitle))) {
    return null;
  }

  const rest = cleanSnippet.slice(cleanTitle.length).replace(/^[\s\-|–—·:]+/u, "");

  return rest.length > 0 && looksLikeSourceName(rest) ? rest : null;
}

export interface NewsSource {
  /** Rubriken att visa — utan " - Publicist" när den delen blev källan. */
  headline: string;
  /** Publicistens namn eller domän, eller null när den inte går att veta. */
  source: string | null;
}

export function resolveNewsSource(item: {
  title: string;
  snippet: string | null;
  url: string;
}): NewsSource {
  const { head, source: fromTitle } = splitTrailingSource(item.title);

  if (!isAggregatorUrl(item.url)) {
    // En riktig adress: domänen är källan. Ett kvarglömt " - Publicist" i
    // rubriken tas bort ändå — det är samma uppgift en gång till.
    return { headline: head, source: hostOf(item.url) };
  }

  if (fromTitle) {
    return { headline: head, source: fromTitle };
  }

  return { headline: head, source: sourceFromSnippet(head, item.snippet) };
}

/** Bara källan, för ställen där rubriken visas på annat håll. */
export function sourceLabelFor(item: {
  title: string;
  snippet: string | null;
  url: string;
}): string | null {
  return resolveNewsSource(item).source;
}
