import Stripe from "stripe";

/**
 * Stripe-klienten, skapad först när någon faktiskt behöver den.
 *
 * Lat initiering och inte en modulkonstant, därför att modulen importeras av
 * sidor som ska kunna rendera även i en miljö utan `STRIPE_SECRET_KEY` — en
 * lokal utvecklingsmiljö, eller bygget. Att sakna nyckeln ska ge ett tydligt
 * fel när en betalning försöks, inte en krasch vid import.
 */

let client: Stripe | null = null;

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();

  if (!key) {
    throw new Error(
      "STRIPE_SECRET_KEY saknas — betalningar kan inte hanteras utan den.",
    );
  }

  if (!client) {
    client = new Stripe(key);
  }

  return client;
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

/**
 * Slår upp ett pris på dess lookup key.
 *
 * Nyckeln i stället för ett price-id i miljövariabler: samma kod fungerar mot
 * test- och liveläget utan att någon behöver hålla två uppsättningar id:n i
 * synk. Setup-scriptet (`scripts/stripe-setup.ts`) garanterar att nycklarna
 * finns.
 */
export async function getPriceByLookupKey(
  lookupKey: string,
): Promise<Stripe.Price> {
  const stripe = getStripe();
  const prices = await stripe.prices.list({
    lookup_keys: [lookupKey],
    active: true,
    limit: 1,
  });

  const price = prices.data[0];

  if (!price) {
    throw new Error(
      `Inget aktivt pris med lookup key "${lookupKey}" i Stripe. ` +
        `Kör scripts/stripe-setup.ts mot rätt Stripe-läge.`,
    );
  }

  return price;
}
