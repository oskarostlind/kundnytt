/**
 * Besluten i morgonleveransen, skilda från databasfrågorna som utför dem.
 *
 * Samma uppdelning som `ingestPolicy` och `backfillPolicy`, och här är den
 * som mest motiverad: fönsterräkningen är en detalj som är lätt att
 * hoppa över och dyr att sakna. Ett fel här syns inte som en krasch utan som
 * artiklar som aldrig mejlas till någon — eller som mejlas till alla, två
 * gånger.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * 36 och inte 24: leveransen går en gång per dygn, och en artikel som
 * skapades strax före gårdagens (aldrig skedda) leverans ska inte falla i
 * glappet mellan "för gammal för idag" och "fanns inte igår".
 */
export const FIRST_DELIVERY_LOOKBACK_MS = 36 * HOUR_MS;

export interface DeliveryWindow {
  /** Exklusiv undre gräns: `sinceAt < createdAt <= coveredUntil`. */
  sinceAt: Date;
  coveredUntil: Date;
}

/**
 * Fönstret ett morgonmejl täcker.
 *
 * `sinceAt` ärvs från föregående *täckande* leverans (SENT eller SKIPPED —
 * även en tyst morgon har sett sitt fönster). En morgon som fallerade lämnar
 * ingen täckning efter sig, så nästa morgon ärver den äldre gränsen och blir
 * automatiskt bredare: den missade dagens artiklar rullar in i stället för
 * att tappas.
 */
export function resolveDeliveryWindow(
  previousCoveredUntil: Date | null,
  now: Date,
): DeliveryWindow {
  return {
    sinceAt:
      previousCoveredUntil ??
      new Date(now.getTime() - FIRST_DELIVERY_LOOKBACK_MS),
    coveredUntil: now,
  };
}

/** Statusar som betyder att fönstret faktiskt täcktes. */
export const COVERING_STATUSES = ["SENT", "SKIPPED"] as const;

/**
 * Datumet mejlet gäller, som kalenderdag i Europe/Stockholm.
 *
 * Lagras i en `@db.Date`-kolumn, alltså utan tidszon — därför UTC-midnatt av
 * den svenska kalenderdagen, så att raden läser som samma dag oavsett vilken
 * tidszon den granskas i. `en-CA` ger ISO-formatet (ÅÅÅÅ-MM-DD) direkt.
 */
export function stockholmRunDate(now: Date): Date {
  const isoDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return new Date(`${isoDay}T00:00:00.000Z`);
}

/**
 * Sant när det är lördag eller söndag i Stockholm.
 */
export function isStockholmWeekend(now: Date): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Stockholm",
    weekday: "short",
  }).format(now);

  return weekday === "Sat" || weekday === "Sun";
}

export interface CappedCompanyNews<T> {
  kept: T[];
  /** Rader över taket — de finns kvar i dashboarden. */
  overflow: number;
}

/**
 * Kapar ett bolags NYHETER-rader vid taket, i given ordning (anroparen
 * lägger nyast först). Överskottet räknas så att mejlet kan säga
 * "+N fler om detta bolag" på den sista raden som fick plats.
 */
export function capCompanyNews<T>(
  items: readonly T[],
  cap: number,
): CappedCompanyNews<T> {
  return {
    kept: items.slice(0, Math.max(cap, 0)),
    overflow: Math.max(items.length - Math.max(cap, 0), 0),
  };
}

/**
 * Lease för en påbörjad men aldrig avslutad leverans — samma tiominutersmått
 * som ingest-claimet, av samma skäl: en kraschad körning ska självläka utan
 * att en parallell körning kan dubbelmejla under tiden.
 */
export const DELIVERY_LEASE_MS = 10 * MINUTE_MS;

export type ExistingDeliveryDecision = "skip" | "retry";

/**
 * Vad som ska hända när dagens Delivery-rad redan finns.
 *
 * SENT/SKIPPED: morgonen är avklarad — en omkörning (eller schemats andra
 * invokation, se morningWindow) ska inte mejla igen. FAILED: försök igen, det
 * är hela poängen med att raden finns kvar. PENDING: någon annan körning kan
 * hålla på just nu — rör den bara om claimet är äldre än leaset, då är det en
 * krasch och inte en kollega.
 */
export function decideOnExistingDelivery(
  existing: { status: string; claimedAt: Date | null },
  now: Date,
  options: { reserve?: boolean } = {},
): ExistingDeliveryDecision {
  if (existing.status === "SENT" || existing.status === "SKIPPED") {
    return "skip";
  }

  if (existing.status === "FAILED") {
    return "retry";
  }

  if (options.reserve && existing.claimedAt !== null) {
    return "skip";
  }

  const claimedAt = existing.claimedAt?.getTime();

  return claimedAt != null && now.getTime() - claimedAt < DELIVERY_LEASE_MS
    ? "skip"
    : "retry";
}

export function isBackgroundWatch(watchCreatedAt: Date, sinceAt: Date): boolean {
  return watchCreatedAt.getTime() > sinceAt.getTime();
}
