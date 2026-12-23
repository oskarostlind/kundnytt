"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveAppBaseUrlFromHost } from "@/lib/appUrl";
import { getRequiredUserId } from "@/lib/auth";
import { MOMSREGISTRERAD } from "@/lib/legal/saljare";
import {
  isPlanId,
  KAMPANJ_MAX_TOTALT,
  normalizeKampanjkod,
  PLANS,
} from "@/lib/billing/plans";
import {
  getPriceByLookupKey,
  getStripe,
  stripeConfigured,
} from "@/lib/billing/stripe";
import { prisma } from "@/lib/prisma";

/**
 * Betalflödets serverfunktioner: till kassan, och till kundportalen.
 *
 * Själva betalsidorna är Stripes egna. Vi bygger ingen kortinmatning och rör
 * aldrig kortdata — appen skapar en session, skickar användaren till Stripe
 * och får svaret via webhooken. Det är hela PCI-frågan avklarad.
 */

async function resolveBaseUrl(): Promise<string | null> {
  const headerList = await headers();

  return resolveAppBaseUrlFromHost(
    headerList.get("x-forwarded-host") ?? headerList.get("host"),
    headerList.get("x-forwarded-proto"),
  );
}

export async function startCheckoutAction(formData: FormData): Promise<void> {
  const userId = await getRequiredUserId();
  const rawPlan = formData.get("plan");

  if (!isPlanId(rawPlan)) {
    redirect("/priser?fel=plan");
  }

  const plan = PLANS[rawPlan];

  if (!stripeConfigured()) {
    redirect("/priser?fel=stripe");
  }

  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    redirect("/priser?fel=adress");
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, stripeCustomerId: true, subscriptionStatus: true },
  });

  // En aktiv prenumeration byts i kundportalen, inte genom en andra checkout —
  // två parallella prenumerationer är ett städjobb hos Stripe och en dubbel
  // dragning för kunden.
  if (
    user.subscriptionStatus &&
    ["active", "trialing", "past_due"].includes(user.subscriptionStatus)
  ) {
    redirect("/dashboard/konto?fel=redan-prenumerant");
  }

  // Kampanjkoden kontrolleras server-side: koden i formuläret är bara ett
  // önskemål. Taket "de 50 första" räknas i vår databas — Stripes
  // max_redemptions per kupong är bakstopp, inte sanningen.
  const kampanjkod = normalizeKampanjkod(formData.get("kampanjkod"));
  let discounts: Array<{ coupon: string }> | undefined;
  let kampanjMetadata: Record<string, string> = {};

  if (kampanjkod) {
    const inlosta = await prisma.user.count({
      where: { campaign: kampanjkod },
    });

    if (inlosta >= KAMPANJ_MAX_TOTALT) {
      redirect("/priser?fel=kampanj-slut");
    }

    discounts = [{ coupon: plan.kampanjCouponId }];
    kampanjMetadata = { kampanj: kampanjkod };
  } else if (
    typeof formData.get("kampanjkod") === "string" &&
    (formData.get("kampanjkod") as string).trim() !== ""
  ) {
    // En ifylld men felaktig kod ska säga ifrån, inte tyst debitera fullpris.
    redirect("/priser?fel=kod");
  }

  const stripe = getStripe();
  const price = await getPriceByLookupKey(plan.lookupKey);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    locale: "sv",
    line_items: [{ price: price.id, quantity: 1 }],
    ...(discounts ? { discounts } : {}),

    // Momsen. Se `lib/legal/saljare.ts` för varför det är en flagga.
    //
    // Momsfri i dag: Stripe Tax är av, och 119 kr är vad kunden betalar.
    // Slås flaggan på räknar Stripe ut 25 % för svenska köpare och omvänd
    // betalningsskyldighet för EU-företag med giltigt VAT-nummer — det är
    // den enda "valbarhet" som finns i momsen, och den avgörs av VIES, inte
    // av en kryssruta.
    ...(MOMSREGISTRERAD
      ? {
          automatic_tax: { enabled: true },
          customer_update: user.stripeCustomerId
            ? ({ address: "auto", name: "auto" } as const)
            : undefined,
        }
      : {}),

    // Återanvänd Stripe-kunden om det finns en; annars förifyll mejlen så att
    // kvitton och portalinloggning hamnar rätt utan omskrivning.
    ...(user.stripeCustomerId
      ? { customer: user.stripeCustomerId }
      : { customer_email: user.email }),

    // "Jag handlar som företag"-kryssrutan i Stripes kassa. Det är så valet
    // företag/privatperson görs — organisationsnumret hamnar på kvittot och
    // kunden slipper välja innan kassan.
    tax_id_collection: { enabled: true },
    billing_address_collection: "auto",

    client_reference_id: userId,
    metadata: { userId, plan: plan.id, ...kampanjMetadata },
    subscription_data: {
      metadata: { userId, plan: plan.id },
    },

    success_url: `${baseUrl}/dashboard/konto?betalning=klar`,
    cancel_url: `${baseUrl}/priser?avbruten=1`,
  });

  if (!session.url) {
    redirect("/priser?fel=stripe");
  }

  redirect(session.url);
}

/**
 * Kundportalen: kortbyte, kvitton, planbyte och uppsägning sköts av Stripe.
 * Att bygga egna vyer för det vore att återuppfinna sidor Stripe redan
 * underhåller — inklusive de juridiska (SCA, kvittokrav).
 */
export async function openPortalAction(): Promise<void> {
  const userId = await getRequiredUserId();

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { stripeCustomerId: true },
  });

  if (!user.stripeCustomerId) {
    redirect("/priser");
  }

  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    redirect("/dashboard/konto?fel=adress");
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${baseUrl}/dashboard/konto`,
  });

  redirect(session.url);
}
