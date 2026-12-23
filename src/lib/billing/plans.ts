/**
 * Planerna och vad de innebär — enda stället där tal om pris och tak bor.
 *
 * Medvetet fri från både Prisma och Stripe, så att reglerna går att testa utan
 * databas och utan nätverksanrop. Stripe är sanningskällan för *betalningen*;
 * den här modulen är sanningskällan för vad en plan *betyder* i tjänsten.
 */

export type PlanId = "START" | "PROFFS";

export interface PlanDefinition {
  id: PlanId;
  namn: string;
  /** Hur många bolag planen får bevaka. */
  bolag: number;
  /** Ordinarie månadspris i kronor. Det kunden ser och betalar. */
  prisSek: number;
  /** Kampanjpris i kronor för de första kunderna. */
  kampanjPrisSek: number;
  /**
   * Prisets lookup key i Stripe. Koden slår upp priset på nyckeln i stället
   * för att bära ett price-id i miljövariabler — samma kod fungerar då mot
   * test- och liveläget, bara nyckeln i Stripe behöver finnas.
   */
  lookupKey: string;
  /** Kupongens id i Stripe. Deterministiskt, så att setup-scriptet är idempotent. */
  kampanjCouponId: string;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  START: {
    id: "START",
    namn: "Start",
    bolag: 50,
    prisSek: 119,
    kampanjPrisSek: 19,
    lookupKey: "kundnytt_start_monthly",
    kampanjCouponId: "kundnytt-forst50-start",
  },
  PROFFS: {
    id: "PROFFS",
    namn: "Proffs",
    bolag: 200,
    prisSek: 249,
    kampanjPrisSek: 49,
    lookupKey: "kundnytt_proffs_monthly",
    kampanjCouponId: "kundnytt-forst50-proffs",
  },
};

/**
 * Kampanjen "de 50 första": kampanjpris i tolv månader, därefter ordinarie.
 *
 * Taket räknas i vår databas (`User.campaign`), inte i Stripes
 * `max_redemptions` — vi har en kupong per plan men taket gäller *summan*.
 * Stripes tak finns ändå, satt till samma tal, som bakstopp om räkningen här
 * skulle hinna fel i en kapplöpning.
 */
export const KAMPANJKOD = "FORST50";
export const KAMPANJ_MAX_TOTALT = 50;
export const KAMPANJ_MANADER = 12;

/**
 * Team: en faktura, en ägare, platser att fördela. Priset är per plats och
 * månad; platserna delar på en bolagspott om `seats × TEAM_BOLAG_PER_PLATS`,
 * först till kvarn. Minst tre platser — det minsta tal där ordet "team"
 * betyder något, och lågt nog att ett litet AM-team kan säga ja utan att
 * förhandla. Under tre kannibaliserar priset (199 < Proffs 249) de enskilda
 * planerna.
 *
 * Ingen egen PlanId: Team bor på `Team`-tabellen, inte på `User.plan`, och
 * rättigheterna löses via `resolveTeamAccess` före den personliga vägen.
 */
export const TEAM_PLATS_PRIS_SEK = 199;
export const TEAM_MIN_PLATSER = 3;
export const TEAM_MAX_PLATSER = 50;
export const TEAM_BOLAG_PER_PLATS = 200;
export const TEAM_LOOKUP_KEY = "kundnytt_team_monthly_seat";
/** Betalningsvillkor för fakturavägen, i dagar. */
export const TEAM_FAKTURA_DAGAR = 14;

export function teamCompanyLimit(seats: number): number {
  return Math.max(seats, 0) * TEAM_BOLAG_PER_PLATS;
}

/**
 * Validerar ett platsantal från ett formulär. Null när det inte är ett tal
 * i det tillåtna spannet — anroparen avgör om det är ett fel eller ett förval.
 */
export function parseSeats(value: unknown): number | null {
  const parsed = Number(value);

  if (!Number.isInteger(parsed)) {
    return null;
  }

  return parsed >= TEAM_MIN_PLATSER && parsed <= TEAM_MAX_PLATSER
    ? parsed
    : null;
}

/**
 * Den kortfria provperioden: 14 dagar från att kontot skapas, upp till lika
 * många bolag som Start-planen.
 */
export const TRIAL_DAGAR = 14;
export const TRIAL_BOLAG = PLANS.PROFFS.bolag;

/** Slutdatum för en trial som börjar nu. Används vid registreringen. */
export function trialEndsAtFrom(now: Date = new Date()): Date {
  return new Date(now.getTime() + TRIAL_DAGAR * 24 * 60 * 60 * 1000);
}

export function isTrialActive(
  trialEndsAt: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  return trialEndsAt != null && trialEndsAt.getTime() > now.getTime();
}

/**
 * Stripestatusar som ger tillgång till tjänsten.
 *
 * `past_due` är med: ett kort som gick ut ska ge en påminnelse från Stripe,
 * inte en bevakning som tyst slutar samma morgon. Stripe flyttar själv till
 * `canceled`/`unpaid` när indrivningen ger upp, och då stängs tillgången.
 *
 * Exporterad som lista också, för Prisma-frågor som ska filtrera på samma
 * regel — morgonkörningen får inte ha en egen uppfattning om vad "aktiv"
 * betyder.
 */
export const ACTIVE_SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
] as const;

const ACTIVE_STATUSES = new Set<string>(ACTIVE_SUBSCRIPTION_STATUSES);

export function isActiveSubscription(
  status: string | null | undefined,
): boolean {
  return status != null && ACTIVE_STATUSES.has(status);
}

/**
 * Hur många bolag ett konto får bevaka utifrån sin prenumeration.
 *
 * Utan aktiv prenumeration är svaret 0 — tjänsten har ingen permanent
 * gratisnivå, eftersom varje bevakat bolag kostar källanrop varje morgon för
 * alltid. Konton som fanns före betalväggen behåller sina befintliga
 * bevakningar (ingenting raderas), men kan inte lägga till fler utan plan.
 */
export function planCompanyLimit(
  plan: PlanId | null | undefined,
  status: string | null | undefined,
): number {
  if (!plan || !isActiveSubscription(status)) {
    return 0;
  }

  return PLANS[plan].bolag;
}

/**
 * Det faktiska bolagstaket för ett konto: planens tak vid aktiv
 * prenumeration, annars provperiodens tak om trialen fortfarande löper,
 * annars 0. Det här är regeln resten av appen ska fråga — inte
 * `planCompanyLimit` direkt, som inte känner till provperioden.
 */
export function effectiveCompanyLimit(
  plan: PlanId | null | undefined,
  status: string | null | undefined,
  trialEndsAt: Date | null | undefined,
  now: Date = new Date(),
): number {
  const planLimit = planCompanyLimit(plan, status);

  if (planLimit > 0) {
    return planLimit;
  }

  return isTrialActive(trialEndsAt, now) ? TRIAL_BOLAG : 0;
}

export function isPlanId(value: unknown): value is PlanId {
  return value === "START" || value === "PROFFS";
}

/**
 * Normaliserar en inmatad kampanjkod: skiftläge och omgivande blanksteg ska
 * inte avgöra om koden gäller. Returnerar koden i kanonisk form, eller null om
 * den inte är kampanjens kod.
 */
export function normalizeKampanjkod(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toUpperCase();

  return normalized === KAMPANJKOD ? KAMPANJKOD : null;
}
