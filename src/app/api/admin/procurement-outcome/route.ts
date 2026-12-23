import { NextResponse } from "next/server";
import { isAdminDenied, requireAdminApi } from "@/lib/admin/guard";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { resolveProcurementMailableSince } from "@/lib/procurement/mailCutoff";
import {
  parseBackfillScope,
  runOutcomeBackfillPage,
} from "@/lib/procurement/outcomeBackfill";
import { prismaOutcomeBackfillRepo } from "@/lib/procurement/outcomeBackfillRepo";
import { fetchNoticesByPublicationNumber } from "@/lib/procurement/TedService";
import { formatErrorMessage } from "@/lib/utils/formatError";

export const maxDuration = 300;

/**
 * Omklassning av äldre upphandlingsrader (`outcome IS NULL`) mot TED.
 *
 * Två vägar in: `CRON_SECRET` (som `/api/admin/backfill`), eller en inloggad
 * admin-session (samma grind som `/admin`) — så att ägaren kan köra den från
 * sin webbläsare utan hemligheten. Allt annat får 403.
 *
 *   GET …?dry=1                 — räkna och klassa, skriv inget
 *   GET …?months=6              — rader publicerade senaste 6 månaderna (förval, högst 24)
 *   GET …?months=all            — alla rader, även utan publiceringsdatum
 *   GET …&limit=200&cursor=<id> — nästa sida
 *
 * Kör sidorna tills `done: true`. Varje sida håller sig inom 240 s, pausar
 * en sekund mellan TED-anropen och tar upp till 50 rader per anrop. Bara
 * `outcome` skrivs, bara där det är NULL, bara på rader från före
 * mejlspärren — se `outcomeBackfillRepo.ts`. Adminsidan har en knapp som gör
 * samma sak (`/admin`, "Upphandlingar: kontrollera utfall").
 */
export async function GET(request: Request): Promise<NextResponse> {
  // Hemligheten först (cron och skript), annars admin-sessionen. Ingenting
  // läses innan en av dem sagt ja.
  if (verifyCronSecret(request) !== null) {
    const actor = await requireAdminApi();

    if (isAdminDenied(actor)) {
      return actor;
    }
  }

  const params = new URL(request.url).searchParams;
  const rawLimit = Number(params.get("limit"));
  const cursor = params.get("cursor");
  const scope = parseBackfillScope(params.get("months"));

  try {
    const now = new Date();
    const repo = prismaOutcomeBackfillRepo({
      mailableSince: await resolveProcurementMailableSince(),
      scope,
      now,
    });
    const result = await runOutcomeBackfillPage({
      limit: Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined,
      cursor: cursor && cursor.length > 0 ? cursor : null,
      dry: params.get("dry") === "1",
      fetchNotices: (numbers) => fetchNoticesByPublicationNumber(numbers),
      repo,
    });

    return NextResponse.json(
      { ...result, months: scope, remaining: await repo.countPending() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    console.error("Procurement outcome backfill failed:", error);

    return NextResponse.json({ error: formatErrorMessage(error) }, { status: 500 });
  }
}
