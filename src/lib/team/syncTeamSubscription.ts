import type Stripe from "stripe";
import { subscriptionToState } from "@/lib/billing/subscriptionState";
import { prisma } from "@/lib/prisma";

/**
 * Speglar en Stripe-prenumeration på `Team`-raden — teamens motsvarighet till
 * `syncSubscriptionToUser`, och webhooken provar den här FÖRST.
 *
 * Ordningen spelar roll: `syncSubscriptionToUser` faller tillbaka på
 * kund-id när metadata saknas, och skulle därmed kunna spegla en
 * teamprenumeration på ägarens personliga rad om den fick fråga först.
 * Returvärdet säger om prenumerationen var ett teams; falskt betyder att den
 * personliga vägen ska ta den.
 *
 * Teamet hittas i tre steg av samma skäl som användaren: händelser kommer i
 * oordning, och `metadata.teamId` finns bara på det vi själva skapade.
 */
export async function syncSubscriptionToTeam(
  subscription: Stripe.Subscription,
): Promise<boolean> {
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  const metadataTeamId = subscription.metadata?.teamId || null;

  const team = metadataTeamId
    ? await prisma.team.findUnique({ where: { id: metadataTeamId } })
    : ((await prisma.team.findUnique({
        where: { stripeSubscriptionId: subscription.id },
      })) ??
      (await prisma.team.findFirst({
        where: { stripeCustomerId: customerId },
      })));

  if (!team) {
    return false;
  }

  const state = subscriptionToState(subscription);

  // Platserna är prenumerationsradens kvantitet. Saknas den (ska inte hända,
  // men en payload är inte ett löfte) behålls det gamla talet — hellre en dag
  // gammal sanning än ett team med noll platser.
  const quantity = subscription.items?.data?.[0]?.quantity;

  await prisma.team.update({
    where: { id: team.id },
    data: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      subscriptionStatus: state.subscriptionStatus,
      currentPeriodEnd: state.currentPeriodEnd,
      collectionMethod: subscription.collection_method ?? undefined,
      ...(typeof quantity === "number" && quantity > 0
        ? { seats: quantity }
        : {}),
    },
  });

  return true;
}
