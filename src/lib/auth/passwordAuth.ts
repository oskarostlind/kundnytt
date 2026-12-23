import { headers } from "next/headers";
import { normalizeEmail } from "@/lib/account/emailAddress";
import { resolveAppBaseUrlFromHost } from "@/lib/appUrl";
import {
  createAuthToken,
  consumeAuthToken,
  consumeVerificationCode,
  mostRecentAuthTokenAt,
  resendCooldownRemainingMs,
  EMAIL_VERIFICATION_TTL_MS,
  SHORT_TTL_MS,
  type AuthTokenFailure,
} from "@/lib/auth/authTokens";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/auth/authEmails";
import {
  checkPasswordStrength,
  hashPassword,
  needsRehash,
  verifyPassword,
  type PasswordProblem,
} from "@/lib/auth/password";
import {
  checkCodeRateLimit,
  checkLoginRateLimit,
  checkPasswordRateLimit,
  clearFailedCodeAttempts,
  clearFailedPasswords,
  pruneLoginAttempts,
  recordFailedCodeAttempt,
  recordFailedPassword,
  recordLoginAttempt,
} from "@/lib/auth/loginRateLimit";
import { isSignInAllowed, resolveSignupMode } from "@/lib/auth/signupPolicy";
import { trialEndsAtFrom } from "@/lib/billing/plans";
import {
  createUserSession,
  destroyAllUserSessions,
} from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

/**
 * Registrering, inloggning och lösenordsåterställning.
 *
 * Reglerna som är värda att syna står vid sin respektive funktion. Den
 * genomgående principen är att **svaret utåt inte ska avslöja om en adress har
 * ett konto**. Ett formulär som säger "adressen finns inte" är en tjänst som
 * berättar vilka av dina kollegor som är kunder hos oss, och för en tjänst vars
 * hela innehåll är vilka bolag en säljare bevakar är det inte en detalj.
 */

export type AuthFailure =
  | "format"
  | PasswordProblem
  | "olika"
  | "uppgifter"
  | "overifierad"
  | "belastning"
  | "for-manga-forsok"
  | "for-manga-kodforsok"
  | "nekad"
  | "utskick"
  | "adress"
  | AuthTokenFailure
  | "fel";

export type AuthResult =
  | { ok: true }
  | { ok: false; reason: AuthFailure };

async function resolveBaseUrl(): Promise<string | null> {
  const headerList = await headers();

  return resolveAppBaseUrlFromHost(
    headerList.get("x-forwarded-host") ?? headerList.get("host"),
    headerList.get("x-forwarded-proto"),
  );
}

/**
 * Utfärdar en ny verifieringskod och mejlar den. Länkhemligheten skapas också
 * (samma rad, se `createAuthToken`) och håller `/verifiera?t=` vid liv som
 * reserv, men mejlet bär bara koden — se `authEmails.ts` för varför.
 */
async function sendEmailVerificationCode(
  userId: string,
  email: string,
): Promise<AuthResult> {
  const { code } = await createAuthToken({
    userId,
    purpose: "EMAIL_VERIFICATION",
    ttlMs: EMAIL_VERIFICATION_TTL_MS,
  });

  if (!code) {
    // Kan inte hända i praktiken — `createAuthToken` genererar alltid en kod
    // för EMAIL_VERIFICATION — men typen är delad med de länk-bara ändamålen.
    console.error("createAuthToken gav ingen kod för EMAIL_VERIFICATION.");
    return { ok: false, reason: "fel" };
  }

  try {
    await sendVerificationEmail(email, code);
  } catch (error) {
    console.error("Kunde inte skicka verifieringskod:", error);
    return { ok: false, reason: "utskick" };
  }

  return { ok: true };
}

/** Utfärdar en ny återställningslänk och mejlar den. Oförändrat länk-flöde. */
async function sendPasswordResetLink(
  userId: string,
  email: string,
): Promise<AuthResult> {
  const baseUrl = await resolveBaseUrl();

  if (!baseUrl) {
    console.error("Kunde inte härleda tjänstens adress — ingen länk skickad.");
    return { ok: false, reason: "adress" };
  }

  const { secret } = await createAuthToken({
    userId,
    purpose: "PASSWORD_RESET",
    ttlMs: SHORT_TTL_MS,
  });

  const url = new URL("/nytt-losenord", baseUrl);
  url.searchParams.set("t", secret);

  try {
    await sendPasswordResetEmail(email, url.toString());
  } catch (error) {
    console.error("Kunde inte skicka PASSWORD_RESET-mejl:", error);
    return { ok: false, reason: "utskick" };
  }

  return { ok: true };
}

/**
 * Registrering med adress och lösenord.
 *
 * **En befintlig adress ger samma svar som en ny.** Annars blir formuläret ett
 * sätt att ta reda på om någon är kund här, och det räcker med att prova
 * adresser. Den som redan har ett konto får i stället ett mejl om att någon
 * försökt registrera adressen, vilket är den enda situation där beskedet
 * faktiskt hjälper — och det når bara den som äger adressen.
 *
 * Kontot skapas **overifierat**. Inloggning kräver bekräftelse, så ett konto
 * som ingen bekräftar är ett konto ingen kan använda.
 */
export async function registerWithPassword(
  rawEmail: unknown,
  rawPassword: unknown,
  rawRepeat: unknown,
): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);

  if (!email) {
    return { ok: false, reason: "format" };
  }

  const problem = checkPasswordStrength(rawPassword);

  if (problem) {
    return { ok: false, reason: problem };
  }

  if (rawPassword !== rawRepeat) {
    return { ok: false, reason: "olika" };
  }

  // Samma tak som magiska länken hade. Registrering är också ett sätt att få
  // tjänsten att skicka mejl till en adress som inte bett om något.
  const verdict = await checkLoginRateLimit(email);

  if (!verdict.allowed) {
    if (verdict.reason === "global") {
      console.error("Globalt tak nått vid registrering.");
      return { ok: false, reason: "belastning" };
    }

    // Tyst framgång, av samma skäl som i `requestMagicLinkAction`.
    console.warn("Tak per adress nått vid registrering.");
    return { ok: true };
  }

  await recordLoginAttempt(email);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, emailVerified: true },
  });

  if (existing) {
    // Kontot finns. Har det inget lösenord — alltså skapat med magisk länk —
    // är det rimligast att erbjuda en väg in i stället för att låtsas att
    // ingenting hände. Återställningsmejlet är den vägen.
    if (!existing.passwordHash) {
      await sendPasswordResetLink(existing.id, email);
    }

    return { ok: true };
  }

  if (resolveSignupMode() !== "open" && !isSignInAllowed(email, false)) {
    console.warn(`Registrering nekad för en adress (läge: ${resolveSignupMode()}).`);
    return { ok: false, reason: "nekad" };
  }

  let userId: string;

  try {
    // Provperioden startar i och med registreringen — inte vid ett senare
    // aktivt val. Kontot ska kunna lägga in bolag direkt och få sitt första
    // morgonmejl imorgon, utan kort och utan mellansteg.
    const created = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(rawPassword as string),
        trialEndsAt: trialEndsAtFrom(),
      },
      select: { id: true },
    });
    userId = created.id;
  } catch (error) {
    console.error("Kunde inte skapa konto:", error);
    return { ok: false, reason: "fel" };
  }

  const sent = await sendEmailVerificationCode(userId, email);
  await pruneLoginAttempts();

  return sent;
}

/**
 * Inloggning.
 *
 * **Fel adress och fel lösenord ger samma besked.** Skillnaden vore annars en
 * lista över vilka adresser som har konto.
 *
 * Lösenordet kontrolleras även när kontot saknar hash, mot en kasserad
 * jämförelse — utan det svarar servern märkbart snabbare på okända adresser,
 * och den skillnaden räcker för att kartlägga användare.
 */
export async function loginWithPassword(
  rawEmail: unknown,
  rawPassword: unknown,
): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);
  const password = typeof rawPassword === "string" ? rawPassword : "";

  if (!email || password.length === 0) {
    return { ok: false, reason: "uppgifter" };
  }

  const verdict = await checkPasswordRateLimit(email);

  if (!verdict.allowed) {
    // Här är beskedet ärligt, till skillnad från mejlvägen. Att säga "för
    // många försök" avslöjar ingenting: taket räknar försök mot adressen,
    // och den som slagit i det vet redan att hen provat.
    return { ok: false, reason: "for-manga-forsok" };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, emailVerified: true },
  });

  // En hash att jämföra mot även när kontot inte finns. Kostnaden är densamma,
  // vilket är hela poängen — se kommentaren ovan.
  const stored =
    user?.passwordHash ??
    "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

  const matches = await verifyPassword(password, stored);

  if (!user || !user.passwordHash || !matches) {
    // Räknas först här: bara det som faktiskt var ett felaktigt försök.
    await recordFailedPassword(email);
    return { ok: false, reason: "uppgifter" };
  }

  if (!user.emailVerified) {
    // Rätt lösenord, fel tillstånd. Det är inte en gissning och ska inte
    // räknas som en — annars låser vi ute den som väntar på sitt mejl.
    return { ok: false, reason: "overifierad" };
  }

  // Enda stunden vi har lösenordet i klartext, alltså enda tillfället att
  // uppgradera en hash gjord med svagare parametrar. Ett fel här får inte
  // hindra inloggningen.
  if (needsRehash(user.passwordHash)) {
    try {
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(password) },
      });
    } catch (error) {
      console.error("Kunde inte hasha om lösenordet:", error);
    }
  }

  await createUserSession(user.id);
  // Nollställningen är det som gör taket till ett tak och inte en fälla: den
  // som provade fel tre gånger och sedan rätt börjar om på noll.
  await clearFailedPasswords(email);
  await pruneLoginAttempts();

  return { ok: true };
}

/**
 * Skickar en ny verifieringskod. Används av "Skicka igen" — både på
 * `/verifiera` och som reserv på `/login`.
 *
 * **Cooldownen är tyst**, av samma skäl som resten av funktionen: att säga
 * "vänta 20 sekunder till" avslöjar att kontot finns och nyss bett om en kod.
 * Den som klickar under cooldownen får samma kvitto som vid en riktig
 * utskickning, bara utan att något nytt mejl går — vilket också är rätt sak
 * att göra rent praktiskt, eftersom den förra koden fortfarande är giltig.
 */
export async function resendVerification(rawEmail: unknown): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);

  if (!email) {
    return { ok: false, reason: "format" };
  }

  const verdict = await checkLoginRateLimit(email);

  if (!verdict.allowed) {
    return verdict.reason === "global"
      ? { ok: false, reason: "belastning" }
      : { ok: true };
  }

  await recordLoginAttempt(email);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, emailVerified: true },
  });

  // Tyst framgång även när kontot saknas eller redan är verifierat.
  if (!user || user.emailVerified) {
    return { ok: true };
  }

  const lastSentAt = await mostRecentAuthTokenAt(user.id, "EMAIL_VERIFICATION");

  if (lastSentAt && resendCooldownRemainingMs(lastSentAt, new Date()) > 0) {
    return { ok: true };
  }

  return sendEmailVerificationCode(user.id, email);
}

/**
 * Löser in verifieringslänken och loggar in användaren direkt.
 *
 * Att logga in på kuppen är inte en genväg: den som når länken har bevisat
 * kontroll över adressen, vilket är precis det inloggning ska visa. Alternativet
 * — verifiera och sedan be om lösenordet igen — är ett extra steg utan
 * säkerhetsvinst.
 */
export async function completeEmailVerification(
  secret: unknown,
): Promise<AuthResult> {
  const result = await consumeAuthToken(secret, "EMAIL_VERIFICATION");

  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }

  try {
    await prisma.user.update({
      where: { id: result.token.userId },
      data: { emailVerified: new Date() },
    });
  } catch (error) {
    console.error("Kunde inte markera adressen som verifierad:", error);
    return { ok: false, reason: "fel" };
  }

  await createUserSession(result.token.userId);

  return { ok: true };
}

export async function verifyEmailVerificationCode(
  rawEmail: unknown,
  rawCode: unknown,
): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);

  if (!email) {
    return { ok: false, reason: "format" };
  }

  const code = typeof rawCode === "string" ? rawCode.trim() : "";

  if (!code) {
    return { ok: false, reason: "saknas" };
  }

  const verdict = await checkCodeRateLimit(email);

  if (!verdict.allowed) {
    return { ok: false, reason: "for-manga-kodforsok" };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (!user) {
    // Samma besked som "fel kod" — en adress utan konto ska inte gå att
    // skilja från en adress med konto och fel kod.
    await recordFailedCodeAttempt(email);
    return { ok: false, reason: "ogiltig" };
  }

  const result = await consumeVerificationCode(user.id, "EMAIL_VERIFICATION", code);

  if (!result.ok) {
    await recordFailedCodeAttempt(email);
    return { ok: false, reason: result.reason };
  }

  try {
    await prisma.user.update({
      where: { id: result.token.userId },
      data: { emailVerified: new Date() },
    });
  } catch (error) {
    console.error("Kunde inte markera adressen som verifierad:", error);
    return { ok: false, reason: "fel" };
  }

  await createUserSession(result.token.userId);
  await clearFailedCodeAttempts(email);

  return { ok: true };
}

/**
 * Beskeden för kodformuläret på `/verifiera`. Samma orsakskoder som
 * `describeAuthFailure`, men ordvalet talar om en kod och inte en länk — se
 * den funktionen för formuleringarna som delas.
 */
export function describeVerificationCodeFailure(reason: AuthFailure): string {
  switch (reason) {
    case "format":
      return "Det där ser inte ut som en mejladress vi kan skicka till.";
    case "saknas":
      return "Fyll i koden vi mailade till dig.";
    case "ogiltig":
      return "Fel kod. Kontrollera att du skrivit av den rätt, eller be om en ny nedan.";
    case "utgangen":
      return "Koden har gått ut. Be om en ny nedan.";
    case "forbrukad":
      return "Koden är redan använd. Be om en ny om du behöver göra om det.";
    case "for-manga-kodforsok":
      return "För många felaktiga koder. Vänta en stund, eller be om en ny nedan.";
    default:
      return describeAuthFailure(reason);
  }
}

/**
 * Begär återställning. Svarar alltid som om mejlet skickats.
 */
export async function requestPasswordReset(rawEmail: unknown): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);

  if (!email) {
    return { ok: false, reason: "format" };
  }

  const verdict = await checkLoginRateLimit(email);

  if (!verdict.allowed) {
    return verdict.reason === "global"
      ? { ok: false, reason: "belastning" }
      : { ok: true };
  }

  await recordLoginAttempt(email);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (!user) {
    return { ok: true };
  }

  const sent = await sendPasswordResetLink(user.id, email);
  await pruneLoginAttempts();

  return sent;
}

/**
 * Sätter ett nytt lösenord och **loggar ut alla andra sessioner**.
 *
 * Det sista är hela skälet att ha sessionerna i databasen. Den som byter
 * lösenord för att någon annan kommit åt kontot ska kasta ut inkräktaren, inte
 * bara sig själv. Med en JWT-session hade inkräktarens kaka fortsatt gälla i
 * upp till trettio dagar.
 *
 * Adressen räknas samtidigt som verifierad: mejlet med länken nådde fram, vilket
 * är samma bevis som verifieringen bygger på. Det gör återställning till vägen
 * in för konton som skapades med magisk länk och aldrig verifierades.
 */
export async function completePasswordReset(
  secret: unknown,
  rawPassword: unknown,
  rawRepeat: unknown,
): Promise<AuthResult> {
  const problem = checkPasswordStrength(rawPassword);

  if (problem) {
    return { ok: false, reason: problem };
  }

  if (rawPassword !== rawRepeat) {
    return { ok: false, reason: "olika" };
  }

  const result = await consumeAuthToken(secret, "PASSWORD_RESET");

  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }

  try {
    await prisma.user.update({
      where: { id: result.token.userId },
      data: {
        passwordHash: await hashPassword(rawPassword as string),
        emailVerified: new Date(),
      },
    });
  } catch (error) {
    console.error("Kunde inte spara nytt lösenord:", error);
    return { ok: false, reason: "fel" };
  }

  await destroyAllUserSessions(result.token.userId);
  await createUserSession(result.token.userId);

  return { ok: true };
}

/**
 * Beskeden användaren möter. Samlade på ett ställe så att formuleringarna går
 * att granska tillsammans — det är där man ser om någon av dem råkar avslöja
 * mer än de andra.
 */
export function describeAuthFailure(reason: AuthFailure): string {
  switch (reason) {
    case "format":
      return "Det där ser inte ut som en mejladress vi kan skicka till.";
    case "tomt":
      return "Fyll i ett lösenord.";
    case "kort":
      return "Lösenordet måste vara minst 8 tecken.";
    case "langt":
      return "Lösenordet får vara högst 200 tecken.";
    case "olika":
      return "Lösenorden stämmer inte överens.";
    case "uppgifter":
      return "Fel adress eller lösenord.";
    case "overifierad":
      return "Adressen är inte bekräftad än. Kolla mejlet vi skickade — eller begär ett nytt nedan.";
    case "belastning":
      return "Tjänsten tar emot ovanligt många förfrågningar just nu. Försök igen om en stund.";
    case "for-manga-forsok":
      return "För många misslyckade inloggningsförsök. Vänta en stund, eller återställ lösenordet nedan så kommer du in direkt.";
    case "for-manga-kodforsok":
      return "För många felaktiga koder. Vänta en stund, eller be om en ny kod.";
    case "nekad":
      return "Tjänsten tar just nu inte emot nya konton.";
    case "utskick":
      return "Mejlet kunde inte skickas. Kontrollera adressen och försök igen.";
    case "adress":
      return "Tjänsten kunde inte bygga länken. Hör av dig så rättar vi det.";
    case "utgangen":
      return "Länken har gått ut. Begär en ny så skickar vi ett nytt mejl.";
    case "forbrukad":
      return "Länken är redan använd. Begär en ny om du behöver göra om det.";
    case "saknas":
      return "Länken är ofullständig. Prova att kopiera hela adressen från mejlet.";
    case "ogiltig":
      return "Länken gäller inte. Den kan ha brutits i mejlprogrammet, eller ersatts av en nyare.";
    case "fel":
      return "Något gick fel. Försök igen.";
  }
}
