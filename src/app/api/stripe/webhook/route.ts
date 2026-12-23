import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { getStripe } from "@/lib/billing/stripe";
import { syncSubscriptionToUser } from "@/lib/billing/syncSubscription";
import { syncSubscriptionToTeam } from "@/lib/team/syncTeamSubscription";
import { prisma } from "@/lib/prisma";

/**
 * Stripes webhook — enda vägen prenumerationsstatus kommer in i databasen.
 *
 * Appen frågar aldrig Stripe synkront om vad ett konto får göra; den läser
 * spegeln på `User` som den här routen underhåller. Det gör webhooken till
 * betalningens ryggrad: går den sönder märks det som att betalande kunder
 * inte får sina rättigheter, inte som ett fel i loggen. Därav kvitteringen
 * längst ner även för händelser vi inte bryr oss om — en okvitterad webhook
 * stängs av av Stripe efter upprepade fel, och då slutar *allt* synka.
 *
 * Signaturen verifieras mot `STRIPE_WEBHOOK_SECRET`. Utan verifiering kan vem
 * som helst POST:a en påhittad "prenumeration aktiv"-händelse och ge sig
 * själv tillgång.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET saknas — webhooken kan inte verifieras.");
    return NextResponse.json({ error: "not configured" }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "missing signature" }, { status: 400 });
  }

  const payload = await request.text();

  let event: Stripe.Event;

  try {
    event = await getStripe().webhooks.constructEventAsync(
      payload,
      signature,
      secret,
    );
  } catch (error) {
    console.error("Stripe-webhook: ogiltig signatur.", error);
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      await handleCheckoutCompleted(event.data.object);
      break;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      // Teamvägen frågar först: den matchar bara prenumerationer den känner
      // igen, medan användarvägen faller tillbaka på kund-id och därför
      // skulle kunna spegla ett teams prenumeration på ägarens personliga
      // rad om den fick gå före.
      const handledByTeam = await syncSubscriptionToTeam(event.data.object);

      if (!handledByTeam) {
        await syncSubscriptionToUser(event.data.object);
      }
      break;
    }

    default:
      // Medvetet tyst: vi prenumererar bara på de händelser vi hanterar, men
      // en felkonfigurerad endpoint ska inte börja fela på övriga.
      break;
  }

  return NextResponse.json({ received: true });
}

/**
 * Checkouten är klar: knyt Stripe-kunden till kontot och spegla
 * prenumerationen direkt, utan att vänta på subscription-händelsen.
 *
 * Kampanjfältet skrivs här och bara här — det är inlösenögonblicket som
 * räknas mot "de 50 första", inte varje senare uppdatering.
 */
async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session,
): Promise<void> {
  // En team-checkout knyter Stripe-kunden till TEAMET, inte till ägarens
  // personliga rad — annars ser ägarens konto ut att ha en egen prenumeration
  // och kundportalen öppnar fel kund.
  if (session.metadata?.type === "team" && session.metadata.teamId) {
    await handleTeamCheckoutCompleted(session, session.metadata.teamId);
    return;
  }

  const userId = session.metadata?.userId || session.client_reference_id;

  if (!userId) {
    console.error(`Stripe-webhook: checkout ${session.id} utan userId.`);
    return;
  }

  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;

  const kampanj = session.metadata?.kampanj || null;

  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      ...(kampanj ? { campaign: kampanj } : {}),
    },
  });

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  if (subscriptionId) {
    const subscription =
      await getStripe().subscriptions.retrieve(subscriptionId);
    await syncSubscriptionToUser(subscription);
  }
}

async function handleTeamCheckoutCompleted(
  session: Stripe.Checkout.Session,
  teamId: string,
): Promise<void> {
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;

  if (customerId) {
    await prisma.team
      .update({
        where: { id: teamId },
        data: { stripeCustomerId: customerId },
      })
      .catch((error) => {
        console.error(
          `Stripe-webhook: team ${teamId} saknas för checkout ${session.id}.`,
          error,
        );
      });
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  if (subscriptionId) {
    const subscription =
      await getStripe().subscriptions.retrieve(subscriptionId);
    await syncSubscriptionToTeam(subscription);
  }
}
