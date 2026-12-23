/**
 * Skapar Kundnytts produkter, priser och kampanjkuponger i Stripe.
 *
 * Körs en gång per Stripe-läge (test och live):
 *
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts
 *   STRIPE_SECRET_KEY=sk_live_... npx tsx scripts/stripe-setup.ts --webhook https://kundnytt.se
 *
 * Idempotent: allt slås upp innan det skapas, så en andra körning ändrar
 * ingenting. Det är därför id:n och lookup keys är deterministiska — de är
 * scriptets minne.
 *
 * `--webhook <bas-url>` skapar även webhook-endpointen och skriver ut dess
 * signeringshemlighet (`whsec_...`). Den visas bara vid skapandet, så kopiera
 * den till STRIPE_WEBHOOK_SECRET direkt.
 *
 * Priserna är `tax_behavior: inclusive` — det kunden ser är det kunden
 * betalar, och eventuell moms räknas inifrån beloppet den dag Stripe Tax
 * aktiveras. Att byta beteende senare kräver nya priser, inte en ändring.
 */

import "dotenv/config";
import Stripe from "stripe";
import {
  KAMPANJ_MANADER,
  KAMPANJ_MAX_TOTALT,
  PLANS,
  TEAM_BOLAG_PER_PLATS,
  TEAM_LOOKUP_KEY,
  TEAM_PLATS_PRIS_SEK,
} from "../src/lib/billing/plans";

const key = process.env.STRIPE_SECRET_KEY?.trim();

if (!key) {
  console.error("STRIPE_SECRET_KEY saknas. Sätt den i .env eller i kommandot.");
  process.exit(1);
}

const stripe = new Stripe(key);
const live = key.startsWith("sk_live_");

async function ensureProduct(planId: keyof typeof PLANS): Promise<Stripe.Product> {
  const plan = PLANS[planId];
  const productId = `kundnytt-${planId.toLowerCase()}`;

  try {
    const existing = await stripe.products.retrieve(productId);
    console.log(`Produkt finns redan: ${existing.id}`);
    return existing;
  } catch {
    const created = await stripe.products.create({
      id: productId,
      name: `Kundnytt ${plan.namn}`,
      description: `Omvärldsbevakning av upp till ${plan.bolag} bolag. Ett mejl varje morgon.`,
      metadata: { kundnytt_plan: plan.id },
    });
    console.log(`Produkt skapad: ${created.id}`);
    return created;
  }
}

async function ensurePrice(
  product: Stripe.Product,
  planId: keyof typeof PLANS,
): Promise<Stripe.Price> {
  const plan = PLANS[planId];

  const existing = await stripe.prices.list({
    lookup_keys: [plan.lookupKey],
    active: true,
    limit: 1,
  });

  if (existing.data[0]) {
    console.log(`Pris finns redan: ${existing.data[0].id} (${plan.lookupKey})`);
    return existing.data[0];
  }

  const created = await stripe.prices.create({
    product: product.id,
    lookup_key: plan.lookupKey,
    currency: "sek",
    unit_amount: plan.prisSek * 100,
    tax_behavior: "inclusive",
    recurring: { interval: "month" },
    nickname: `${plan.namn} månadsvis`,
  });

  console.log(`Pris skapat: ${created.id} (${plan.lookupKey}, ${plan.prisSek} kr/mån)`);
  return created;
}

async function ensureCoupon(planId: keyof typeof PLANS): Promise<void> {
  const plan = PLANS[planId];
  const rabattSek = plan.prisSek - plan.kampanjPrisSek;

  try {
    const existing = await stripe.coupons.retrieve(plan.kampanjCouponId);
    console.log(`Kupong finns redan: ${existing.id}`);
  } catch {
    const created = await stripe.coupons.create({
      id: plan.kampanjCouponId,
      name: `De 50 första — ${plan.namn} ${plan.kampanjPrisSek} kr/mån`,
      amount_off: rabattSek * 100,
      currency: "sek",
      duration: "repeating",
      duration_in_months: KAMPANJ_MANADER,
      // Bakstopp. Det riktiga taket — 50 totalt över båda planerna — räknas i
      // databasen (User.campaign) av startCheckoutAction.
      max_redemptions: KAMPANJ_MAX_TOTALT,
    });
    console.log(
      `Kupong skapad: ${created.id} (−${rabattSek} kr/mån i ${KAMPANJ_MANADER} mån)`,
    );
  }
}

/**
 * Team: en produkt med ett per-plats-pris. Kvantiteten på prenumerationen är
 * antalet platser; minimum tre platser upprätthålls i appen (parseSeats),
 * inte i Stripe — Stripe har inget minimum per rad.
 */
async function ensureTeam(): Promise<void> {
  const productId = "kundnytt-team";

  let product: Stripe.Product;

  try {
    product = await stripe.products.retrieve(productId);
    console.log(`Produkt finns redan: ${product.id}`);
  } catch {
    product = await stripe.products.create({
      id: productId,
      name: "Kundnytt Team",
      description: `Per plats och månad. Platserna delar en pott om ${TEAM_BOLAG_PER_PLATS} bolag per plats.`,
      metadata: { kundnytt_plan: "TEAM" },
    });
    console.log(`Produkt skapad: ${product.id}`);
  }

  const existing = await stripe.prices.list({
    lookup_keys: [TEAM_LOOKUP_KEY],
    active: true,
    limit: 1,
  });

  if (existing.data[0]) {
    console.log(`Pris finns redan: ${existing.data[0].id} (${TEAM_LOOKUP_KEY})`);
    return;
  }

  const created = await stripe.prices.create({
    product: product.id,
    lookup_key: TEAM_LOOKUP_KEY,
    currency: "sek",
    unit_amount: TEAM_PLATS_PRIS_SEK * 100,
    tax_behavior: "inclusive",
    recurring: { interval: "month" },
    nickname: "Team per plats, månadsvis",
  });

  console.log(
    `Pris skapat: ${created.id} (${TEAM_LOOKUP_KEY}, ${TEAM_PLATS_PRIS_SEK} kr/plats/mån)`,
  );
}

async function ensureWebhook(baseUrl: string): Promise<void> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/stripe/webhook`;

  const endpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = endpoints.data.find((endpoint) => endpoint.url === url);

  if (existing) {
    console.log(`Webhook finns redan: ${existing.id} → ${url}`);
    console.log("Hemligheten visas bara vid skapandet — finns i Dashboard vid behov.");
    return;
  }

  const created = await stripe.webhookEndpoints.create({
    url,
    enabled_events: [
      "checkout.session.completed",
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
    ],
  });

  console.log(`Webhook skapad: ${created.id} → ${url}`);
  console.log("");
  console.log("  LÄGG IN DEN HÄR SOM STRIPE_WEBHOOK_SECRET (visas aldrig igen):");
  console.log(`  ${created.secret}`);
  console.log("");
}

async function main(): Promise<void> {
  console.log(`Stripe-läge: ${live ? "LIVE" : "test"}`);
  console.log("");

  for (const planId of ["START", "PROFFS"] as const) {
    const product = await ensureProduct(planId);
    await ensurePrice(product, planId);
    await ensureCoupon(planId);
  }

  await ensureTeam();

  const webhookFlag = process.argv.indexOf("--webhook");

  if (webhookFlag !== -1) {
    const baseUrl = process.argv[webhookFlag + 1];

    if (!baseUrl?.startsWith("https://")) {
      console.error("--webhook kräver en https-bas-url, t.ex. https://kundnytt.se");
      process.exit(1);
    }

    await ensureWebhook(baseUrl);
  }

  console.log("Klart.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
