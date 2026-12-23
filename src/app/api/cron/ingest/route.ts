import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { EmailService } from "@/lib/email/EmailService";
import { runIngestWave } from "@/lib/ingest/runIngestWave";
import type { SourceHealthReport } from "@/lib/search/sourceHealth";
import {
  formatErrorCause,
  formatErrorMessage,
} from "@/lib/utils/formatError";

/**
 * Nattvågen — ingest-jobbet i kö-arkitekturen.
 *
 * Körs varannan minut mellan 22 och 05 svensk tid (se vercel.json) och tömmer
 * kön i små batchar. Ingen morgonfönster-gate: varje invokation *ska* arbeta,
 * och en våg som inte hittar förfallna bolag claimar noll rader och kostar
 * ingenting. Mejlas gör det aldrig härifrån — det är deliver-jobbets ansvar,
 * och skiljelinjen är hela poängen med delningen: en trasig mejlväg får inte
 * stoppa insamlingen, och en hängande källa får inte försena mejlen.
 */

// 120 sekunder, inte 300: vågor ska vara små och täta. Med Fluid compute
// debiteras minne för hela instansens livstid, så ett generöst tak på en
// funktion som väntar på nätverk är en ren kostnad — och en våg som inte
// hinner klart lämnar tillbaka sina bolag via leaset.
export const maxDuration = 120;

/**
 * Samma tystnadslarm som morgonkörningen hade — hämtningen bor numera här,
 * alltså bor larmet här. Deliver rör aldrig källorna och kan inte bedöma dem.
 */
function logSourceHealth(health: SourceHealthReport): void {
  for (const source of health.sources) {
    if (source.verdict === "silent" || source.verdict === "failing") {
      console.error(`KÄLLA ${source.source} [${source.verdict}]: ${source.note}`);
    } else if (source.verdict === "throttled") {
      console.warn(`KÄLLA ${source.source} [strypt]: ${source.note}`);
    }
  }

  if (health.healthy) {
    console.log(
      `Källor ok: ${health.sources
        .map((source) => `${source.source}=${source.totalHits}`)
        .join(" ")}`,
    );
  }
}

/**
 * Anropas bara för cron-invokationer — samma mönster som cron/search: en
 * manuell felsökning som fallerar ska inte skicka larm, för då slutar larmet
 * betyda att en natt gick förlorad.
 */
async function notifyRunFailure(
  error: unknown,
  schedule: string | null,
): Promise<void> {
  if (!schedule) {
    return;
  }

  try {
    await EmailService.fromEnv().sendRunFailureAlert({
      message: formatErrorMessage(error),
      cause: formatErrorCause(error),
      schedule,
    });
  } catch (alertError) {
    // Sista utvägen är loggen. Att kasta här hade bytt ut ett fel mot ett
    // annat och dolt det ursprungliga.
    console.error("Failed to send run failure alert:", alertError);
  }
}

/** `?batch=N` går förbi `INGEST_BATCH` för en manuell provkörning. */
function parseBatchOverride(request: Request): number | undefined {
  const raw = new URL(request.url).searchParams.get("batch");

  if (!raw) {
    return undefined;
  }

  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
}

export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);
  if (unauthorized) {
    return unauthorized;
  }

  const cronSchedule = request.headers.get("x-vercel-cron-schedule");

  try {
    // `?kickstart=1` förfaller hela kön nu. Finns för växlingsnatten: backfillen
    // sätter `nextDueAt = lastCheckedAt + 24 h`, vilket efter en morgonkörning
    // hamnar mitt på förmiddagen — timmar efter att nattens vågfönster stängt.
    // Utan knuffen står kön still ett helt dygn och första morgonen efter
    // växlingen blir tom. Rutten är redan hemlighetsskyddad, och att förfalla
    // ett bolag i förtid kostar bara en extra sökning — aldrig ett extra mejl.
    if (new URL(request.url).searchParams.get("kickstart") === "1") {
      const { prisma } = await import("@/lib/prisma");
      const kicked = await prisma.subject.updateMany({
        where: { nextDueAt: { gt: new Date() } },
        data: { nextDueAt: new Date() },
      });
      console.log(`Kickstart: ${kicked.count} bolag förföll nu.`);
    }

    const result = await runIngestWave({
      batchSize: parseBatchOverride(request),
    });

    if (result.processed > 0) {
      logSourceHealth(result.sourceHealth);
    }

    // `?subjects=1` tar med utfallet per bolag. Utelämnas annars: med 80
    // bolag per våg är räkningarna det man jämför mellan två körningar.
    const includeSubjects =
      new URL(request.url).searchParams.get("subjects") === "1";
    const { subjects, ...counters } = result;

    return NextResponse.json({
      ...counters,
      ...(includeSubjects ? { subjects } : {}),
    });
  } catch (error) {
    console.error("Ingest wave failed:", error);

    // Före returen: varje våg som dör ska synas i inkorgen, inte bara i en
    // logg ingen läser förrän en morgon redan blivit tunn.
    await notifyRunFailure(error, cronSchedule);

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
