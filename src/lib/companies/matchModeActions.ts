"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CompanyMatchMode } from "@/generated/prisma/enums";
import { getRequiredUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { executeDiscoveryJob } from "@/lib/search/executeDiscoveryJob";
import { parseMatchMode } from "@/lib/search/matchMode";

const COMPANIES_PATH = "/dashboard/companies";

/**
 * Sätter matchningsläget för ett enskilt bolag.
 *
 * `updateMany` med `userId` i villkoret och inte `update` på id, av samma
 * skäl som `setCompanySensitivity`: ägarkontrollen blir en del av frågan
 * i stället för ett separat steg som kan glömmas.
 */
export async function setCompanyMatchMode(
  companyId: string,
  value: string,
): Promise<void> {
  const userId = await getRequiredUserId();
  const matchMode = parseMatchMode(value);

  try {
    await prisma.company.updateMany({
      where: { id: companyId, userId },
      data: { matchMode: CompanyMatchMode[matchMode] },
    });
  } catch (error) {
    console.error(
      `Failed to set match mode for company ${companyId}:`,
      error,
    );
    return;
  }

  revalidatePath(COMPANIES_PATH);
  revalidatePath("/dashboard");
  revalidatePath(`${COMPANIES_PATH}/${companyId}`);
}

/**
 * Svaret på volymfrågan efter att ett stort bolag lagts till: sätter
 * matchningsläget och kör sedan den första sökningen — i den ordningen, så
 * att första omgången nyheter redan följer valet.
 *
 * Formuläråtgärd med bolags-id bundet (`bind`). Sökfel stoppar inte flödet:
 * valet är sparat, och nattens körning söker annars.
 */
export async function chooseMatchModeAndSearch(
  companyId: string,
  formData: FormData,
): Promise<void> {
  const userId = await getRequiredUserId();
  const matchMode = parseMatchMode(formData.get("matchMode"));
  const updated = await prisma.company.updateMany({
    where: { id: companyId, userId },
    data: { matchMode: CompanyMatchMode[matchMode] },
  });

  if (updated.count === 0) {
    redirect(COMPANIES_PATH);
  }

  try {
    await executeDiscoveryJob({ companyId });
  } catch (error) {
    console.error(`Första sökningen misslyckades för ${companyId}:`, error);
  }

  revalidatePath(COMPANIES_PATH);
  revalidatePath("/dashboard");
  redirect(`${COMPANIES_PATH}/${companyId}?tillagt=1`);
}
