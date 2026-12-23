import { NextResponse } from "next/server";
import { isAdminDenied, requireAdminApi } from "@/lib/admin/guard";
import {
  accessLabel,
  isUserFilter,
  listUsers,
} from "@/lib/admin/userQueries";

export const dynamic = "force-dynamic";

/**
 * Användarlistan som JSON.
 *
 * Finns för att kunna svara på "hur många har gratis premium" utan att öppna en
 * webbläsare, och för att panelen ska ha en maskinläsbar motsvarighet att
 * kontrollera grinden mot — en sida som renderar 404 är svårare att testa i ett
 * skript än en rutt som svarar 403.
 *
 * **Skiljer sig från `/api/admin/backfill` och `/api/admin/verify-user` genom
 * att den kräver en inloggad admin i stället för `CRON_SECRET`.** De två är
 * driftverktyg som ska gå att köra från ett schemalagt jobb utan en session;
 * den här läser kundregistret på en människas begäran, och då är sessionen rätt
 * bevis. Att godta båda hade betytt att en läcka av cron-hemligheten också
 * läcker kundlistan, och de två riskerna hör inte ihop.
 *
 * Rutten **läser aldrig något innan grinden svarat** — kontrollen är de tre
 * första raderna i kroppen, och det ska synas i diffen om någon ändrar på det.
 *
 *   GET /api/admin/users?q=…&filter=komp&sida=1
 */
export async function GET(request: Request): Promise<NextResponse> {
  const actor = await requireAdminApi();

  if (isAdminDenied(actor)) {
    return actor;
  }

  const params = new URL(request.url).searchParams;
  const filter = params.get("filter");
  const page = Number.parseInt(params.get("sida") ?? "1", 10);
  const now = new Date();

  const result = await listUsers({
    query: params.get("q") ?? undefined,
    filter: isUserFilter(filter) ? filter : "alla",
    page: Number.isFinite(page) ? page : 1,
    now,
  });

  return NextResponse.json(
    {
      total: result.total,
      page: result.page,
      pageCount: result.pageCount,
      users: result.rows.map((row) => ({
        id: row.id,
        email: row.email,
        createdAt: row.createdAt,
        verified: row.emailVerified !== null,
        access: accessLabel(row, now),
        plan: row.plan,
        subscriptionStatus: row.subscriptionStatus,
        trialEndsAt: row.trialEndsAt,
        compPlan: row.compPlan,
        compUntil: row.compUntil,
        companies: row.companies,
      })),
    },
    // Kunddata får aldrig hamna i en delad cache. Samma huvud som 403-svaret
    // i guard.ts sätter, så att utfallet inte avgör cachningen.
    { headers: { "cache-control": "no-store" } },
  );
}
