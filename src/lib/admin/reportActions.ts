"use server";

import { revalidatePath } from "next/cache";
import { isAdminEmail } from "@/lib/admin/preview";
import { UNKNOWN_DOMAIN_LABEL } from "@/lib/admin/reportDigest";
import { getRequiredUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Markerar en domäns rapporter som hanterade.
 *
 * **Betyder "jag har tittat", inte "det är löst".** Fältet finns för att samma
 * domän inte ska utredas två gånger, och för att listan ska kunna sortera
 * arbetsordning i stället för popularitet. Ingen användare får något besked,
 * och ingen har lovats något.
 *
 * Rör bara de rapporter som fanns när knappen trycktes, genom filtret på
 * `reviewedAt: null`: en rapport som kommer in mellan läsningen och klicket
 * ska inte tyst räknas som granskad.
 */
export async function markDomainReviewed(formData: FormData): Promise<void> {
  try {
    const userId = await getRequiredUserId();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    // Samma tysta nej som `setAdminPreviewAction`. En icke-admin som gissar
    // fältnamnen ska inte få veta att åtgärden finns.
    if (!isAdminEmail(user?.email)) {
      return;
    }

    const domain = formData.get("doman");

    if (typeof domain !== "string" || domain.length === 0) {
      return;
    }

    await prisma.articleReport.updateMany({
      where: {
        // Etiketten i vyn motsvarar NULL i databasen. Utan översättningen
        // hade knappen på den högen tyst inte gjort någonting.
        sourceDomain: domain === UNKNOWN_DOMAIN_LABEL ? null : domain,
        reviewedAt: null,
      },
      data: { reviewedAt: new Date() },
    });

    revalidatePath("/dashboard/rapporter");
  } catch (error) {
    console.error("Failed to mark reports as reviewed:", error);
  }
}
