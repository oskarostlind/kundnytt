/**
 * Hur en enskild artikel presenteras i morgonmejlet.
 *
 * Egen modul, skild från mallen, av samma skäl som `morningSummaryCopy`: det
 * här är de beslut som kan få mejlet att *ljuga* eller att se slarvigt ut, och
 * de ska gå att testa utan att rendera React.
 */

const MS_PER_DAY = 86_400_000;

/**
 * Hur gammal en artikel får vara innan mejlet säger det rakt ut.
 *
 * Två veckor och inte ett dygn: nyhetsflödena släpar, och en artikel från i
 * förrgår är fortfarande färsk för någon som inte sett den. Först när
 * avståndet blir sådant att en läsare skulle bli förvånad är åldern värd
 * plats i mejlet.
 */
const AGE_LABEL_THRESHOLD_DAYS = 14;

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tar bort publicistens namn från slutet av en normaliserad sträng.
 *
 * Google News `<description>` är rubriken följd av publicisten utan
 * avskiljare — "Skellefteåstjärnan har krympt pt.se". `stripSourceSuffix` i
 * RssFeedService städar rubriken, men bara när formen är " - Publicist";
 * beskrivningen har ingen avskiljare alls och passerar därför.
 */
function stripTrailingPublisher(
  normalized: string,
  sourceName: string | null | undefined,
): string {
  if (!sourceName) {
    return normalized;
  }

  const suffix = normalizeForComparison(sourceName);

  if (!suffix || !normalized.endsWith(suffix)) {
    return normalized;
  }

  return normalized.slice(0, -suffix.length).trim();
}

/**
 * Ingressen, eller `null` när den inte tillför något utöver rubriken.
 *
 * Två fall behandlas som "tillför inget":
 *
 * 1. Ingressen *är* rubriken, med eller utan publicistens namn på slutet.
 * 2. Rubriken ryms i ingressen och det som blir över är ett fragment (färre än
 *    fyra ord). Då är resten en avhuggen mening, inte en sammanfattning.
 *
 * Den gamla reservtexten ("Ingen beskrivning tillgänglig för denna artikel")
 * är också borta. Ett tomt fält är inte värt en rad som säger att fältet är
 * tomt.
 */
export function resolveArticleSnippet(
  title: string,
  snippet: string | null | undefined,
  sourceName?: string | null,
): string | null {
  const trimmed = snippet?.trim();

  if (!trimmed) {
    return null;
  }

  const normalizedTitle = normalizeForComparison(title);
  const normalizedSnippet = stripTrailingPublisher(
    normalizeForComparison(trimmed),
    sourceName,
  );

  if (!normalizedSnippet || normalizedSnippet === normalizedTitle) {
    return null;
  }

  if (normalizedTitle && normalizedSnippet.startsWith(normalizedTitle)) {
    const remainder = normalizedSnippet.slice(normalizedTitle.length).trim();

    if (remainder.split(" ").filter(Boolean).length < 4) {
      return null;
    }
  }

  return trimmed;
}

/**
 * Åldern på en artikel, i klartext — eller `null` när den är färsk nog att
 * inte behöva kommenteras.
 *
 * Fönstret rörs inte. Det är copyn som ska säga sanningen, inte urvalet som
 * ska krympas.
 */
export function describeArticleAge(
  publishedAt: Date | null,
  now: Date = new Date(),
  thresholdDays: number = AGE_LABEL_THRESHOLD_DAYS,
): string | null {
  if (!publishedAt) {
    return null;
  }

  const ageDays = Math.floor(
    (now.getTime() - publishedAt.getTime()) / MS_PER_DAY,
  );

  if (ageDays < thresholdDays) {
    return null;
  }

  if (ageDays < 60) {
    return `${ageDays} dagar gammal`;
  }

  const months = Math.floor(ageDays / 30);

  return months === 1 ? "1 månad gammal" : `${months} månader gammal`;
}

/**
 * Texten på länken under en artikel.
 *
 * "Läs originalartikel" var osant för i stort sett varje träff: Google News
 * nyare artikel-ID:n är krypterade, så `resolveGoogleNewsUrl` kan inte gräva
 * fram publicistens adress och länken pekar på news.google.com. Att lova
 * originalet och leverera en mellanlandning är en liten lögn, men det är den
 * sortens detalj en läsare noterar och sedan litar mindre på resten för.
 */
export function resolveArticleLinkLabel(url: string): string {
  let host: string;

  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "Läs originalartikel →";
  }

  return host === "news.google.com" || host.endsWith(".news.google.com")
    ? "Läs via Google Nyheter →"
    : "Läs originalartikel →";
}
