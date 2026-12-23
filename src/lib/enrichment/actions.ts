"use server";

import { revalidatePath } from "next/cache";
import { getRequiredUserId } from "@/lib/auth";
import { companyBelongsToUser } from "@/lib/companies/queries";
import { enrichCompany } from "@/lib/enrichment/enrichCompany";
import { prisma } from "@/lib/prisma";
import { formatErrorMessage } from "@/lib/utils/formatError";

export interface EnrichNowResult {
  success: boolean;
  /** Sant när varken JobTech-annonser eller registret gett ett org.nr ännu. */
  orgNumberMissing: boolean;
  error?: string;
}

/**
 * "Hämta bolagsfakta nu" — berikningen på begäran, för bolaget man tittar på.
 *
 * Finns för att nattkön inte ska vara enda vägen: den som just lagt till sin
 * viktigaste kund inför ett samtal ska inte behöva vänta till i morgon på
 * faktarutan. Samma kod som nattkörningen, bara ett bolag och med ägarkontroll.
 */
export async function enrichCompanyNow(
  companyId: string,
): Promise<EnrichNowResult> {
  const userId = await getRequiredUserId();

  if (!(await companyBelongsToUser(companyId, userId))) {
    return { success: false, orgNumberMissing: false, error: "Hittade inte bolaget." };
  }

  try {
    const outcome = await enrichCompany(companyId);

    revalidatePath(`/dashboard/companies/${companyId}`);

    return { success: true, orgNumberMissing: !outcome.orgNumberFound };
  } catch (error) {
    console.error(
      `enrichCompanyNow: ${companyId} misslyckades: ${formatErrorMessage(error)}`,
    );

    return {
      success: false,
      orgNumberMissing: false,
      error: "Kunde inte hämta bolagsfakta just nu. Försök igen om en stund.",
    };
  }
}

/**
 * Fler bolag per anrop än så här berikas inte. Taket är valt efter SCB:s
 * gräns (10 anrop per 10 sekunder): ett bolag kostar som mest två SCB-anrop
 * (namnsökning + fakta), och fyra bolag i följd med nätverkslatens håller
 * sig under taket utan en egen hastighetsvakt.
 */
const BULK_BATCH_MAX = 4;

export interface EnrichmentQueueResult {
  success: boolean;
  /** Bolag som saknar registerdata, de med känt org.nr först. */
  companyIds: string[];
  error?: string;
}

/**
 * Kön för "Leta bolagsuppgifter för alla": bolagen vars faktaruta är ofärdig.
 *
 * Kön hämtas i ett eget anrop och betas av i småbatchar från klienten
 * (`enrichPortfolioBatch`) i stället för i en enda serveraktion: en portfölj
 * på sexhundra bolag tar längre tid än någon funktion får leva, och
 * uppdelningen är dessutom det som ger en ärlig progressvisning.
 */
export async function getPortfolioEnrichmentQueue(): Promise<EnrichmentQueueResult> {
  const userId = await getRequiredUserId();

  try {
    const companies = await prisma.company.findMany({
      where: {
        userId,
        OR: [
          { profile: null },
          { profile: { is: { enrichedAt: null } } },
          { profile: { is: { orgNumber: { not: null }, scbAt: null } } },
        ],
      },
      select: {
        id: true,
        profile: { select: { orgNumber: true } },
      },
      orderBy: { name: "asc" },
    });

    const withNumber = companies.filter(
      (company) => company.profile?.orgNumber,
    );
    const withoutNumber = companies.filter(
      (company) => !company.profile?.orgNumber,
    );

    return {
      success: true,
      companyIds: [...withNumber, ...withoutNumber].map(
        (company) => company.id,
      ),
    };
  } catch (error) {
    console.error(
      `getPortfolioEnrichmentQueue misslyckades: ${formatErrorMessage(error)}`,
    );

    return {
      success: false,
      companyIds: [],
      error: "Kunde inte läsa dina bolag just nu. Försök igen om en stund.",
    };
  }
}

export interface EnrichBatchResult {
  success: boolean;
  /** Bolag som faktiskt kördes (ägda av kontot och inom batchtaket). */
  processed: number;
  failed: number;
  orgNumbersFound: number;
  /** Hur många av batchens bolag som nu har en kommun i profilen. */
  municipalitiesSet: number;
  error?: string;
}

/**
 * Berikar en handfull bolag — en batch i portföljsvepet.
 *
 * TED och webbplatsuppslag hoppas över med flit: svepets ärende är
 * registerdata (org.nr, kommun, storleksklass), och båda de källorna är för
 * dyra för att köras sexhundra gånger på en eftermiddag (treårsfönster mot
 * TED, Google-kvot för webbplatser). Nattkön tar dem i sin egen takt.
 */
export async function enrichPortfolioBatch(
  companyIds: string[],
): Promise<EnrichBatchResult> {
  const userId = await getRequiredUserId();

  const failure = (error: string): EnrichBatchResult => ({
    success: false,
    processed: 0,
    failed: 0,
    orgNumbersFound: 0,
    municipalitiesSet: 0,
    error,
  });

  if (!Array.isArray(companyIds) || companyIds.length === 0) {
    return failure("Inga bolag att berika.");
  }

  try {
    // Ägarkontrollen ligger i frågan: id:n som inte är kontots faller bort
    // tyst, precis som i companyBelongsToUser fast för flera på en gång.
    const owned = await prisma.company.findMany({
      where: { id: { in: companyIds.slice(0, BULK_BATCH_MAX) }, userId },
      select: { id: true },
    });

    let processed = 0;
    let failed = 0;
    let orgNumbersFound = 0;

    for (const { id } of owned) {
      try {
        const outcome = await enrichCompany(id, undefined, {
          skipTed: true,
          skipWebsite: true,
        });

        processed += 1;

        if (outcome.orgNumberFound) {
          orgNumbersFound += 1;
        }
      } catch (error) {
        failed += 1;
        console.error(
          `enrichPortfolioBatch: ${id} misslyckades: ${formatErrorMessage(error)}`,
        );
      }
    }

    // Räknat ur databasen i stället för ur utfallen: "kommunen är ifylld" är
    // ett påstående om vad som faktiskt står i profilen, inte om att ett
    // SCB-anrop gick bra.
    const municipalitiesSet = await prisma.companyProfile.count({
      where: {
        companyId: { in: owned.map((company) => company.id) },
        municipality: { not: null },
      },
    });

    return {
      success: true,
      processed,
      failed,
      orgNumbersFound,
      municipalitiesSet,
    };
  } catch (error) {
    console.error(
      `enrichPortfolioBatch misslyckades: ${formatErrorMessage(error)}`,
    );

    return failure("Berikningen avbröts av ett fel. Försök igen om en stund.");
  }
}
