import { PROCUREMENT_OUTCOME_MIGRATION } from "@/lib/deliver/procurementPolicy";
import { withDbRetry } from "@/lib/db/withDbRetry";
import { prisma } from "@/lib/prisma";

/**
 * När migrationen med `ProcurementNotice.outcome` kördes — gränsen före
 * vilken ingen upphandling någonsin mejlas (se `procurementPolicy.ts`).
 *
 * Läses ur Prismas egen migrationslogg i stället för att skrivas in som ett
 * datum i koden: driftsättningsdagen är inte känd när koden skrivs, och ett
 * gissat datum blir antingen för tidigt (gamla rader mejlas) eller för sent
 * (nya tappas). Null — tabellen saknas, migrationen inte körd eller frågan
 * fallerar — betyder att inga upphandlingar mejlas: säkert håll att falla åt.
 */
export async function resolveProcurementMailableSince(): Promise<Date | null> {
  try {
    const rows = await withDbRetry(
      () => prisma.$queryRaw<{ epoch: number | string | null }[]>`
        SELECT EXTRACT(EPOCH FROM finished_at)::float8 AS epoch
        FROM "_prisma_migrations"
        WHERE migration_name = ${PROCUREMENT_OUTCOME_MIGRATION}
          AND rolled_back_at IS NULL
          AND finished_at IS NOT NULL
        ORDER BY finished_at DESC
        LIMIT 1`,
      { label: "deliver/upphandlingsspärr" },
    );
    const epoch = Number(rows[0]?.epoch);

    return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : null;
  } catch (error) {
    console.error("Kunde inte läsa migrationsloggen för upphandlingsspärren:", error);
    return null;
  }
}
