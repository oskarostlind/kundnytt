"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveAppBaseUrlFromHost } from "@/lib/appUrl";
import { getRequiredUserId } from "@/lib/auth";
import { MOMSREGISTRERAD } from "@/lib/legal/saljare";
import {
  generateTokenSecret,
  hashTokenSecret,
} from "@/lib/auth/authTokenSecret";
import {
  parseSeats,
  TEAM_FAKTURA_DAGAR,
  TEAM_LOOKUP_KEY,
} from "@/lib/billing/plans";
import {
  getPriceByLookupKey,
  getStripe,
  stripeConfigured,
} from "@/lib/billing/stripe";
import { prisma } from "@/lib/prisma";
import {
  canLeave,
  canRemoveMember,
  canTransferOwnership,
  minimumSeatsFor,
  seatsAvailable,
} from "@/lib/team/teamPolicy";
import { sendTeamInviteEmail } from "@/lib/team/teamEmails";

/**
 * Teamets skrivvägar: köp, inbjudningar, medlemskap och platser.
 *
 * Samma principer som betalflödet för enskilda konton: Stripes sidor gör
 * betalarbetet, webhooken är enda vägen prenumerationsstatus når databasen,
 * och varje regel som går att uttrycka utan databas bor i `teamPolicy.ts`
 * där den är testad.
 */

const TEAM_PATH = "/dashboard/team";
const INVITE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

async function resolveBaseUrl(): Promise<string | null> {
  const headerList = await headers();

  return resolveAppBaseUrlFromHost(
    headerList.get("x-forwarded-host") ?? headerList.get("host"),
    headerList.get("x-forwarded-proto"),
  );
}

function revalidateTeamViews(): void {
  revalidatePath(TEAM_PATH);
  revalidatePath("/dashboard/konto");
  revalidatePath("/dashboard/companies");
  revalidatePath("/dashboard");
}

/**
 * Hämtar eller skapar ägarens team inför en checkout.
 *
 * Teamet skapas FÖRE betalningen så att `teamId` kan resa med i Stripes
 * metadata — webhooken behöver den för att spegla på rätt rad. En övergiven
 * checkout lämnar då ett tomt team utan prenumeration; det är ofarligt och
 * återanvänds vid nästa försök i stället för att bli en dublett.
 */
async function ensureOwnedTeam(userId: string, name: string): Promise<string> {
  const existing = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: { id: true, subscriptionStatus: true },
  });

  if (existing) {
    await prisma.team.update({
      where: { id: existing.id },
      data: { name },
    });
    return existing.id;
  }

  const created = await prisma.team.create({
    data: {
      name,
      ownerId: userId,
      members: { connect: { id: userId } },
    },
    select: { id: true },
  });

  return created.id;
}

function readTeamName(formData: FormData): string | null {
  const raw = formData.get("teamName");
  const name = typeof raw === "string" ? raw.trim().slice(0, 80) : "";

  return name.length > 0 ? name : null;
}

/**
 * Gemensam validering för båda köpvägarna. Returnerar det som behövs, eller
 * omdirigerar med ett fel som prissidan kan visa.
 */
async function prepareTeamPurchase(formData: FormData): Promise<{
  userId: string;
  userEmail: string;
  teamId: string;
  seats: number;
  teamName: string;
}> {
  const userId = await getRequiredUserId();

  const seats = parseSeats(formData.get("seats"));

  if (seats === null) {
    redirect("/priser?fel=platser");
  }

  const teamName = readTeamName(formData);

  if (!teamName) {
    redirect("/priser?fel=teamnamn");
  }

  if (!stripeConfigured()) {
    redirect("/priser?fel=stripe");
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, teamId: true, subscriptionStatus: true },
  });

  // Den som redan är med i ett team köper inte ett till — och den som är
  // medlem i någon annans team ska lämna det först, medvetet.
  if (user.teamId) {
    const owned = await prisma.team.findUnique({
      where: { ownerId: userId },
      select: { id: true, subscriptionStatus: true },
    });

    if (!owned || owned.id !== user.teamId) {
      redirect("/priser?fel=redan-i-team");
    }

    if (
      owned.subscriptionStatus &&
      ["active", "trialing", "past_due"].includes(owned.subscriptionStatus)
    ) {
      redirect("/dashboard/team?fel=redan-prenumerant");
    }
  }

  const teamId = await ensureOwnedTeam(userId, teamName);

  // Ägaren är också en medlem — koppla om det inte redan är gjort.
  await prisma.user.update({
    where: { id: userId },
    data: { teamId },
  });

  return { userId, userEmail: user.email, teamId, seats, teamName };
}

/** Kortvägen: Stripes checkout med platsantalet som kvantitet. */
export async function startTeamCheckoutAction(
  formData: FormData,
): Promise<void> {
  const { userId, userEmail, teamId, seats } =
    await prepareTeamPurchase(formData);

  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    redirect("/priser?fel=adress");
  }

  const stripe = getStripe();
  const price = await getPriceByLookupKey(TEAM_LOOKUP_KEY);

  const team = await prisma.team.findUniqueOrThrow({
    where: { id: teamId },
    select: { stripeCustomerId: true },
  });

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    locale: "sv",
    line_items: [{ price: price.id, quantity: seats }],
    ...(team.stripeCustomerId
      ? { customer: team.stripeCustomerId }
      : { customer_email: userEmail }),
    tax_id_collection: { enabled: true },
    billing_address_collection: "auto",
    // Samma momsflagga som den personliga kassan — se `lib/legal/saljare.ts`.
    ...(MOMSREGISTRERAD
      ? {
          automatic_tax: { enabled: true },
          customer_update: team.stripeCustomerId
            ? ({ address: "auto", name: "auto" } as const)
            : undefined,
        }
      : {}),
    client_reference_id: userId,
    metadata: { type: "team", teamId, userId },
    subscription_data: {
      metadata: { type: "team", teamId },
    },
    success_url: `${baseUrl}${TEAM_PATH}?betalning=klar`,
    cancel_url: `${baseUrl}/priser?avbruten=1`,
  });

  if (!session.url) {
    redirect("/priser?fel=stripe");
  }

  redirect(session.url);
}

/**
 * Fakturavägen: prenumerationen skapas direkt med `send_invoice` och 14
 * dagars betalningsvillkor — inget kort, ingen checkout. Stripe mejlar
 * fakturan med en betalsida; tjänsten öppnas direkt och stängs via samma
 * past_due-trappa som allt annat om fakturan aldrig betalas. Det är
 * medveten kreditrisk: en inköpsavdelning som får vänta på "betald" innan
 * teamet fungerar köper någon annans produkt i stället.
 */
export async function startTeamInvoiceAction(
  formData: FormData,
): Promise<void> {
  const { userEmail, teamId, seats, teamName } =
    await prepareTeamPurchase(formData);

  const rawBillingEmail = formData.get("billingEmail");
  const billingEmail =
    typeof rawBillingEmail === "string" && rawBillingEmail.includes("@")
      ? rawBillingEmail.trim()
      : userEmail;

  const stripe = getStripe();
  const price = await getPriceByLookupKey(TEAM_LOOKUP_KEY);

  const team = await prisma.team.findUniqueOrThrow({
    where: { id: teamId },
    select: { stripeCustomerId: true, stripeSubscriptionId: true },
  });

  if (team.stripeSubscriptionId) {
    redirect(`${TEAM_PATH}?fel=redan-prenumerant`);
  }

  const customerId =
    team.stripeCustomerId ??
    (
      await stripe.customers.create({
        email: billingEmail,
        name: teamName,
        metadata: { teamId },
      })
    ).id;

  const subscription = await stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: price.id, quantity: seats }],
    collection_method: "send_invoice",
    days_until_due: TEAM_FAKTURA_DAGAR,
    // Fakturavägen behöver momsen lika mycket som kassan — mer, faktiskt: en
    // faktura utan korrekt moms är ett dokument köparens ekonomiavdelning
    // skickar tillbaka.
    ...(MOMSREGISTRERAD ? { automatic_tax: { enabled: true } } : {}),
    metadata: { type: "team", teamId },
  });

  // Skicka fakturan direkt i stället för att vänta på Stripes timme långa
  // auto-finalisering — ägaren sitter och tittar på sidan just nu.
  const invoiceId =
    typeof subscription.latest_invoice === "string"
      ? subscription.latest_invoice
      : subscription.latest_invoice?.id;

  if (invoiceId) {
    try {
      await stripe.invoices.finalizeInvoice(invoiceId);
      await stripe.invoices.sendInvoice(invoiceId);
    } catch (error) {
      // Fakturan finaliseras och skickas av Stripe själv inom en timme om
      // det här misslyckas — prenumerationen är redan skapad och giltig.
      console.error("Kunde inte skicka teamfakturan direkt:", error);
    }
  }

  // Spegla direkt så att sidan ägaren landar på visar rätt utan att vänta på
  // webhooken. Webhooken skriver samma sak strax efter — idempotent.
  await prisma.team.update({
    where: { id: teamId },
    data: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      subscriptionStatus: subscription.status,
      collectionMethod: "send_invoice",
      seats,
    },
  });

  revalidateTeamViews();
  redirect(`${TEAM_PATH}?faktura=skickad`);
}

export interface TeamActionResult {
  ok: boolean;
  error?: string;
}

/** Bjuder in en adress. Inbjudan tar en plats tills den accepterats/löpt ut. */
export async function inviteMemberAction(
  formData: FormData,
): Promise<TeamActionResult> {
  const userId = await getRequiredUserId();

  const rawEmail = formData.get("email");
  const email =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (!email.includes("@")) {
    return { ok: false, error: "Det där ser inte ut som en mejladress." };
  }

  const team = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: {
      id: true,
      name: true,
      seats: true,
      subscriptionStatus: true,
      _count: {
        select: {
          members: true,
          invites: { where: { expiresAt: { gt: new Date() } } },
        },
      },
    },
  });

  if (!team) {
    return { ok: false, error: "Bara teamets ägare kan bjuda in." };
  }

  if (
    !seatsAvailable({
      seats: team.seats,
      members: team._count.members,
      pendingInvites: team._count.invites,
    })
  ) {
    return {
      ok: false,
      error:
        "Alla platser är upptagna. Köp fler platser, eller ta bort en väntande inbjudan.",
    };
  }

  const existingMember = await prisma.user.findUnique({
    where: { email },
    select: { teamId: true },
  });

  if (existingMember?.teamId === team.id) {
    return { ok: false, error: "Den adressen är redan medlem i teamet." };
  }

  if (existingMember?.teamId) {
    return {
      ok: false,
      error:
        "Den adressen tillhör redan ett annat team. Personen behöver lämna det först.",
    };
  }

  const inviter = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });

  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    return {
      ok: false,
      error: "Tjänsten vet inte sin publika adress — inbjudan kan inte byggas.",
    };
  }

  const secret = generateTokenSecret();

  // Upsert: en ny inbjudan till samma adress ersätter den gamla i stället
  // för att krocka med unikhetsregeln — det är så "skicka igen" fungerar.
  await prisma.teamInvite.upsert({
    where: { teamId_email: { teamId: team.id, email } },
    create: {
      teamId: team.id,
      email,
      tokenHash: hashTokenSecret(secret),
      expiresAt: new Date(Date.now() + INVITE_VALIDITY_MS),
    },
    update: {
      tokenHash: hashTokenSecret(secret),
      expiresAt: new Date(Date.now() + INVITE_VALIDITY_MS),
    },
  });

  try {
    await sendTeamInviteEmail(
      email,
      team.name,
      inviter.email,
      `${baseUrl}/team/inbjudan?t=${secret}`,
    );
  } catch (error) {
    console.error("Inbjudningsmejlet kunde inte skickas:", error);
    return {
      ok: false,
      error: "Inbjudan sparades men mejlet kunde inte skickas. Försök igen.",
    };
  }

  revalidateTeamViews();
  return { ok: true };
}

export async function cancelInviteAction(inviteId: string): Promise<void> {
  const userId = await getRequiredUserId();

  await prisma.teamInvite.deleteMany({
    where: { id: inviteId, team: { ownerId: userId } },
  });

  revalidateTeamViews();
}

export type AcceptInviteResult =
  | { ok: true; teamName: string }
  | {
      ok: false;
      reason: "ogiltig" | "utgangen" | "fel-adress" | "redan-i-team";
    };

/**
 * Accept: kräver inloggning, och att den inloggades adress är den inbjudna.
 * Utan adresskravet blir en vidarebefordrad inbjudan en väg in för vem som
 * helst — länken är en nyckel, adressen är låset.
 */
export async function acceptInviteAction(
  secret: string,
): Promise<AcceptInviteResult> {
  const userId = await getRequiredUserId();

  const invite = await prisma.teamInvite.findUnique({
    where: { tokenHash: hashTokenSecret(secret) },
    select: {
      id: true,
      email: true,
      expiresAt: true,
      team: { select: { id: true, name: true } },
    },
  });

  if (!invite) {
    return { ok: false, reason: "ogiltig" };
  }

  if (invite.expiresAt.getTime() < Date.now()) {
    return { ok: false, reason: "utgangen" };
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, teamId: true },
  });

  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return { ok: false, reason: "fel-adress" };
  }

  if (user.teamId && user.teamId !== invite.team.id) {
    return { ok: false, reason: "redan-i-team" };
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { teamId: invite.team.id },
    }),
    prisma.teamInvite.delete({ where: { id: invite.id } }),
  ]);

  revalidateTeamViews();
  return { ok: true, teamName: invite.team.name };
}

export async function acceptInviteFormAction(
  formData: FormData,
): Promise<void> {
  const raw = formData.get("t");
  const secret = typeof raw === "string" ? raw : "";

  const result = await acceptInviteAction(secret);

  if (result.ok) {
    redirect(`${TEAM_PATH}?valkommen=1`);
  }

  redirect(`/team/inbjudan?t=${encodeURIComponent(secret)}&fel=${result.reason}`);
}

/**
 * Tar bort en medlem. Bevakningarna pausas (de räknas inte längre mot någon
 * pott och morgonkörningen hoppar över kontot om ingen egen plan finns) —
 * ingenting raderas, kontot är personens eget.
 */
export async function removeMemberAction(memberId: string): Promise<void> {
  const userId = await getRequiredUserId();

  const team = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: { id: true, ownerId: true },
  });

  if (!team || !canRemoveMember(userId, team.ownerId, memberId)) {
    return;
  }

  await prisma.user.updateMany({
    where: { id: memberId, teamId: team.id },
    data: { teamId: null },
  });

  revalidateTeamViews();
}

export async function leaveTeamAction(): Promise<void> {
  const userId = await getRequiredUserId();

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      teamId: true,
      team: { select: { ownerId: true } },
    },
  });

  if (!user.teamId || !user.team || !canLeave(userId, user.team.ownerId)) {
    return;
  }

  await prisma.user.update({
    where: { id: userId },
    data: { teamId: null },
  });

  revalidateTeamViews();
  redirect("/dashboard/konto?team=lamnat");
}

/** Överlåter ägarskapet till en befintlig medlem. Teamet har alltid en ägare. */
export async function transferOwnershipAction(
  memberId: string,
): Promise<void> {
  const userId = await getRequiredUserId();

  const team = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: { id: true, ownerId: true },
  });

  if (!team) {
    return;
  }

  const target = await prisma.user.findUnique({
    where: { id: memberId },
    select: { teamId: true },
  });

  if (
    !canTransferOwnership(
      userId,
      team.ownerId,
      memberId,
      target?.teamId === team.id,
    )
  ) {
    return;
  }

  await prisma.team.update({
    where: { id: team.id },
    data: { ownerId: memberId },
  });

  revalidateTeamViews();
}

/**
 * Ändrar antalet platser. Fler platser debiteras direkt (proration på en
 * faktura), färre träder i kraft utan återbetalning — det är "färre vid
 * nästa förnyelse" uttryckt i pengar, utan kreditnotor. Golvet är antalet
 * medlemmar plus väntande inbjudningar: stolen någon sitter på säljs inte.
 */
export async function updateSeatsAction(formData: FormData): Promise<void> {
  const userId = await getRequiredUserId();

  const seats = parseSeats(formData.get("seats"));

  if (seats === null) {
    redirect(`${TEAM_PATH}?fel=platser`);
  }

  const team = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: {
      id: true,
      seats: true,
      stripeSubscriptionId: true,
      _count: {
        select: {
          members: true,
          invites: { where: { expiresAt: { gt: new Date() } } },
        },
      },
    },
  });

  if (!team?.stripeSubscriptionId) {
    redirect(`${TEAM_PATH}?fel=ingen-prenumeration`);
  }

  const floor = minimumSeatsFor({
    seats: team.seats,
    members: team._count.members,
    pendingInvites: team._count.invites,
  });

  if (seats < floor) {
    redirect(`${TEAM_PATH}?fel=platser-golv&golv=${floor}`);
  }

  const stripe = getStripe();
  const subscription = await stripe.subscriptions.retrieve(
    team.stripeSubscriptionId,
  );
  const item = subscription.items.data[0];

  if (!item) {
    redirect(`${TEAM_PATH}?fel=stripe`);
  }

  const increasing = seats > team.seats;

  await stripe.subscriptions.update(team.stripeSubscriptionId, {
    items: [{ id: item.id, quantity: seats }],
    proration_behavior: increasing ? "always_invoice" : "none",
  });

  // Spegla direkt av samma skäl som i fakturavägen; webhooken skriver samma
  // sak strax efter.
  await prisma.team.update({
    where: { id: team.id },
    data: { seats },
  });

  revalidateTeamViews();
  redirect(`${TEAM_PATH}?platser=uppdaterade`);
}

/** Kundportalen för teamets betalning — kort, kvitton, uppsägning. */
export async function openTeamPortalAction(): Promise<void> {
  const userId = await getRequiredUserId();

  const team = await prisma.team.findUnique({
    where: { ownerId: userId },
    select: { stripeCustomerId: true },
  });

  if (!team?.stripeCustomerId) {
    redirect(TEAM_PATH);
  }

  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    redirect(`${TEAM_PATH}?fel=adress`);
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: team.stripeCustomerId,
    return_url: `${baseUrl}${TEAM_PATH}`,
  });

  redirect(session.url);
}
