/**
 * Besluten i ingest-vågen, skilda från databasfrågorna som utför dem.
 *
 * Samma uppdelning och samma skäl som `backfillPolicy` mot `backfillSubjects`:
 * modulerna som rör Prisma går inte att ladda i en testkörning utan databas,
 * och besluten här är precis de som går fel *tyst* — en våg som räknar fel
 * lease ser ut att fungera ända tills två vågor söker samma bolag samtidigt,
 * och en kadens som aldrig växlar till 48 timmar syns bara som en räkning på
 * en faktura.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Batchstorleken är takten mot källorna.
 * 80 bolag varannan minut är ~1 anrop/s per värd, och det är den siffran
 * som ska stå i en miljövariabel och gå att vrida på utan deploy.
 */
const DEFAULT_BATCH = 80;

/**
 * Taket skyddar mot ett felskrivet `INGEST_BATCH=8000`: en våg som claimar
 * tusentals bolag hinner inte söka dem på 120 sekunder, och alla claimade
 * som inte hanns med får vänta ut sitt lease i onödan.
 */
const MAX_BATCH = 500;

export function resolveIngestBatchSize(
  raw: string | undefined = process.env.INGEST_BATCH,
): number {
  const parsed = Number(raw);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_BATCH;
  }

  return Math.min(Math.floor(parsed), MAX_BATCH);
}

/**
 * Leaset uttrycks i `nextDueAt`, inte i en egen mekanism: claimet flyttar
 * fram förfallotiden tio minuter, så en våg som kraschar mitt i lämnar
 * tillbaka sina bolag av sig själv när tiden gått — nästa våg ser dem som
 * förfallna igen. Tio minuter är fem vågintervall: gott om marginal över
 * funktionens 120 sekunder, kort nog att en kraschnatt inte tappar timmar.
 */
export const CLAIM_LEASE_MS = 10 * MINUTE_MS;

export function claimLeaseUntil(now: Date): Date {
  return new Date(now.getTime() + CLAIM_LEASE_MS);
}

/**
 * Kadensratten: ett bolag som inte gett en enda
 * träff på 60 dagar sätts på varannandagskadens. Ingen märker skillnaden —
 * ett bolag utan träffar på två månader ger sällan en i morgon — men halva
 * beståndet på 48 timmar är ~1,5× kapacitet utan en enda extra anropssekund.
 */
export const QUIET_AFTER_MS = 60 * DAY_MS;
export const ACTIVE_INTERVAL_MS = 24 * HOUR_MS;
export const QUIET_INTERVAL_MS = 48 * HOUR_MS;

/**
 * När bolaget ska sökas nästa gång efter en lyckad sökning.
 *
 * `lastHitAt` är den senaste artikelns eller annonsens `createdAt` — när
 * tjänsten senast *hittade* något, inte när artikeln publicerades. Ett
 * publiceringsdatum kan saknas eller vara backdaterat; fyndtidpunkten är vår
 * egen klocka och kan inte ljuga.
 */
export function nextDueAfterSuccess(now: Date, lastHitAt: Date | null): Date {
  const quiet =
    lastHitAt === null || now.getTime() - lastHitAt.getTime() >= QUIET_AFTER_MS;

  return new Date(now.getTime() + (quiet ? QUIET_INTERVAL_MS : ACTIVE_INTERVAL_MS));
}

/**
 * Backoff vid fel: `2^failureCount` timmar, tak ett dygn — kolumnkommentaren
 * i schemat är regeln, det här är bara dess aritmetik. `failureCount` är det
 * *nya* värdet, alltså efter uppräkningen: första felet ger 2 timmar, inte 1,
 * så att en enstaka hicka inte bränner bolaget igen i nästa våg.
 */
export function nextDueAfterFailure(now: Date, failureCount: number): Date {
  const backoffMs = Math.min(
    Math.pow(2, Math.max(failureCount, 0)) * HOUR_MS,
    DAY_MS,
  );

  return new Date(now.getTime() + backoffMs);
}
