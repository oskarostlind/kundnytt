import { cookies } from "next/headers";
import { isAdminEmail } from "@/lib/admin/adminEmails";
import {
  PLANS,
  TRIAL_BOLAG,
  teamCompanyLimit,
} from "@/lib/billing/plans";

/**
 * "Granska som": admin-kontots sätt att se tjänsten genom varje plans ögon.
 *
 * Valet bor i en cookie och ingenting annat — databasen, Stripe och
 * morgonkörningen rörs aldrig. Cookien i sig är inte hemlig eller farlig:
 * varje läsväg kontrollerar att den inloggade ÄR admin innan värdet
 * tillämpas, så en gäst som sätter cookien för hand får exakt ingenting.
 *
 * Förhandsvisningen ska vara verklig nog att lita på: den går genom samma
 * `getPortfolioCapacity` som riktiga konton, så taken och texterna du ser
 * är de en kund faktiskt får — inte en parallell kuliss.
 */

export const ADMIN_PREVIEW_COOKIE = "kn-granska-som";

export const ADMIN_PREVIEWS = [
  "trial",
  "trial-slut",
  "start",
  "proffs",
  "team",
  "team-pausad",
] as const;

export type AdminPreview = (typeof ADMIN_PREVIEWS)[number];

export const ADMIN_PREVIEW_LABELS: Record<AdminPreview, string> = {
  trial: "Provperiod (dag 4 av 14)",
  "trial-slut": "Utgången provperiod",
  start: "Start-plan",
  proffs: "Proffs-plan",
  team: "Teammedlem (ägare, 5 platser)",
  "team-pausad": "Team med pausad betalning",
};

export function isAdminPreview(value: unknown): value is AdminPreview {
  return (
    typeof value === "string" &&
    (ADMIN_PREVIEWS as readonly string[]).includes(value)
  );
}

/**
 * Vidareexport. Definitionen bor i `admin/adminEmails.ts` sedan panelen kom —
 * de fem anropsställena importerar den härifrån och behövde inte röras.
 */
export { isAdminEmail };

/**
 * Läser valet, men bara för admin — för alla andra är svaret alltid null,
 * oavsett vad som råkar stå i en cookie.
 */
export async function resolveAdminPreview(
  email: string | null | undefined,
): Promise<AdminPreview | null> {
  if (!isAdminEmail(email)) {
    return null;
  }

  const raw = (await cookies()).get(ADMIN_PREVIEW_COOKIE)?.value;

  return isAdminPreview(raw) ? raw : null;
}

/** Antal platser i team-förhandsvisningen. Bara på låtsas, men konsekvent. */
export const PREVIEW_TEAM_SEATS = 5;
export const PREVIEW_TEAM_NAME = "Förhandsvisning AB";

export interface PreviewCapacity {
  planLimit: number;
  access: "plan" | "trial" | "team" | "none";
  /** Satt för team-lägena: potten räknas mot "hela teamet" = egna bolag här. */
  teamCompaniesUsed?: number;
}

/**
 * Vad varje läge betyder i kapacitetstermer. Talen är samma konstanter som
 * riktiga konton får — det är hela poängen.
 */
export function previewCapacity(
  preview: AdminPreview,
  ownCompanies: number,
): PreviewCapacity {
  switch (preview) {
    case "start":
      return { planLimit: PLANS.START.bolag, access: "plan" };
    case "proffs":
      return { planLimit: PLANS.PROFFS.bolag, access: "plan" };
    case "trial":
      return { planLimit: TRIAL_BOLAG, access: "trial" };
    case "trial-slut":
      return { planLimit: 0, access: "none" };
    case "team":
      return {
        planLimit: teamCompanyLimit(PREVIEW_TEAM_SEATS),
        access: "team",
        teamCompaniesUsed: ownCompanies,
      };
    case "team-pausad":
      return {
        planLimit: 0,
        access: "team",
        teamCompaniesUsed: ownCompanies,
      };
  }
}

const DAG_MS = 24 * 60 * 60 * 1000;

/** Trial-datum för förhandsvisningen: dag 4 av 14, eller en dag för sent. */
export function previewTrialEndsAt(preview: AdminPreview): Date | null {
  if (preview === "trial") {
    return new Date(Date.now() + 10 * DAG_MS);
  }

  if (preview === "trial-slut") {
    return new Date(Date.now() - 1 * DAG_MS);
  }

  return null;
}
