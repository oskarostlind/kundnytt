"use server";

import { revalidatePath } from "next/cache";
import { getRequiredUserId } from "@/lib/auth";
import { applyOrgNumber } from "@/lib/companies/orgNumber";
import { companyBelongsToUser } from "@/lib/companies/queries";
import {
  searchScbCompanyCandidates,
  type ScbCandidate,
} from "@/lib/enrichment/scb";

/**
 * Den manuella org.nr-väljaren.
 *
 * **Varje åtgärd här börjar med ägarkontrollen, utan undantag.** En
 * serveråtgärd i Next är en publik HTTP-slutpunkt med ett stabilt id: den går
 * att posta till från vilken klient som helst, oavsett vilken sida som råkar
 * rendera formuläret. Att väljaren bara syns på bolagets egen sida skyddar
 * därför ingenting — det enda som skyddar är `companyBelongsToUser` inuti
 * funktionen. Utan den kunde vem som helst sätta org.nr på någon annans
 * bevakning, eller använda vårt certifikat som en gratis SCB-sökmotor.
 *
 * Skrivningen själv ligger i `companies/orgNumber.ts`, utanför den här filen.
 * Skälet står där: allt som exporteras härifrån blir en publik slutpunkt.
 */

export type CandidateState =
  | { state: "unavailable" }
  | { state: "error"; message: string }
  | { state: "ok"; candidates: ScbCandidate[] };

/**
 * Söker fram bolag på namn hos SCB.
 *
 * `unavailable` när certifikatet saknas — väljaren ska då säga att sökningen
 * inte är påslagen, inte visa en tom lista som ser ut som "inga träffar".
 * Skillnaden mellan "vi kan inte fråga" och "vi frågade och fick noll" är
 * precis den skillnad faktarutan i övrigt är byggd för att hålla isär.
 *
 * SCB tål tio anrop per tio sekunder. Klienten skickar en fråga i taget och
 * väntar in svaret innan nästa (se `OrgNumberPicker`), så takten hålls på
 * anropssidan där användaren skriver — inte här, där en kö bara hade dolt
 * problemet.
 */
export async function searchOrgNumberCandidates(
  companyId: string,
  query: string,
): Promise<CandidateState> {
  const userId = await getRequiredUserId();

  if (!(await companyBelongsToUser(companyId, userId))) {
    // Samma tysta nej som adminpanelens åtgärder ger. Den som gissar ett
    // bolags-id ska inte få veta om det finns.
    return { state: "unavailable" };
  }

  const result = await searchScbCompanyCandidates(query);

  if (!result.configured) {
    return { state: "unavailable" };
  }

  if (!result.ok) {
    return {
      state: "error",
      message: "Sökningen mot SCB gick inte igenom. Försök igen om en stund.",
    };
  }

  return { state: "ok", candidates: result.candidates };
}

export interface SetOrgNumberResult {
  success: boolean;
  error?: string;
}

/**
 * Sätter numret och berikar direkt.
 *
 * Tillåter överskrivning: den vanligaste orsaken till att någon öppnar
 * väljaren är att numret redan är satt och pekar på fel bolag.
 */
export async function setCompanyOrgNumber(
  companyId: string,
  orgNumber: string,
): Promise<SetOrgNumberResult> {
  const userId = await getRequiredUserId();

  if (!(await companyBelongsToUser(companyId, userId))) {
    return { success: false, error: "Hittade inte bolaget." };
  }

  const outcome = await applyOrgNumber(companyId, orgNumber);

  if (!outcome.ok) {
    return {
      success: false,
      error:
        outcome.reason === "invalid"
          ? "Det där ser inte ut som ett svenskt organisationsnummer."
          : "Numret kunde inte sparas just nu. Försök igen om en stund.",
    };
  }

  revalidatePath(`/dashboard/companies/${companyId}`);

  return { success: true };
}
