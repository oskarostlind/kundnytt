import { splitCompanyName } from "@/lib/search/companyQuery";

/**
 * Gissar och verifierar bolagets egen webbplats, för logotypens skull.
 *
 * Verifieringen är medvetet svag (svarar den, är den HTML?) och inte "är det
 * här verkligen bolagets sajt?". Kostnaden för fel är en felaktig favicon i en
 * faktaruta, inte ett felaktigt påstående i ett mejl — det tål en gissning,
 * till skillnad från upphandlingssökningen som kräver organisationsnummer.
 */

const REQUEST_TIMEOUT_MS = 6_000;

const USER_AGENT =
  "KundnyttBot/1.0 (+https://kundnytt.se) logotypuppslag";

/** Domänled av varumärket: gemener, åäö förenklat, inget utom [a-z0-9-]. */
export function domainCandidateFromBrand(brand: string): string | null {
  const slug = brand
    .toLowerCase()
    .replace(/å|ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/é/g, "e")
    .replace(/&/g, "")
    .replace(/[^a-z0-9- ]/g, "")
    .trim()
    .replace(/\s+/g, "");

  return slug.length >= 3 ? slug : null;
}

/** Gissningarna i den ordning de prövas. Först träff vinner. */
export function websiteCandidates(companyName: string): string[] {
  const { brand } = splitCompanyName(companyName);
  const slug = domainCandidateFromBrand(brand);

  if (!slug) {
    return [];
  }

  return [`${slug}.se`, `${slug}.com`];
}

async function respondsWithHtml(
  domain: string,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // GET och inte HEAD: förvånansvärt många småbolagssajter svarar 405 på
    // HEAD, och kroppen läses ändå aldrig.
    const response = await fetchImpl(`https://${domain}/`, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!response.ok) {
      return false;
    }

    const contentType = response.headers.get("content-type") ?? "";

    return contentType.includes("text/html");
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export interface ResolvedWebsite {
  website: string;
  logoUrl: string;
}

/**
 * Faviconen serveras via vår egen proxy (/api/logo), inte direkt från
 * ikontjänsten: sajtens CSP är `img-src 'self'` med flit, och en extern
 * bildadress i databasen hade varit en URL som aldrig får lov att renderas.
 * Proxyn hämtar från Googles s2-tjänst på serversidan (se api/logo/route.ts).
 */
export function logoUrlForDomain(domain: string): string {
  return `/api/logo?d=${encodeURIComponent(domain)}`;
}

/**
 * Första gissade domänen som svarar, eller `null`. Kastar aldrig — en
 * logotyp är aldrig värd att fälla en berikningskörning för.
 */
export async function resolveWebsite(
  companyName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedWebsite | null> {
  for (const domain of websiteCandidates(companyName)) {
    if (await respondsWithHtml(domain, fetchImpl)) {
      return { website: domain, logoUrl: logoUrlForDomain(domain) };
    }
  }

  return null;
}
