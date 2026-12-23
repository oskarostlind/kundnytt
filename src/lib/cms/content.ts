/**
 * Läsvägen från sitecms till kundnytt.se.
 *
 * Tre saker gör den här filen och inget annat:
 *
 * 1. **Cachar.** De publika sidorna är `force-dynamic` (sidhuvudet beror på
 *    inloggningen), och då blir varje `fetch` `no-store` — även
 *    sitecms-next:s taggade anrop. Utan `unstable_cache` hade varje besök på
 *    startsidan gått till sitecms. Med den hämtas innehållet en gång och
 *    ligger kvar tills sitecms anropar `/api/sitecms/revalidate` (taggen
 *    `sitecms`) — eller högst en timme, ifall webhooken tappas: sitecms
 *    försöker bara en gång.
 *
 * 2. **Tål att sitecms är nere.** Timeout på 2,5 s, och varje fel blir
 *    `null`. Anropsställena faller då tillbaka på standardtexterna i
 *    `schema.ts`, som är exakt det sidan visade innan CMS:et kopplades in.
 *    Felet loggas men stoppar aldrig en sidvisning.
 *
 * 3. **Fyller i siffrorna.** Priser och gränser kommer från
 *    `lib/billing/plans.ts`, aldrig från panelen.
 *
 * Nyckeln läses från `CMS_API_KEY` eller `SITECMS_API` (namnet den fick i
 * Vercel). Saknas den körs sidan helt på standardtexterna.
 */

import { unstable_cache } from "next/cache";
import {
  createSitecms,
  seo as sitecmsSeo,
  text as sitecmsText,
  type Content,
  type Post,
  type PostSummary,
  type Seo,
} from "sitecms-next";
import {
  KAMPANJ_MANADER,
  PLANS,
  TEAM_BOLAG_PER_PLATS,
  TEAM_FAKTURA_DAGAR,
  TEAM_MAX_PLATSER,
  TEAM_MIN_PLATSER,
  TEAM_PLATS_PRIS_SEK,
  TRIAL_BOLAG,
  TRIAL_DAGAR,
} from "@/lib/billing/plans";
import { fyllIn, standardtext } from "./text";

export const CMS_TAG = "sitecms";
const TIMEOUT_MS = 2500;
const MAX_ALDER_S = 3600;

function apiKey(): string {
  return (
    process.env.CMS_API_KEY?.trim() ||
    process.env.SITECMS_API?.trim() ||
    process.env.sitecms_api?.trim() ||
    ""
  );
}

function klient() {
  const nyckel = apiKey();
  if (!nyckel) return null;
  return createSitecms({
    apiUrl: process.env.CMS_API_URL?.trim() || "https://sitecms.se",
    site: process.env.CMS_SITE?.trim() || "kundnytt",
    apiKey: nyckel,
    tag: CMS_TAG,
    fetch: (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }),
  });
}

const cachat = { tags: [CMS_TAG], revalidate: MAX_ALDER_S };

const innehallCachat = unstable_cache(
  async () => klient()!.getContent(),
  ["sitecms", "content"],
  cachat,
);
const inlaggCachat = unstable_cache(
  async () => klient()!.getPosts(),
  ["sitecms", "posts"],
  cachat,
);
const inlaggetCachat = unstable_cache(
  async (slug: string) => klient()!.getPost(slug),
  ["sitecms", "post"],
  cachat,
);

/**
 * Kör ett cachat anrop, men bara när en nyckel finns — annars hade
 * "ingen nyckel" cachats i en timme efter att nyckeln lagts in. Fel cachas
 * inte av `unstable_cache`, så nästa besök försöker igen.
 */
async function forsok<T>(vad: string, anrop: () => Promise<T>): Promise<T | null> {
  if (!apiKey()) return null;
  try {
    return await anrop();
  } catch (fel) {
    console.error(`[sitecms] ${vad} misslyckades, visar standardinnehåll:`, fel);
    return null;
  }
}

export function hamtaInnehall(): Promise<Content | null> {
  return forsok("content", innehallCachat);
}

export async function hamtaInlagg(): Promise<PostSummary[]> {
  return (await forsok("posts", inlaggCachat)) ?? [];
}

/** `undefined` = sitecms svarade inte; `null` = inlägget finns inte. */
export async function hamtaInlagget(slug: string): Promise<Post | null | undefined> {
  if (!apiKey()) return null;
  try {
    return await inlaggetCachat(slug);
  } catch (fel) {
    console.error(`[sitecms] post ${slug} misslyckades:`, fel);
    return undefined;
  }
}

/** Värdena som `{namn}` i CMS-texterna byts mot. */
export const PLATSHALLARE: Record<string, string | number> = {
  trialDagar: TRIAL_DAGAR,
  trialBolag: TRIAL_BOLAG,
  startPris: PLANS.START.prisSek,
  startBolag: PLANS.START.bolag,
  proffsPris: PLANS.PROFFS.prisSek,
  proffsBolag: PLANS.PROFFS.bolag,
  kampanjManader: KAMPANJ_MANADER,
  teamPlatsPris: TEAM_PLATS_PRIS_SEK,
  teamMinPlatser: TEAM_MIN_PLATSER,
  teamMaxPlatser: TEAM_MAX_PLATSER,
  teamBolagPerPlats: TEAM_BOLAG_PER_PLATS,
  teamFakturaDagar: TEAM_FAKTURA_DAGAR,
};

/**
 * Text för ett fält: värdet i sitecms om det finns, annars standardtexten
 * ur schemat — med platshållarna ifyllda i båda fallen.
 */
export function cmsText(
  innehall: Content | null,
  sida: string,
  nyckel: string,
): string {
  const reserv = standardtext(sida, nyckel);
  const text = innehall ? sitecmsText(innehall, sida, nyckel, reserv) : reserv;
  return fyllIn(text, PLATSHALLARE);
}

/** SEO-fälten för en sida, med tomma värden borttagna. */
export function cmsSeo(innehall: Content | null, sida: string): Partial<Seo> {
  const s = innehall ? sitecmsSeo(innehall, sida) : null;
  return {
    title: s?.title?.trim() ? fyllIn(s.title, PLATSHALLARE) : undefined,
    description: s?.description?.trim()
      ? fyllIn(s.description, PLATSHALLARE)
      : undefined,
    ogImage: s?.ogImage?.trim() || undefined,
  };
}
