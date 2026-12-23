import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import {
  runBackfillPage,
  verifyBackfill,
} from "@/lib/backfill/backfillSubjects";
import { formatErrorMessage } from "@/lib/utils/formatError";

export const maxDuration = 300;

/**
 * Steg B i kö-arkitekturen — flytten av befintlig data till
 * kö-modellen, körd som en skyddad rutt.
 *
 * **Varför en rutt och inte ett skript.** `prisma db seed` fungerar inte från
 * arbetsmiljön: `node_modules` är installerat för Windows, så `tsx` och
 * `esbuild` saknar Linux-binär. En rutt körs där koden ändå kör, mot rätt
 * databas, med rätt miljövariabler — och den går att köra om från vilken
 * maskin som helst utan att någon behöver ha ett utvecklingsläge uppsatt.
 *
 * **Skyddad med `CRON_SECRET`**, samma som morgonjobbet. Rutten skriver inget
 * som inte redan finns, men den läser hela databasen, och det räcker för att
 * den inte ska ligga öppen. `?secret=` stöds eftersom verktyg som hämtar
 * URL:er inte kan sätta headers.
 *
 * Två anrop:
 *
 *   GET /api/admin/backfill?secret=…&limit=200[&cursor=…]   — kör en sida
 *   GET /api/admin/backfill?secret=…&verify=1               — bara räkningarna
 *
 * Rutinen är att köra sidorna tills `done: true`, och **sedan köra om från
 * början**. Andra vändan ska ge noll skapade rader i varje kolumn. Det är den
 * kontrollen som faktiskt bevisar att backfillen är idempotent — samma metod
 * som avslöjade att Bings `tid`-länkar satte dedupliceringen ur spel.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const params = new URL(request.url).searchParams;

  try {
    if (params.get("verify") === "1") {
      return NextResponse.json(await verifyBackfill());
    }

    const rawLimit = Number(params.get("limit"));
    const cursor = params.get("cursor");

    const result = await runBackfillPage({
      limit: Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined,
      cursor: cursor && cursor.length > 0 ? cursor : null,
    });

    return NextResponse.json(result);
  } catch (error) {
    // Loggas fullt ut och svarar kort. En backfill som fallerar halvvägs är
    // ofarlig — nästa körning tar om samma sida — men orsaken måste synas.
    console.error("Backfill failed:", error);

    return NextResponse.json(
      { error: formatErrorMessage(error) },
      { status: 500 },
    );
  }
}
