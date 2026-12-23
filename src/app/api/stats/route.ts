import { NextResponse } from "next/server";
import { verifyStatsToken } from "@/lib/stats/auth";
import { collectStats } from "@/lib/stats/collect";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

/**
 * Aggregerade tal för Mission Control (marketing-portalen).
 *
 *   GET /api/stats   Authorization: Bearer <STATS_TOKEN>
 *
 * Kontrakt v1, se `src/lib/stats/contract.ts`. Bara räkningar och belopp —
 * inga mejl, namn eller id:n. Grinden är första raden i kroppen; inget läses
 * innan den svarat.
 */

const NO_STORE = { "cache-control": "no-store" };

export async function GET(request: Request): Promise<NextResponse> {
  if (!verifyStatsToken(request)) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    const stats = await collectStats();
    return NextResponse.json(stats, { headers: NO_STORE });
  } catch (err) {
    // Databasen är den enda källan som kan fälla svaret; Stripe ger varningar.
    console.error("[stats] insamlingen misslyckades", err);
    return NextResponse.json({ error: "db" }, { status: 503, headers: NO_STORE });
  }
}
