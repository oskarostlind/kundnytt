import type { AuthTokenPurpose } from "@/generated/prisma/enums";
import {
  describeAuthTokenFailure,
  generateTokenSecret,
  generateVerificationCode,
  hashTokenSecret,
  hashVerificationCode,
  RESEND_COOLDOWN_MS,
  resendCooldownRemainingMs,
  type AuthTokenFailure,
} from "@/lib/auth/authTokenSecret";
import { prisma } from "@/lib/prisma";

/**
 * Databasdelen av engångslänkarna och verifieringskoden. Själva hemligheten,
 * koden och beskeden ligger i `authTokenSecret.ts`, som går att testa utan
 * databas — se den modulen för varför de ser ut som de gör.
 */

export {
  describeAuthTokenFailure,
  generateTokenSecret,
  generateVerificationCode,
  hashTokenSecret,
  hashVerificationCode,
  RESEND_COOLDOWN_MS,
  resendCooldownRemainingMs,
};
export type { AuthTokenFailure };

/**
 * Verifieringen får leva 15 minuter — kort med flit sedan koden blev primär
 * väg. Länken bar 24 timmar innan dess, men bär nu samma
 * rad och samma `expiresAt` som koden: de är samma bekräftelse, och en kod
 * som ska gissas ska inte hänga kvar giltig i ett dygn.
 */
export const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000;

/**
 * Återställning och adressbyte lever en timme. Kortare än verifieringen med
 * flit: båda flyttar kontrollen över ett konto, och en sådan länk ska inte
 * ligga och vänta i en inkorg.
 */
export const SHORT_TTL_MS = 60 * 60 * 1000;

export interface ConsumedAuthToken {
  userId: string;
  newEmail: string | null;
}

export type ConsumeResult =
  | { ok: true; token: ConsumedAuthToken }
  | { ok: false; reason: AuthTokenFailure };

export interface CreateAuthTokenOptions {
  userId: string;
  purpose: AuthTokenPurpose;
  /** Måladressen vid adressbyte. Utelämnas för övriga ändamål. */
  newEmail?: string;
  ttlMs?: number;
}

export interface CreatedAuthToken {
  /** Länkhemligheten. Fungerar fortfarande, se `/verifiera?t=`. */
  secret: string;
  /** Sexsiffrig kod. Bara satt för EMAIL_VERIFICATION, annars null. */
  code: string | null;
}

/**
 * Skapar en länkhemlighet — och för EMAIL_VERIFICATION även en kod — och
 * returnerar dem. Värdet finns bara i det här returvärdet — efter det är det
 * bara hasharna kvar, och en tappad kod eller länk går inte att få tillbaka
 * utan att begära en ny.
 *
 * Tidigare obrukade tokens för samma ändamål ogiltigförklaras. Skälet är
 * konkret: begär någon tre koder ska bara den sista fungera, annars räcker
 * det att komma över den äldsta — och "skicka igen" ska faktiskt göra den
 * förra koden oduglig, inte bara lägga till en till som också funkar.
 */
export async function createAuthToken(
  options: CreateAuthTokenOptions,
): Promise<CreatedAuthToken> {
  const secret = generateTokenSecret();
  const code =
    options.purpose === "EMAIL_VERIFICATION" ? generateVerificationCode() : null;
  const ttl = options.ttlMs ?? SHORT_TTL_MS;

  await prisma.authToken.updateMany({
    where: {
      userId: options.userId,
      purpose: options.purpose,
      consumedAt: null,
    },
    data: { consumedAt: new Date() },
  });

  await prisma.authToken.create({
    data: {
      tokenHash: hashTokenSecret(secret),
      codeHash: code ? hashVerificationCode(code) : null,
      userId: options.userId,
      purpose: options.purpose,
      newEmail: options.newEmail ?? null,
      expiresAt: new Date(Date.now() + ttl),
    },
  });

  return { secret, code };
}

/**
 * Löser in en länk och markerar den som förbrukad i samma andetag.
 *
 * **Förbrukningen sker med ett villkorat `updateMany` och inte med en läsning
 * följd av en skrivning.** Två klick som kommer samtidigt — vilket händer på
 * riktigt när en mejlklient förhämtar länken och användaren klickar — skulle
 * annars båda hitta en obrukad token och båda lyckas. Här vinner exakt en,
 * eftersom databasen räknar hur många rader villkoret träffade.
 *
 * Ändamålet ingår i villkoret. En återställningslänk får inte gå att lösa in på
 * verifieringssidan, ens om någon byter ut sökvägen.
 */
export async function consumeAuthToken(
  secret: unknown,
  purpose: AuthTokenPurpose,
): Promise<ConsumeResult> {
  if (typeof secret !== "string" || secret.length === 0) {
    return { ok: false, reason: "saknas" };
  }

  const tokenHash = hashTokenSecret(secret);

  const existing = await prisma.authToken.findUnique({
    where: { tokenHash },
    select: {
      userId: true,
      newEmail: true,
      purpose: true,
      expiresAt: true,
      consumedAt: true,
    },
  });

  if (!existing || existing.purpose !== purpose) {
    return { ok: false, reason: "ogiltig" };
  }

  if (existing.consumedAt) {
    return { ok: false, reason: "forbrukad" };
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: "utgangen" };
  }

  const claimed = await prisma.authToken.updateMany({
    where: { tokenHash, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  // Noll rader betyder att någon annan hann först mellan läsningen och
  // skrivningen ovan. Det är kapplöpningen kommentaren beskriver, och den
  // förloraren ska få samma besked som vid en redan använd länk.
  if (claimed.count === 0) {
    return { ok: false, reason: "forbrukad" };
  }

  return {
    ok: true,
    token: { userId: existing.userId, newEmail: existing.newEmail },
  };
}

/**
 * Löser in en verifieringskod. Motsvarar `consumeAuthToken`, men slår upp på
 * användare och ändamål i stället för på hashen — den som skriver in en kod
 * har inte visat vilken rad den hör till på det sätt en klickad länk gör.
 *
 * Läser alltid den **senaste** token med kod för paret, oavsett förbrukning.
 * Det är vad som gör en gammal, ogiltigförklarad kod till "fel kod" och inte
 * något som avslöjar att den blivit ersatt — samma princip som
 * `createAuthToken`s ogiltigförklaring bygger på.
 */
export async function consumeVerificationCode(
  userId: string,
  purpose: AuthTokenPurpose,
  code: string,
): Promise<ConsumeResult> {
  const existing = await prisma.authToken.findFirst({
    where: { userId, purpose, codeHash: { not: null } },
    orderBy: { createdAt: "desc" },
    select: {
      tokenHash: true,
      codeHash: true,
      newEmail: true,
      expiresAt: true,
      consumedAt: true,
    },
  });

  if (!existing || existing.codeHash !== hashVerificationCode(code)) {
    return { ok: false, reason: "ogiltig" };
  }

  if (existing.consumedAt) {
    return { ok: false, reason: "forbrukad" };
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: "utgangen" };
  }

  // Samma villkorade `updateMany` som länkinlösen, av samma skäl: två
  // samtidiga försök med rätt kod ska bara ge en session, inte två.
  const claimed = await prisma.authToken.updateMany({
    where: { tokenHash: existing.tokenHash, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  if (claimed.count === 0) {
    return { ok: false, reason: "forbrukad" };
  }

  return {
    ok: true,
    token: { userId, newEmail: existing.newEmail },
  };
}

/**
 * När senaste token för paret skapades, oavsett om den är förbrukad.
 * `resendVerification` använder den för att räkna cooldownen mot när ett
 * mejl senast faktiskt gick ut — inte mot när det senast lästes in.
 */
export async function mostRecentAuthTokenAt(
  userId: string,
  purpose: AuthTokenPurpose,
): Promise<Date | null> {
  const latest = await prisma.authToken.findFirst({
    where: { userId, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  return latest?.createdAt ?? null;
}

