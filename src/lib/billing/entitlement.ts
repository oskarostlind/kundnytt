import { parseAdminEmails } from "@/lib/admin/adminEmails";
import { isCompActive } from "@/lib/admin/compPremium";
import {
  ACTIVE_SUBSCRIPTION_STATUSES,
  isActiveSubscription,
  isTrialActive,
  type PlanId,
} from "@/lib/billing/plans";

/**
 * Vem tjänsten arbetar för: aktiv prenumeration, löpande provperiod, team med
 * aktiv prenumeration, eller admin-kontot.
 *
 * Regeln fanns tidigare bara som en Prisma-where inuti `executeDiscoveryJob`.
 * Med ingest/deliver-delningen (steg C i kö-arkitekturen) behövs den på
 * tre ställen — sökningen, insamlingsvågen och morgonleveransen — och tre
 * egna formuleringar av "vem som betalar" är exakt den sortens regel som
 * glider isär tyst. Därför bor både where-klausulen och den rena predikatet
 * här, vägg i vägg, så att en ändring i den ena skriker efter samma ändring i
 * den andra.
 */

/**
 * Admin-konton (tjänstens egna) bevakar utan prenumeration — samma undantag
 * som i `portfolioLimit.ts`, av samma skäl.
 *
 * Listan kommer från `admin/adminEmails.ts`, samma allowlist som släpper in i
 * adminpanelen. Tidigare läste den här modulen `ADMIN_EMAIL` på egen hand, med
 * en enda adress. Två definitioner av "admin" som råkar ge samma svar är två
 * definitioner som en dag inte gör det.
 */
export function resolveAdminEmails(): string[] {
  return parseAdminEmails();
}

/**
 * OR-grenarna för en Prisma-fråga mot `User`. Används av både dagens
 * sökkörning (via `Company.user`) och morgonleveransen (direkt på `User`).
 */
export function entitledUserOr(now: Date, adminEmails: readonly string[]) {
  return [
    // De personliga vägarna gäller bara konton utanför team — en medlems
    // rättighet är teamets, precis som i portfolioLimit. Utan villkoret
    // hade en medlem med egen vilande trial sökts trots att teamets
    // betalning stannat, och teamets problem varit osynligt.
    {
      teamId: null,
      subscriptionStatus: { in: [...ACTIVE_SUBSCRIPTION_STATUSES] },
    },
    { teamId: null, trialEndsAt: { gt: now } },
    // Teammedlemmar följer teamets prenumeration, inte sin egen.
    {
      team: {
        subscriptionStatus: { in: [...ACTIVE_SUBSCRIPTION_STATUSES] },
      },
    },
    // Gratis premium. Samma personliga väg som trialen — ett komp gäller
    // kontot självt, och en teammedlems rättighet är fortfarande teamets.
    {
      teamId: null,
      compPlan: { not: null },
      OR: [{ compUntil: null }, { compUntil: { gt: now } }],
    },
    // En `in`-lista kan inte vara skiftlägesokänslig i Prisma, så varje
    // adminadress blir sin egen gren. De är en handfull.
    ...adminEmails.map((adminEmail) => ({
      email: {
        equals: adminEmail,
        mode: "insensitive" as const,
      },
    })),
  ];
}

export interface EntitlementUser {
  email: string;
  teamId: string | null;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
  /**
   * Gratis premium. Obligatoriska och inte frivilliga fält med flit: en
   * anropare som glömmer dem ska få ett typfel, inte tyst släppa en kompad
   * kund ur morgonkörningen. Det är precis den sortens fel som inte syns som
   * ett fel utan som tystnad.
   */
  compPlan: PlanId | null;
  compUntil: Date | null;
  /** Teamets status, när kontot tillhör ett team. */
  teamSubscriptionStatus?: string | null;
}

/**
 * Samma regel som `entitledUserOr`, men i JavaScript.
 *
 * Ingest-vågen claimar Subjects med rå SQL och kan inte baka in regeln i
 * claim-frågan utan att skriva om den i SQL — en fjärde formulering. I
 * stället claimas bolaget först och bevakarna prövas här: ett Subject vars
 * samtliga bevakare saknar rättighet söks inte, för det är deras bevakning
 * som är pausad, inte bolaget som är ointressant.
 */
export function hasEntitlement(
  user: EntitlementUser,
  now: Date,
  adminEmails: readonly string[],
): boolean {
  // Admin-grenen prövas först: i where-klausulen är den ett OR som gäller
  // oavsett team, och samma sak ska gälla här.
  if (adminEmails.includes(user.email.trim().toLowerCase())) {
    return true;
  }

  if (user.teamId !== null) {
    return isActiveSubscription(user.teamSubscriptionStatus);
  }

  return (
    isActiveSubscription(user.subscriptionStatus) ||
    isTrialActive(user.trialEndsAt, now) ||
    isCompActive(user.compPlan, user.compUntil, now)
  );
}
