import type { AdminActor } from "@/lib/admin/guard";
import { prisma } from "@/lib/prisma";

/**
 * Revisionsloggen. Vad admin gjorde, mot vem, och när.
 *
 * **Varför den finns i en tjänst med en enda admin.** Loggen är inte till för
 * att misstro admin — den är till för att kunna svara på "varför har det här
 * kontot premium?" ett halvår senare, när minnet av eftermiddagen då man tryckte
 * på knappen är borta. Utan loggen är svaret ett fält som säger `PROFFS` och
 * ingen som vet varför, och då vågar man varken ta bort det eller behålla det.
 *
 * **Skrivningen får aldrig fälla åtgärden.** Ett fel här loggas till konsolen
 * och sväljs. Motsatsen — att en trasig loggtabell hindrar admin från att ge en
 * väntande kund premium — vore att låta bokföringen stoppa arbetet den bokför.
 */

export const ADMIN_ACTIONS = {
  compGrant: "comp.grant",
  compRevoke: "comp.revoke",
  verifyEmail: "user.verify-email",
  resendCode: "user.resend-code",
  extendTrial: "user.extend-trial",
  signOutEverywhere: "user.sign-out-everywhere",
} as const;

export type AdminAction = (typeof ADMIN_ACTIONS)[keyof typeof ADMIN_ACTIONS];

/** Läsbar etikett per handling. Loggvyn ska gå att skumma. */
export const ADMIN_ACTION_LABELS: Record<AdminAction, string> = {
  "comp.grant": "Gav gratis premium",
  "comp.revoke": "Tog bort gratis premium",
  "user.verify-email": "Verifierade mejladressen",
  "user.resend-code": "Skickade ny verifieringskod",
  "user.extend-trial": "Förlängde provperioden",
  "user.sign-out-everywhere": "Loggade ut kontot överallt",
};

export async function writeAuditLog(
  actor: AdminActor,
  action: AdminAction,
  target: { id: string; email: string },
  detail: string | null = null,
): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        actorEmail: actor.email,
        action,
        targetUserId: target.id,
        targetEmail: target.email,
        detail,
      },
    });
  } catch (error) {
    console.error("Kunde inte skriva adminloggen:", error);
  }
}

export interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  targetUserId: string | null;
  targetEmail: string | null;
  detail: string | null;
  createdAt: Date;
}

/**
 * Senaste raderna, nyast först. `targetUserId` filtrerar till ett konto — det
 * är den formen kontovyn behöver, och den går på sitt index.
 */
export async function readAuditLog(options: {
  targetUserId?: string;
  take?: number;
}): Promise<AuditEntry[]> {
  return prisma.adminAuditLog.findMany({
    where: options.targetUserId ? { targetUserId: options.targetUserId } : {},
    orderBy: { createdAt: "desc" },
    take: options.take ?? 100,
  });
}
