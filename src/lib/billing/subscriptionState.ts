import { isPlanId, PLANS, type PlanId } from "@/lib/billing/plans";

/**
 * Översättningen från en Stripe-prenumeration till det vi speglar på `User`.
 *
 * Ren funktion, skild från webhooken som anropar den: signaturverifiering och
 * databasskrivning går inte att enhetstesta utan nät, men just den här
 * översättningen är där buggarna skulle bo — fel plan ur fel fält, en period
 * som läses ur en API-version som flyttat på den.
 */

/**
 * Det lilla vi behöver ur `Stripe.Subscription`. Egen typ i stället för
 * Stripes, så att testerna kan bygga objektet utan att härma hela API-ytan —
 * och så att det syns exakt vilka fält logiken faktiskt rör.
 */
export interface SubscriptionSnapshot {
  status: string;
  metadata?: Record<string, string> | null;
  items?: {
    data?: Array<{
      current_period_end?: number | null;
      price?: { lookup_key?: string | null } | null;
    }> | null;
  } | null;
  /** Fanns på prenumerationen t.o.m. API-version 2025-02; sedan flyttad till raden. */
  current_period_end?: number | null;
}

export interface SubscriptionState {
  plan: PlanId | null;
  subscriptionStatus: string;
  currentPeriodEnd: Date | null;
}

/**
 * Planen härleds i första hand ur prisets lookup key — den beskriver vad
 * kunden faktiskt betalar för just nu, även efter ett planbyte i kundportalen.
 * Metadata är reserv: den sattes vid checkouten och följer inte med ett byte.
 */
function resolvePlan(subscription: SubscriptionSnapshot): PlanId | null {
  const lookupKey = subscription.items?.data?.[0]?.price?.lookup_key;

  if (lookupKey) {
    for (const plan of Object.values(PLANS)) {
      if (plan.lookupKey === lookupKey) {
        return plan.id;
      }
    }
  }

  const metadataPlan = subscription.metadata?.plan;

  return isPlanId(metadataPlan) ? metadataPlan : null;
}

/**
 * Periodslutet flyttade från prenumerationen till prenumerationsraden i
 * Stripes API-version 2025-03. Läs raden först, fall tillbaka på det gamla
 * fältet — då överlever koden både en API-uppgradering och en gammal payload.
 */
function resolvePeriodEnd(subscription: SubscriptionSnapshot): Date | null {
  const seconds =
    subscription.items?.data?.[0]?.current_period_end ??
    subscription.current_period_end;

  return typeof seconds === "number" && Number.isFinite(seconds)
    ? new Date(seconds * 1000)
    : null;
}

export function subscriptionToState(
  subscription: SubscriptionSnapshot,
): SubscriptionState {
  return {
    plan: resolvePlan(subscription),
    subscriptionStatus: subscription.status,
    currentPeriodEnd: resolvePeriodEnd(subscription),
  };
}
