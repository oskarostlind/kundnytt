import { prisma } from "@/lib/prisma";
import {
  planRejectedHitRows,
  rejectedHitCutoff,
  type RejectedDecision,
} from "@/lib/ingest/rejectedHits";

/**
 * Skriver ett subjekts avvisade träffar till `RejectedHit`.
 *
 * En `createMany` med `skipDuplicates` och högst 50 rader — samma avvisning
 * nästa natt blir en tyst nolla mot `@@unique([subjectKey, url])`. Raden
 * behåller alltså datumet för *första* avvisningen, vilket är vad
 * granskningen vill veta.
 *
 * **Kastar aldrig.** Det här är ett granskningsspår vid sidan av insamlingen,
 * och ett fel här — en databas som hackar, en kod utrullad före migrationen —
 * får inte fälla bolagets insamling eller flytta dess köplats. Felet loggas
 * och funktionen svarar noll.
 */
export async function persistRejectedHits(
  rejected: readonly RejectedDecision[],
  companyName: string,
  subjectKey?: string,
): Promise<number> {
  const rows = planRejectedHitRows(rejected, companyName, { subjectKey });

  if (rows.length === 0) {
    return 0;
  }

  try {
    const { count } = await prisma.rejectedHit.createMany({
      data: rows,
      skipDuplicates: true,
    });

    return count;
  } catch (error) {
    console.error(
      `Avvisade träffar kunde inte sparas för "${companyName}":`,
      error,
    );
    return 0;
  }
}

/**
 * Rensar avvisningar äldre än `REJECTED_HIT_RETENTION_DAYS` (förval 30).
 * Körs i slutet av varje ingest-våg — en `deleteMany` mot `createdAt`-indexet
 * som i normalfallet inte hittar något. Kastar aldrig, av samma skäl som ovan.
 */
export async function pruneRejectedHits(now: Date): Promise<number> {
  try {
    const { count } = await prisma.rejectedHit.deleteMany({
      where: { createdAt: { lt: rejectedHitCutoff(now) } },
    });

    return count;
  } catch (error) {
    console.error("Avvisade träffar kunde inte städas:", error);
    return 0;
  }
}
