import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import {
  groupRejectedByReason,
  resolveRejectedHitRetentionDays,
} from "@/lib/ingest/rejectedHits";
import { prisma } from "@/lib/prisma";
import { formatErrorMessage } from "@/lib/utils/formatError";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * En JSON-rutt och inte en sektion i `/dashboard/rapporter`: minsta ingrepp,
 * ingen ny UI att underhålla, och den går att hämta med samma verktyg som
 * övriga admin- och debugrutter. **Skyddad med `CRON_SECRET`** som dem, med
 * `?secret=` för verktyg som inte kan sätta headers. Rutten läser bara.
 *
 * Parametrar, alla valfria:
 *
 * Svaret är grupperat per orsak, flest först. `total` per orsak räknas i
 * databasen och gäller hela urvalet; `latest` är de senaste raderna ur en
 * läsning på högst `MAX_ROWS`.
 */

const MAX_ROWS = 2_000;

function positiveInt(raw: string | null, fallback: number, max: number): number {
  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0
    ? Math.min(Math.floor(parsed), max)
    : fallback;
}

export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const params = new URL(request.url).searchParams;
  const retentionDays = resolveRejectedHitRetentionDays();
  const days = positiveInt(params.get("days"), retentionDays, retentionDays);
  const perReason = positiveInt(params.get("perReason"), 10, 100);
  const company = params.get("company")?.trim() || null;
  const reason = params.get("reason")?.trim() || null;
  const since = new Date(Date.now() - days * 86_400_000);

  const where = {
    createdAt: { gte: since },
    ...(reason ? { reason } : {}),
    ...(company
      ? {
          OR: [
            { subjectKey: companyMatchKey(company) },
            {
              companyName: {
                contains: company,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {}),
  };

  try {
    const [rows, totals] = await Promise.all([
      prisma.rejectedHit.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: MAX_ROWS,
        select: {
          companyName: true,
          url: true,
          title: true,
          reason: true,
          sourceDomain: true,
          createdAt: true,
        },
      }),
      prisma.rejectedHit.groupBy({
        by: ["reason"],
        where,
        _count: { _all: true },
      }),
    ]);

    const totalByReason = new Map(
      totals.map((row) => [row.reason, row._count._all]),
    );

    const groups = groupRejectedByReason(rows, perReason)
      .map((group) => ({
        reason: group.reason,
        total: totalByReason.get(group.reason) ?? group.count,
        latest: group.latest,
      }))
      .sort((a, b) => b.total - a.total || a.reason.localeCompare(b.reason));

    return NextResponse.json({
      filter: { company, reason, days, perReason },
      total: [...totalByReason.values()].reduce((sum, count) => sum + count, 0),
      truncated: rows.length === MAX_ROWS,
      reasons: groups,
    });
  } catch (error) {
    console.error("Rejected hits listing failed:", error);

    return NextResponse.json(
      { error: formatErrorMessage(error) },
      { status: 500 },
    );
  }
}
