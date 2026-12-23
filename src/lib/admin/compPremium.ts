/**
 * Gratis premium — en plan tjänsten ger bort.
 *
 * **Varför egna fält och inte "sätt subscriptionStatus till active".** Det
 * senare hade fungerat på dagen ett: varje rättighetskontroll i appen läser
 * redan `subscriptionStatus`, så ett handpåsatt `active` hade gett tillgång
 * utan en rad ny kod. Det valdes bort av tre skäl, och alla tre är sådana som
 * gör ont först långt senare:
 *
 * 1. **Bokföringen ljuger.** Ett komp-konto blir omöjligt att skilja från en
 *    betalande kund. "Hur många kunder har vi" är då inte längre en fråga
 *    databasen kan svara på.
 * 2. **Stripe äger de fälten.** `subscriptionStatus`, `plan` och
 *    `stripeSubscriptionId` skrivs av webhooken utifrån vad Stripe säger. Att
 *    skriva dit ett värde för hand är att sätta ett värde i ett fält vars
 *    sanningskälla ligger någon annanstans, och nästa synkronisering är fri
 *    att skriva över det utan att det ser ut som en bugg.
 * 3. **Det går inte att låta löpa ut.** Ingen rättighetskontroll i appen
 *    tittar på `currentPeriodEnd` — den är text på kontosidan. En gratismånad
 *    hade därför i praktiken blivit för alltid, och upptäckts av ingen.
 *
 * Därför `compPlan` + `compUntil` vid sidan av, additivt och nullbart:
 * databasen kan säga *att* kontot fått något gratis, *vilken* nivå, *till
 * när*, *av vem* och *varför*. Stripe-fälten lämnas orörda, så en komp-kund
 * som senare tecknar en riktig plan bara får den ovanpå.
 *
 * `compUntil = null` betyder tills vidare. Det är ett medvetet val och inte en
 * lucka: en kompad partner eller ett testkonto ska inte tyst sluta fungera en
 * morgon för att någon glömde förlänga.
 */

import { PLANS, type PlanId } from "@/lib/billing/plans";

/** Ett aktivt komp ger sin plans bolagstak. Utgånget komp ger ingenting. */
export function isCompActive(
  compPlan: PlanId | null | undefined,
  compUntil: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (compPlan == null) {
    return false;
  }

  return compUntil == null || compUntil.getTime() > now.getTime();
}

/** Bolagstaket ett aktivt komp ger. 0 när kompet saknas eller löpt ut. */
export function compCompanyLimit(
  compPlan: PlanId | null | undefined,
  compUntil: Date | null | undefined,
  now: Date = new Date(),
): number {
  return isCompActive(compPlan, compUntil, now) ? PLANS[compPlan!].bolag : 0;
}

/**
 * Längderna panelen erbjuder. Tal i månader, plus "tills vidare".
 *
 * En sluten lista och inte ett fritt datumfält: valet ska gå att göra på en
 * sekund, och de datum man faktiskt vill ha är ändå bara en handfull. Ett
 * exakt datum finns som sista väg för de fall där kompet ska matcha något
 * yttre — en mässa, ett avtal.
 */
export const COMP_DURATIONS = [
  "1",
  "3",
  "6",
  "12",
  "tills-vidare",
  "eget-datum",
] as const;

export type CompDuration = (typeof COMP_DURATIONS)[number];

export const COMP_DURATION_LABELS: Record<CompDuration, string> = {
  "1": "1 månad",
  "3": "3 månader",
  "6": "6 månader",
  "12": "12 månader",
  "tills-vidare": "Tills vidare (inget slutdatum)",
  "eget-datum": "Eget slutdatum",
};

export function isCompDuration(value: unknown): value is CompDuration {
  return (
    typeof value === "string" &&
    (COMP_DURATIONS as readonly string[]).includes(value)
  );
}

/**
 * Slutdatumet ett val innebär. `null` betyder tills vidare — och skiljer sig
 * från `undefined`, som betyder att inmatningen inte gick att tolka.
 *
 * Månaderna räknas med `setMonth`, inte med 30 dygn: "tre månader" ska landa
 * på samma dag i månaden, annars glider datumen isär för den som förlänger
 * flera gånger. Den som ber om den 31:e i en månad utan 31 dagar får
 * månadsskiftet, vilket är JavaScripts eget beteende och rätt nog här.
 */
export function resolveCompUntil(
  duration: CompDuration,
  customDate: string | null | undefined,
  now: Date = new Date(),
): Date | null | undefined {
  if (duration === "tills-vidare") {
    return null;
  }

  if (duration === "eget-datum") {
    if (typeof customDate !== "string" || customDate.trim().length === 0) {
      return undefined;
    }

    const parsed = new Date(`${customDate.trim()}T23:59:59.999Z`);

    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now.getTime()) {
      return undefined;
    }

    return parsed;
  }

  const months = Number(duration);
  const until = new Date(now.getTime());
  until.setMonth(until.getMonth() + months);

  return until;
}

/** Vad som ska stå i loggen. En rad man förstår utan att slå upp fälten. */
export function describeComp(
  plan: PlanId,
  until: Date | null,
  note: string | null,
): string {
  const period =
    until == null
      ? "tills vidare"
      : `t.o.m. ${new Intl.DateTimeFormat("sv-SE", { dateStyle: "short" }).format(until)}`;

  return `${PLANS[plan].namn} ${period}${note ? ` — ${note}` : ""}`;
}
