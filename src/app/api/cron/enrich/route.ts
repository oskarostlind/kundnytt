import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { enrichCompany, type EnrichmentOutcome } from "@/lib/enrichment/enrichCompany";
import { TedService } from "@/lib/procurement/TedService";
import { prisma } from "@/lib/prisma";
import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * Nattens berikningskörning — fyller profilsidornas faktarutor.
 *
 * Körs en gång per natt (se vercel.json), efter ingest-vågorna: JobTech-
 * annonserna från natten är då sparade, och det är ur dem organisationsnumren
 * kommer. Kön är enkel med flit — `enrichedAt null` först (nya bolag), sedan
 * äldst, med ett veckotak på hur färskt som körs om: registerdata ändras i
 * takt med bolagsstämmor, inte nyhetsdygn, och TED-fönstret är ändå
 * inkrementellt.
 *
 * Ingen lease som i Subject-kön: körningen är en per natt och sekventiell,
 * och en krock med sig själv kan inte uppstå. Skulle berikningen någon gång
 * behöva vågor är Subject-kons claim-mönster receptet.
 */

export const maxDuration = 300;

/** Lämna marginal för svaret — en påbörjad berikning ska hinna skriva klart. */
const TIME_BUDGET_MS = 270_000;

const DEFAULT_BATCH = 40;

/** Bolag berikade för mindre än en vecka sedan körs inte om. */
const REFRESH_AFTER_DAYS = 7;

export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const startedAt = Date.now();
  const url = new URL(request.url);
  const batch = Math.min(
    Number(url.searchParams.get("batch")) || DEFAULT_BATCH,
    200,
  );

  const staleBefore = new Date(
    Date.now() - REFRESH_AFTER_DAYS * 24 * 60 * 60 * 1000,
  );

  const neverEnriched = await prisma.company.findMany({
    where: {
      OR: [
        { profile: null },
        { profile: { is: { enrichedAt: null } } },
        { profile: { is: { orgNumber: { not: null }, scbAt: null } } },
      ],
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: batch,
  });

  const stale =
    neverEnriched.length < batch
      ? await prisma.companyProfile.findMany({
          where: { enrichedAt: { lt: staleBefore } },
          select: { companyId: true },
          orderBy: { enrichedAt: "asc" },
          take: batch - neverEnriched.length,
        })
      : [];

  const companyIds = [
    ...neverEnriched.map((row) => row.id),
    ...stale.map((row) => row.companyId),
  ];

  const tedService = new TedService();
  const outcomes: EnrichmentOutcome[] = [];
  let failed = 0;
  let ranOutOfTime = false;

  for (const companyId of companyIds) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      ranOutOfTime = true;
      break;
    }

    try {
      outcomes.push(await enrichCompany(companyId, tedService));
    } catch (error) {
      // Ett bolag som kraschar ska inte stoppa kön; det fångas upp nästa
      // natt eftersom enrichedAt då fortfarande är gammalt eller null.
      failed += 1;
      console.error(
        `enrich: ${companyId} misslyckades: ${formatErrorMessage(error)}`,
      );
    }
  }

  return NextResponse.json({
    queued: companyIds.length,
    enriched: outcomes.length,
    failed,
    ranOutOfTime,
    orgNumbersFound: outcomes.filter((o) => o.orgNumberFound).length,
    tedNoticesUpserted: outcomes.reduce(
      (sum, o) => sum + o.tedNoticesUpserted,
      0,
    ),
    websitesResolved: outcomes.filter((o) => o.websiteResolved).length,
    // "Konfigurerad" = källan försöktes på riktigt (ok eller fel). "skipped"
    // betyder bara att bolaget saknar org.nr och säger inget om nycklarna.
    bolagsverketConfigured: outcomes.some(
      (o) => o.bolagsverket === "ok" || o.bolagsverket === "error",
    ),
    scbConfigured: outcomes.some((o) => o.scb === "ok" || o.scb === "error"),
  });
}
