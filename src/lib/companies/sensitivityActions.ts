"use server";

import { revalidatePath } from "next/cache";
import { NewsSensitivity } from "@/generated/prisma/enums";
import { getRequiredUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  INHERIT_VALUE,
  isSensitivityLevel,
  parseSensitivityLevel,
} from "@/lib/search/sensitivity";

const COMPANIES_PATH = "/dashboard/companies";

function revalidateSensitivityViews(companyId?: string): void {
  revalidatePath(COMPANIES_PATH);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/konto");

  if (companyId) {
    revalidatePath(`${COMPANIES_PATH}/${companyId}`);
  }
}

/**
 * Sätter nivån för ett enskilt bolag. `INHERIT` nollställer den, så att
 * bolaget åter följer kontots förval.
 *
 * `updateMany` med `userId` i villkoret och inte `update` på id: det gör
 * ägarkontrollen till en del av frågan i stället för ett separat steg som kan
 * glömmas. Ett id som inte tillhör användaren träffar noll rader.
 */
export async function setCompanySensitivity(
  companyId: string,
  value: string,
): Promise<void> {
  const userId = await getRequiredUserId();
  const level = value === INHERIT_VALUE ? null : parseSensitivityLevel(value);

  try {
    await prisma.company.updateMany({
      where: { id: companyId, userId },
      data: { newsSensitivity: level ? NewsSensitivity[level] : null },
    });
  } catch (error) {
    console.error(
      `Failed to set news sensitivity for company ${companyId}:`,
      error,
    );
    return;
  }

  revalidateSensitivityViews(companyId);
}

/**
 * Kontots förval. Slår igenom direkt på varje bolag som inte har en egen nivå.
 */
export async function setAccountSensitivity(value: string): Promise<void> {
  const userId = await getRequiredUserId();

  if (!isSensitivityLevel(value)) {
    return;
  }

  try {
    await prisma.user.update({
      where: { id: userId },
      data: { newsSensitivity: NewsSensitivity[value] },
    });
  } catch (error) {
    console.error(`Failed to set account news sensitivity for ${userId}:`, error);
    return;
  }

  revalidateSensitivityViews();
}

/**
 * "Använd för alla bolag".
 *
 * Nollställer bolagens egna nivåer i stället för att skriva in värdet på varje
 * rad. Utfallet är detsamma i dag — alla bolag hamnar på förvalet — men
 * skillnaden märks vid *nästa* ändring av förvalet: hade värdet skrivits in
 * hade portföljen frusits, och en ändring av förvalet hade tyst inte fått
 * genomslag någonstans.
 *
 * Förvalet sätts i samma anrop, så att knappen gör det den utger sig för även
 * när användaren ändrat rullgardinen utan att spara den först.
 */
export async function applySensitivityToAllCompanies(
  value: string,
): Promise<void> {
  const userId = await getRequiredUserId();

  if (!isSensitivityLevel(value)) {
    return;
  }

  try {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { newsSensitivity: NewsSensitivity[value] },
      }),
      prisma.company.updateMany({
        where: { userId },
        data: { newsSensitivity: null },
      }),
    ]);
  } catch (error) {
    console.error(
      `Failed to apply news sensitivity to all companies for ${userId}:`,
      error,
    );
    return;
  }

  revalidateSensitivityViews();
}
