/**
 * Avsändaradressen, på ett ställe.
 *
 * Låg tidigare hårdkodad på två — `auth.ts` för inloggningsmejlet och
 * `EmailService.ts` för morgonmejl och larm. Två ställen betyder att bytet till
 * en egen domän kan göras halvt, och ett inloggningsmejl som fortfarande kommer
 * från sandlådedomänen är precis det mejl som inte får hamna i skräpposten.
 *
 * Styrs med `EMAIL_FROM` så att domänbytet inte kräver en deploy. Det spelar
 * roll här mer än vanligt: DNS-poster slår igenom när de slår igenom, och man
 * vill kunna byta avsändare i samma stund som Resend säger verified.
 */

const SANDBOX_FROM = "Kundnytt <onboarding@resend.dev>";

const DISPLAY_NAME = "Kundnytt";

export interface SenderStatus {
  /** Adressen som faktiskt används, färdig för `from`. */
  from: string;
  /** Falskt när vi fortfarande sitter på sandlådedomänen. */
  isVerifiedDomain: boolean;
}

export function resolveSender(
  raw: string | undefined = process.env.EMAIL_FROM,
): SenderStatus {
  const configured = raw?.trim();

  if (!configured) {
    return { from: SANDBOX_FROM, isVerifiedDomain: false };
  }

  // Tillåter både "namn <adress>" och en naken adress. Den nakna formen är
  // lätt att råka skriva in i Vercels gränssnitt, och att tyst tappa
  // avsändarnamnet vore att återinföra felet variabeln finns för att lösa.
  const from = configured.includes("<")
    ? configured
    : `${DISPLAY_NAME} <${configured}>`;

  return {
    from,
    isVerifiedDomain: !configured.includes("resend.dev"),
  };
}

export function resolveFromAddress(
  raw: string | undefined = process.env.EMAIL_FROM,
): string {
  return resolveSender(raw).from;
}

/**
 * Avsändaren för kontomejl (verifieringskod, lösenordsåterställning).
 *
 * Ordningen är medveten: `AUTH_EMAIL_FROM` om satt, annars den hårdkodade
 * subdomänadressen, och sist `EMAIL_FROM`-vägen som rollback — sätt
 * `AUTH_EMAIL_FROM` till samma värde som `EMAIL_FROM` i Vercel så är
 * uppdelningen borta utan deploy.
 */
const AUTH_FROM_DEFAULT = "Kundnytt <no-reply@auth.kundnytt.se>";

export function resolveAuthFromAddress(
  raw: string | undefined = process.env.AUTH_EMAIL_FROM,
): string {
  const configured = raw?.trim();
  if (configured) {
    return resolveSender(configured).from;
  }
  // Sandlådeläge (ingen EMAIL_FROM alls) ska förbli sandlåda även här —
  // auth-subdomänen finns bara i produktion.
  if (!process.env.EMAIL_FROM?.trim()) {
    return resolveSender(undefined).from;
  }
  return AUTH_FROM_DEFAULT;
}
