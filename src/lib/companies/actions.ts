"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRequiredUserId } from "@/lib/auth";
import {
  describePortfolioLimit,
  getPortfolioCapacity,
} from "@/lib/companies/portfolioLimit";
import { companyBelongsToUser } from "@/lib/companies/queries";
import { prisma } from "@/lib/prisma";
import { executeDiscoveryJob } from "@/lib/search/executeDiscoveryJob";
import { SearchServiceError } from "@/lib/search/SearchService";

const COMPANIES_PATH = "/dashboard/companies";

function revalidateCompanyViews(companyId?: string): void {
  revalidatePath(COMPANIES_PATH);
  revalidatePath("/dashboard");

  if (companyId) {
    revalidatePath(`${COMPANIES_PATH}/${companyId}`);
  }
}

export async function deleteCompany(companyId: string): Promise<void> {
  const userId = await getRequiredUserId();
  let deleted = false;

  try {
    const result = await prisma.company.deleteMany({
      where: {
        id: companyId,
        userId,
      },
    });

    deleted = result.count > 0;

    if (!deleted) {
      console.warn(`Company ${companyId} was not deleted (missing or forbidden).`);
    } else {
      revalidateCompanyViews();
    }
  } catch (error) {
    console.error(`Failed to delete company ${companyId}:`, error);
  }

  // Utanför try/catch: `redirect` kastar NEXT_REDIRECT, och en catch här
  // hade svalt den. Utan redirecten stod användaren kvar på det raderade
  // bolagets adress — en sida som i samma ögonblick blev en 404. En
  // misslyckad borttagning redirectar inte: sidan finns kvar, och att
  // skickas till listan hade sett ut som att raderingen lyckades.
  if (deleted) {
    redirect("/dashboard/companies");
  }
}

/**
 * Hur färskt ett bolag måste vara för att hoppas över vid "leta för alla".
 *
 * Ett andra klick strax efter det första kan inte hitta något nytt — nyheter
 * publiceras inte i minuttakt om bolag med tio anställda — men skulle skicka
 * hundratals nya anrop till samma källor. Källornas tålamod är den knappa
 * resursen, inte vår tid.
 */
const PORTFOLIO_SEARCH_FRESH_MS = 10 * 60 * 1000;

export interface PortfolioSearchActionResult {
  success: boolean;
  /** Bolag som faktiskt söktes. */
  searched: number;
  /** Nya artiklar som sparades. */
  created: number;
  /** Bolag som inte hanns med inom tidsbudgeten. */
  skippedForTime: number;
  error?: string;
}

/**
 * Söker igenom hela användarens portfölj på en gång.
 *
 * Finns därför att alternativet är att klicka "Leta nyheter" hundra gånger.
 * Samma maskineri som morgonkörningen — parallellitet, tidsbudget och äldst
 * kontrollerad först — så att en portfölj som inte hinns med i ett svep
 * fortsätter där den slutade i stället för att söka om samma bolag.
 *
 * Skickar inga mejl. Det här är en sökning användaren själv bett om och sitter
 * och tittar på; morgonmejlet är cronens uppgift.
 */
export async function searchNewsForPortfolio(): Promise<PortfolioSearchActionResult> {
  const userId = await getRequiredUserId();

  const empty = { success: false, searched: 0, created: 0, skippedForTime: 0 };

  try {
    // Samma besked som när portföljen är full eller pausad — texten finns
    // redan och är formulerad som något användaren kan agera på.
    const capacity = await getPortfolioCapacity(userId);

    if (capacity.planLimit <= 0) {
      return { ...empty, error: describePortfolioLimit(capacity) };
    }

    if (capacity.used === 0) {
      return {
        ...empty,
        error: "Du har inga bolag ännu. Lägg till det första under Mina bolag.",
      };
    }

    const job = await executeDiscoveryJob({
      userId,
      skipCheckedWithinMs: PORTFOLIO_SEARCH_FRESH_MS,
    });

    revalidateCompanyViews();

    return {
      success: true,
      searched: job.companiesProcessed,
      created: job.results.reduce((sum, result) => sum + result.created, 0),
      skippedForTime: job.companiesSkippedForTime,
    };
  } catch (error) {
    // Inga bolag kvar att söka betyder här att alla nyligen kontrollerats —
    // portföljen är inte tom, den är färsk. Det är ett lugnt besked, inte ett
    // fel.
    if (error instanceof Error && error.message === "NO_COMPANIES") {
      return {
        success: true,
        searched: 0,
        created: 0,
        skippedForTime: 0,
      };
    }

    if (error instanceof SearchServiceError) {
      return { ...empty, error: error.message };
    }

    console.error(`Failed to search portfolio for user ${userId}:`, error);

    return { ...empty, error: "Sökningen misslyckades. Försök igen." };
  }
}

export interface CompanySearchActionResult {
  success: boolean;
  created: number;
  found: number;
  error?: string;
}

export async function searchNewsForCompany(
  companyId: string,
): Promise<CompanySearchActionResult> {
  const userId = await getRequiredUserId();

  try {
    const ownsCompany = await companyBelongsToUser(companyId, userId);

    if (!ownsCompany) {
      return {
        success: false,
        created: 0,
        found: 0,
        error: "Bolaget hittades inte.",
      };
    }

    const job = await executeDiscoveryJob({ companyId });
    const result = job.results[0];

    if (!result) {
      return {
        success: false,
        created: 0,
        found: 0,
        error: "Bolaget hittades inte.",
      };
    }

    revalidateCompanyViews(companyId);

    return {
      success: true,
      created: result.created,
      found: result.found,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "COMPANY_NOT_FOUND") {
      return {
        success: false,
        created: 0,
        found: 0,
        error: "Bolaget hittades inte.",
      };
    }

    if (error instanceof SearchServiceError) {
      return {
        success: false,
        created: 0,
        found: 0,
        error: error.message,
      };
    }

    console.error(`Failed to search news for company ${companyId}:`, error);

    return {
      success: false,
      created: 0,
      found: 0,
      error: "Sökningen misslyckades. Försök igen.",
    };
  }
}
