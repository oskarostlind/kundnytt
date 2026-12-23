/**
 * Webhooken sitecms anropar varje gång något sparas i panelen.
 *
 * Kroppen är `{ secret }`. Hemligheten jämförs i konstant tid mot
 * `CMS_REVALIDATE_SECRET`, och taggen `sitecms` töms — både sitecms-next:s
 * egna fetch-anrop och `unstable_cache` i `lib/cms/content.ts` bär den, så
 * nästa sidvisning hämtar det nya innehållet.
 *
 * URL:en i sitecms ska vara den slutliga, `https://www.kundnytt.se/...`:
 * sitecms följer inte omdirigeringar, och apex 301:ar till www.
 */
export { POST } from "sitecms-next/revalidate";
