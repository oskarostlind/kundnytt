import type Stripe from "stripe";
import { subscriptionToState } from "@/lib/billing/subscriptionState";
import { prisma } from "@/lib/prisma";

/**
 * Speglar en Stripe-prenumeration på `User`-raden.
 *
 * Användaren hittas i första hand på `metadata.userId` (sattes vid
 * checkouten), i andra hand på kund-id:t. Två vägar därför att händelser kan
 * komma i oordning: `customer.subscription.created` kan nå oss före
 * `checkout.session.completed` som är den som skriver `stripeCustomerId`.
 */
export async function syncSubscriptionToUser(
  subscription: Stripe.Subscription,
): Promise<void> {
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  const metadataUserId = subscription.metadata?.userId || null;

  const user = metadataUserId
    ? await prisma.user.findUnique({ where: { id: metadataUserId } })
    : await prisma.user.findUnique({
        where: { stripeCustomerId: customerId },
      });

  if (!user) {
    // Ingen rad att spegla på — kontot kan vara raderat medan prenumerationen
    // levde kvar hos Stripe. Logga och kvittera; en retry gör inte saken
    // bättre och en okvitterad webhook stänger så småningom av endpointen.
    console.error(
      `Stripe-webhook: ingen användare för prenumeration ${subscription.id} (kund ${customerId}).`,
    );
    return;
  }

  const state = subscriptionToState(subscription);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      subscriptionStatus: state.subscriptionStatus,
      // Planen skrivs bara när den kunnat härledas. En payload med okänt pris
      // ska inte nolla en känd plan — hellre en dag gammal sanning än ingen.
      ...(state.plan ? { plan: state.plan } : {}),
      currentPeriodEnd: state.currentPeriodEnd,
    },
  });
}
