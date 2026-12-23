import { isAdminEmail } from "@/lib/admin/adminEmails";
import {
  effectiveCompanyLimit,
  isTrialActive,
  planCompanyLimit,
} from "@/lib/billing/plans";
import {
  describePortfolioLimit,
  type PortfolioCapacity,
} from "@/lib/companies/portfolioCapacity";
import { compCompanyLimit } from "@/lib/admin/compPremium";
import { previewCapacity, resolveAdminPreview } from "@/lib/admin/preview";
import { prisma } from "@/lib/prisma";
import { resolveDiscoveryCapacity } from "@/lib/search/discoveryBudget";
import { resolveTeamAccess } from "@/lib/team/queries";

/**
 * Tak för hur många bolag ett konto får bevaka.
 *
 * Två oberoende tak, och det snålaste vinner:
 *
 * 1. **Planens tak** — 50 för Start, 200 för Proffs, 0 utan aktiv
 *    prenumeration. Det är vad kontot *betalar för*.
 * 2. **Den delade kapaciteten** — vad morgonkörningen faktiskt hinner med,
 *    för alla konton tillsammans. Det är vad tjänsten *klarar av*.
 *
 * Skälet till det andra taket är inte databasstorlek — rader är billiga.
 * Skälet är att varje bolag kostar fyra utgående anrop **varje morgon, för
 * alltid**, och att en portfölj större än vad en körning hinner med betyder
 * att bolag tyst hamnar utanför. Markören i `lastCheckedAt` gör att de roterar
 * in nästa dygn i stället för att svälta, men en bevakning som kontrolleras
 * var tredje dag är inte den dagliga bevakning tjänsten lovar.
 *
 * **Admin-kontot går förbi plankravet.** Tjänstens eget konto (ADMIN_EMAIL)
 * bevakar utan prenumeration — det är samma konto som får larmen och testar
 * tjänsten, och det ska inte behöva köpa den av sig själv. Det begränsas
 * fortfarande av den delade kapaciteten.
 */

export type { PortfolioCapacity };
export { describePortfolioLimit };

export async function getPortfolioCapacity(
  userId: string,
): Promise<PortfolioCapacity> {
  const limit = resolveDiscoveryCapacity();

  // Två räkningar och inte en gruppering: `count` går på index och svarar på
  // konstant tid oavsett hur många användare som finns.
  const [user, used, total] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        plan: true,
        subscriptionStatus: true,
        trialEndsAt: true,
        compPlan: true,
        compUntil: true,
      },
    }),
    prisma.company.count({ where: { userId } }),
    prisma.company.count(),
  ]);

  const isAdmin = isAdminEmail(user?.email);

  // Gratis premium, satt från adminpanelen. Räknas som en egen rättighetskälla
  // vid sidan av plan och trial, och den generösaste vinner: ett komp ska
  // aldrig kunna göra ett konto sämre än det redan var.
  const compLimit = compCompanyLimit(user?.compPlan, user?.compUntil);

  // "Granska som": admin ser tjänsten genom en vald plans ögon. Går genom
  // exakt samma räkning som riktiga konton — förhandsvisningen är bara ett
  // annat svar på frågan "vilken rättighet har det här kontot".
  const preview = isAdmin ? await resolveAdminPreview(user?.email) : null;

  if (preview) {
    const previewed = previewCapacity(preview, used);
    const sharedLeft = Math.max(limit - total, 0);
    const planLeft = Math.max(previewed.planLimit - used, 0);

    return {
      limit,
      used,
      usedByOthers: Math.max(total - used, 0),
      remaining: Math.min(sharedLeft, planLeft),
      planLimit: previewed.planLimit,
      access: previewed.access,
      ...(previewed.teamCompaniesUsed !== undefined
        ? { teamCompaniesUsed: previewed.teamCompaniesUsed }
        : {}),
    };
  }

  // Teamet går före den personliga vägen: en medlems rättighet är teamets
  // pott, och den egna trialen/planen vilar under tiden. En medlem i ett team
  // med pausad betalning faller INTE tillbaka på sin trial — då vore teamets
  // betalningsproblem osynligt för alla utom ägaren.
  const teamAccess = isAdmin ? null : await resolveTeamAccess(userId);

  // Varifrån rättigheten kommer avgör vad kapacitetstexten kan föreslå: en
  // full plan uppgraderas, en full provperiod pekar mot att teckna planen,
  // en full teampott pekar mot gallring eller fler platser.
  const access = isAdmin
    ? ("admin" as const)
    : teamAccess
      ? ("team" as const)
      : planCompanyLimit(user?.plan, user?.subscriptionStatus) > 0
        ? ("plan" as const)
        : // Kompet prövas före trialen: en kompad kund vars gamla provperiod
          // råkar löpa parallellt ska få kompets besked, inte trialens.
          compLimit > 0
          ? ("comp" as const)
          : isTrialActive(user?.trialEndsAt)
            ? ("trial" as const)
            : ("none" as const);

  const planLimit = isAdmin
    ? Number.POSITIVE_INFINITY
    : teamAccess
      ? teamAccess.active
        ? teamAccess.companyLimit
        : 0
      : Math.max(
          effectiveCompanyLimit(
            user?.plan,
            user?.subscriptionStatus,
            user?.trialEndsAt,
          ),
          compLimit,
        );

  // I ett team räknas potten mot hela teamets bolag, inte bara egna.
  const usedAgainstPlan = teamAccess ? teamAccess.companiesUsed : used;

  const sharedRemaining = Math.max(limit - total, 0);
  const planRemaining = Number.isFinite(planLimit)
    ? Math.max(planLimit - usedAgainstPlan, 0)
    : sharedRemaining;

  return {
    limit,
    used,
    usedByOthers: Math.max(total - used, 0),
    remaining: Math.min(sharedRemaining, planRemaining),
    planLimit,
    access,
    ...(teamAccess
      ? { teamCompaniesUsed: teamAccess.companiesUsed }
      : {}),
  };
}
