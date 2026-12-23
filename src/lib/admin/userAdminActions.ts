"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_ACTIONS, writeAuditLog } from "@/lib/admin/auditLog";
import {
  describeComp,
  isCompDuration,
  resolveCompUntil,
} from "@/lib/admin/compPremium";
import { requireAdminAction, type AdminActor } from "@/lib/admin/guard";
import {
  createAuthToken,
  EMAIL_VERIFICATION_TTL_MS,
} from "@/lib/auth/authTokens";
import { sendVerificationEmail } from "@/lib/auth/authEmails";
import { destroyAllUserSessions } from "@/lib/auth/session";
import { isPlanId, TRIAL_DAGAR } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";

/**
 * Adminpanelens skrivningar.
 *
 * **Varje åtgärd här börjar med `requireAdminAction()`, utan undantag.** En
 * serveråtgärd i Next är en publik HTTP-slutpunkt: den får ett stabilt id vid
 * bygget och går att posta till från vilken klient som helst, oavsett vilken
 * sida som råkar rendera formuläret. Att formuläret bara syns på `/admin`
 * skyddar därför ingenting alls — det enda som skyddar är kontrollen inuti
 * funktionen. Den som lägger till en åtgärd i den här filen och glömmer raden
 * har öppnat panelen för hela internet.
 *
 * **Fel sväljs, de kastas inte vidare.** En icke-admin som postar hit ska mötas
 * av att ingenting hände. Ett stackspår hade bekräftat att slutpunkten finns
 * och att den gör något, vilket är precis den upplysning en angripare letar
 * efter. Samma tysta nej som `setAdminPreviewAction` redan ger.
 *
 * **Ingen åtgärd här kan ta över ett konto.** Panelen kan verifiera en adress,
 * skicka en ny kod och logga ut kontot — men den kan inte skapa en session,
 * läsa ett lösenord eller läsa en verifieringskod. Det är samma gräns som
 * `/api/admin/verify-user` redan drar, och den är dragen med flit: ett
 * supportverktyg ska kunna öppna dörren för kunden, aldrig gå in i stället för
 * kunden.
 */

/** Gemensam form: hämta målkontot, eller ge upp tyst. */
async function loadTarget(
  formData: FormData,
): Promise<{ id: string; email: string } | null> {
  const userId = formData.get("userId");

  if (typeof userId !== "string" || userId.length === 0) {
    return null;
  }

  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
}

/**
 * Kör en åtgärd bakom grinden och uppdatera vyerna. Returnerar `null` när
 * anroparen inte är admin eller målet inte finns — anroparen behöver inte veta
 * vilket.
 */
async function withAdmin(
  formData: FormData,
  run: (
    actor: AdminActor,
    target: { id: string; email: string },
  ) => Promise<void>,
): Promise<void> {
  let targetId: string | null = null;

  try {
    const actor = await requireAdminAction();
    const target = await loadTarget(formData);

    if (!target) {
      return;
    }

    targetId = target.id;
    await run(actor, target);
  } catch (error) {
    // NotAdminError landar också här. Loggen är för mig; svaret utåt är
    // detsamma oavsett orsak.
    console.error("Adminåtgärden misslyckades:", error);
    return;
  }

  revalidatePath("/admin");

  if (targetId) {
    revalidatePath(`/admin/anvandare/${targetId}`);
  }
}

/**
 * Ger gratis premium.
 *
 * Skriver **bara** komp-fälten. `plan`, `subscriptionStatus` och Stripe-fälten
 * lämnas orörda — se `compPremium.ts` för varför de inte får handpåläggas.
 */
export async function grantCompPremiumAction(formData: FormData): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    const plan = formData.get("plan");
    const duration = formData.get("langd");

    if (!isPlanId(plan) || !isCompDuration(duration)) {
      return;
    }

    const until = resolveCompUntil(
      duration,
      typeof formData.get("slutdatum") === "string"
        ? (formData.get("slutdatum") as string)
        : null,
    );

    // `undefined` betyder att inmatningen inte gick att tolka — ett datum i
    // dåtid, eller ett tomt fält när "eget datum" valts. Att då sätta `null`
    // hade gett ett komp som gäller för alltid, vilket är motsatsen till vad
    // som begärdes.
    if (until === undefined) {
      return;
    }

    const rawNote = formData.get("anteckning");
    const note =
      typeof rawNote === "string" && rawNote.trim().length > 0
        ? rawNote.trim().slice(0, 500)
        : null;

    await prisma.user.update({
      where: { id: target.id },
      data: {
        compPlan: plan,
        compUntil: until,
        compGrantedAt: new Date(),
        compGrantedBy: actor.email,
        compNote: note,
      },
    });

    await writeAuditLog(
      actor,
      ADMIN_ACTIONS.compGrant,
      target,
      describeComp(plan, until, note),
    );
  });
}

/**
 * Tar bort gratis premium.
 *
 * Nollar `compPlan` och `compUntil` men **behåller** `compGrantedAt`,
 * `compGrantedBy` och `compNote`. Historiken är det enda som gör det möjligt
 * att senare svara på "hade det här kontot premium i våras, och varför?" —
 * och revisionsloggen bär ändå raden om borttagningen.
 */
export async function revokeCompPremiumAction(
  formData: FormData,
): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    await prisma.user.update({
      where: { id: target.id },
      data: { compPlan: null, compUntil: null },
    });

    await writeAuditLog(actor, ADMIN_ACTIONS.compRevoke, target, null);
  });
}

/**
 * Verifierar mejladressen för hand.
 *
 * Samma åtgärd som `/api/admin/verify-user?verify=1`, av samma skäl: de första
 * riktiga kunderna sitter bakom företagsfilter som håller kvar
 * verifieringsmejlet i minuter eller för alltid. Sätter bara `emailVerified` —
 * ingen session skapas, så kontot är fortfarande stängt utan kundens lösenord.
 */
export async function verifyEmailAction(formData: FormData): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    const user = await prisma.user.findUnique({
      where: { id: target.id },
      select: { emailVerified: true },
    });

    if (user?.emailVerified != null) {
      return;
    }

    await prisma.user.update({
      where: { id: target.id },
      data: { emailVerified: new Date() },
    });

    await writeAuditLog(actor, ADMIN_ACTIONS.verifyEmail, target, null);
  });
}

/**
 * Skickar en ny verifieringskod.
 *
 * **Returnerar aldrig koden.** Panelen kan utlösa ett utskick, aldrig avslöja
 * innehållet — samma gräns som `/api/admin/verify-user?resendCode=1`, och
 * skälet till att den routen kan vara påslagen i produktion medan
 * `/api/debug/verification-code` inte kan det.
 */
export async function resendVerificationAction(
  formData: FormData,
): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    const { code } = await createAuthToken({
      userId: target.id,
      purpose: "EMAIL_VERIFICATION",
      ttlMs: EMAIL_VERIFICATION_TTL_MS,
    });

    if (!code) {
      return;
    }

    await sendVerificationEmail(target.email, code);
    await writeAuditLog(actor, ADMIN_ACTIONS.resendCode, target, null);
  });
}

/**
 * Förlänger provperioden med ytterligare en full period, räknat från idag.
 *
 * Från idag och inte från det gamla slutdatumet: åtgärden används när någon
 * hör av sig efter att perioden tagit slut, och då är "fjorton dagar till"
 * vad som menas — inte fjorton dagar som redan passerat.
 */
export async function extendTrialAction(formData: FormData): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    const until = new Date(
      Date.now() + TRIAL_DAGAR * 24 * 60 * 60 * 1000,
    );

    await prisma.user.update({
      where: { id: target.id },
      data: { trialEndsAt: until },
    });

    await writeAuditLog(
      actor,
      ADMIN_ACTIONS.extendTrial,
      target,
      `Ny provperiod t.o.m. ${new Intl.DateTimeFormat("sv-SE", { dateStyle: "short" }).format(until)}`,
    );
  });
}

/**
 * Loggar ut kontot i alla webbläsare.
 *
 * Supportåtgärden för "jag har loggat in på en dator jag inte längre har".
 * Raderar sessionsraderna, vilket är hela poängen med att sessionerna bor i
 * databasen — se `auth/session.ts`.
 */
export async function signOutEverywhereAction(
  formData: FormData,
): Promise<void> {
  await withAdmin(formData, async (actor, target) => {
    await destroyAllUserSessions(target.id);
    await writeAuditLog(actor, ADMIN_ACTIONS.signOutEverywhere, target, null);
  });
}

/**
 * Sökformulärets åtgärd: gör om fälten till en adress och navigerar dit.
 *
 * En GET-liknande omväg genom en serveråtgärd, så att listan kan vara en
 * serverkomponent utan klientstate. Grinden gäller ändå — men det här är den
 * enda åtgärden som inte rör databasen, så ett tyst nej räcker.
 */
export async function searchUsersAction(formData: FormData): Promise<void> {
  try {
    await requireAdminAction();
  } catch {
    return;
  }

  const params = new URLSearchParams();
  const query = formData.get("q");
  const filter = formData.get("filter");

  if (typeof query === "string" && query.trim().length > 0) {
    params.set("q", query.trim());
  }

  if (typeof filter === "string" && filter.length > 0 && filter !== "alla") {
    params.set("filter", filter);
  }

  const suffix = params.toString();

  redirect(suffix.length > 0 ? `/admin?${suffix}` : "/admin");
}
