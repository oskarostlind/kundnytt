/**
 * Vad "rekryterar nu", "upphandling" och "nyheter senaste tiden"
 * betyder — på ett ställe.
 *
 * Tre vyer ställer samma fråga om ett bolag: korten på Start, filtret
 * "Visa bara" på Mina bolag och bolagssidan. Svarar de olika ser det ut som
 * att tjänsten räknar fel ("Rekryterar nu: 7 bolag", men filtret visar 6).
 * Därför bor fönstren och reglerna här, och alla tre läser dem.
 *
 * Ren modul utan IO.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Nyheter räknas som "senaste" i två veckor — samma som mejlets löfte. */
export const NEWS_WINDOW_DAYS = 14;

/**
 * Upphandlingar i 90 dagar. Längre än nyheterna med flit: en avgjord
 * upphandling är säljbar kontext i månader.
 */
export const TED_WINDOW_DAYS = 90;

/**
 * En annons utan sista ansökningsdag räknas som aktiv så här länge efter
 * publicering. JobTech utelämnar datumet för löpande rekrytering, men en
 * annons från i vintras är inte "rekryterar nu".
 */
export const JOB_AD_FALLBACK_DAYS = 42;

export function windowStart(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** Är annonsen aktiv just nu? */
export function isActiveJobAd(
  ad: { deadline: Date | null; publishedAt: Date | null; createdAt?: Date },
  now: Date,
): boolean {
  if (ad.deadline !== null) {
    return ad.deadline.getTime() >= now.getTime();
  }

  const published = ad.publishedAt ?? ad.createdAt ?? null;

  return (
    published !== null &&
    now.getTime() - published.getTime() <= JOB_AD_FALLBACK_DAYS * DAY_MS
  );
}

/** Är upphandlingen färsk nog att visas bland korten och i filtret? */
export function isRecentProcurement(
  notice: { publishedAt: Date | null; createdAt: Date },
  now: Date,
): boolean {
  const date = notice.publishedAt ?? notice.createdAt;

  return date.getTime() >= windowStart(now, TED_WINDOW_DAYS).getTime();
}

/** Ligger nyheten inom nyhetsfönstret? */
export function isRecentNews(
  item: { publishedAt: Date | null; createdAt: Date },
  now: Date,
): boolean {
  const date = item.publishedAt ?? item.createdAt;

  return date.getTime() >= windowStart(now, NEWS_WINDOW_DAYS).getTime();
}

export type ProcurementOutcomeValue = "WON" | "LOST" | "UNKNOWN";

export interface ProcurementLine {
  /** "Vann hos X" / "Förlorade hos X" / "X" — eller null utan köpare och utfall. */
  lead: string | null;
  title: string;
  /** Hela raden, för ställen som bara vill ha en sträng. */
  text: string;
  outcome: ProcurementOutcomeValue | null;
}

/**
 * En upphandlingsrad med utfallet först: vann, förlorade — eller, när vi
 * inte vet, bara köparen.
 */
export function procurementLine(
  outcome: ProcurementOutcomeValue | null | undefined,
  buyerName: string | null | undefined,
  title: string,
): ProcurementLine {
  const buyer = buyerName?.trim() || null;
  const known = outcome === "WON" || outcome === "LOST" ? outcome : null;
  const verb = known === "WON" ? "Vann" : known === "LOST" ? "Förlorade" : null;
  const lead = verb
    ? buyer
      ? `${verb} hos ${buyer}`
      : verb === "Vann"
        ? "Vann upphandling"
        : "Förlorade upphandling"
    : buyer;

  return {
    lead,
    title,
    text: lead ? `${lead}: ${title}` : title,
    outcome: outcome ?? null,
  };
}

/** Bakåtkompatibel kortform: hela raden som sträng. */
export function procurementHeadline(
  buyerName: string | null | undefined,
  title: string,
  outcome: ProcurementOutcomeValue | null = null,
): string {
  return procurementLine(outcome, buyerName, title).text;
}

/**
 * Bolagssidans fönster. Längre än korten på Start: sidan läses inför ett
 * samtal, och "vad har hänt det senaste halvåret/året" är frågan där — men
 * en artikel från 2016 får ändå aldrig stå under "Senaste nytt".
 */
export const COMPANY_NEWS_RECENT_DAYS = 365;
export const COMPANY_PROCUREMENT_RECENT_DAYS = 183;
