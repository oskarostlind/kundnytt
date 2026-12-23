import { prisma } from "@/lib/prisma";
import {
  evaluateRateLimit,
  kodNyckel,
  losenordsNyckel,
  KOD_POLICY,
  LOSENORD_POLICY,
  MEJL_POLICY,
  type RateLimitVerdict,
  WINDOW_MS,
} from "@/lib/auth/loginRateLimitPolicy";

export {
  kodNyckel,
  losenordsNyckel,
  normalizeIdentifier,
  type RateLimitVerdict,
} from "@/lib/auth/loginRateLimitPolicy";

/**
 * Databaskopplingen till policyn i `loginRateLimitPolicy.ts`. Här finns inga
 * regler, bara räkningarna som reglerna behöver.
 *
 * Mejlutskick, lösenordsförsök och kodförsök delar tabell men aldrig räkning:
 * de två senare lagras under `pw:`- respektive `code:`-prefixet. Se
 * policymodulen för varför de har skilda tak.
 */

/** Prefixen som inte är ett mejlutskick, och därför inte får räknas som ett. */
const ICKE_MEJL_PREFIX = ["pw:", "code:"];

export async function recordLoginAttempt(identifier: string): Promise<void> {
  try {
    await prisma.loginAttempt.create({ data: { identifier } });
  } catch (error) {
    // Ett misslyckat skrivförsök får inte hindra inloggningen. Konsekvensen
    // är ett oräknat försök, vilket är mindre illa än en låst dörr.
    console.error("Kunde inte registrera inloggningsförsök:", error);
  }
}

/**
 * Rader äldre än fönstret fyller ingen funktion. Städas opportunistiskt i
 * stället för med ett eget schemalagt jobb: tabellen växer långsamt, och ett
 * cron-jobb till är en sak till som kan gå sönder tyst.
 */
export async function pruneLoginAttempts(now: Date = new Date()): Promise<void> {
  try {
    await prisma.loginAttempt.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - WINDOW_MS) } },
    });
  } catch (error) {
    console.error("Kunde inte städa inloggningsförsök:", error);
  }
}

function deps() {
  return {
    countForIdentifier: (id: string, since: Date) =>
      prisma.loginAttempt.count({
        where: { identifier: id, createdAt: { gte: since } },
      }),
    countGlobal: (since: Date) =>
      prisma.loginAttempt.count({
        where: {
          createdAt: { gte: since },
          // Mejltaket ska inte räkna lösenords- eller kodförsök. Utan filtret
          // hade en enda kund som gissar fel kunnat bränna hela mejlkvoten.
          NOT: { OR: ICKE_MEJL_PREFIX.map((prefix) => ({ identifier: { startsWith: prefix } })) },
        },
      }),
  };
}

/** Taket för utskick: verifiering, återställning, registrering. */
export async function checkLoginRateLimit(
  identifier: string,
  now: Date = new Date(),
): Promise<RateLimitVerdict> {
  return evaluateRateLimit(identifier, now, deps(), MEJL_POLICY);
}

/**
 * Taket för lösenordsgissning. Räknar bara misslyckade försök — se
 * `recordFailedPassword` och `clearFailedPasswords`.
 */
export async function checkPasswordRateLimit(
  email: string,
  now: Date = new Date(),
): Promise<RateLimitVerdict> {
  const key = losenordsNyckel(email);

  return evaluateRateLimit(
    key,
    now,
    {
      countForIdentifier: (id, since) =>
        prisma.loginAttempt.count({
          where: { identifier: id, createdAt: { gte: since } },
        }),
      countGlobal: (since) =>
        prisma.loginAttempt.count({
          where: {
            createdAt: { gte: since },
            identifier: { startsWith: "pw:" },
          },
        }),
    },
    LOSENORD_POLICY,
  );
}

/** Skrivs efter ett felaktigt lösenord, aldrig efter ett riktigt. */
export async function recordFailedPassword(email: string): Promise<void> {
  await recordLoginAttempt(losenordsNyckel(email));
}

/**
 * Taket för kodgissning. Räknar bara misslyckade försök — samma mönster som
 * lösenordstaket, av samma skäl: den som till slut skriver rätt ska inte
 * mötas av en låst dörr för att hen provade fel två gånger på vägen dit.
 */
export async function checkCodeRateLimit(
  email: string,
  now: Date = new Date(),
): Promise<RateLimitVerdict> {
  const key = kodNyckel(email);

  return evaluateRateLimit(
    key,
    now,
    {
      countForIdentifier: (id, since) =>
        prisma.loginAttempt.count({
          where: { identifier: id, createdAt: { gte: since } },
        }),
      countGlobal: (since) =>
        prisma.loginAttempt.count({
          where: {
            createdAt: { gte: since },
            identifier: { startsWith: "code:" },
          },
        }),
    },
    KOD_POLICY,
  );
}

/** Skrivs efter en felaktig eller utgången kod, aldrig efter en godkänd. */
export async function recordFailedCodeAttempt(email: string): Promise<void> {
  await recordLoginAttempt(kodNyckel(email));
}

/** Nollställer räkningen efter en godkänd kod, av samma skäl som lösenordet. */
export async function clearFailedCodeAttempts(email: string): Promise<void> {
  try {
    await prisma.loginAttempt.deleteMany({
      where: { identifier: kodNyckel(email) },
    });
  } catch (error) {
    console.error("Kunde inte nollställa kodförsök:", error);
  }
}

/**
 * Nollställer räkningen efter en lyckad inloggning.
 *
 * Det är den här raden som gör skillnaden mellan ett tak och en utelåsning:
 * den som provar fel tre gånger och sedan rätt ska stå på noll igen, inte
 * bära med sig tre försök in i nästa timme.
 */
export async function clearFailedPasswords(email: string): Promise<void> {
  try {
    await prisma.loginAttempt.deleteMany({
      where: { identifier: losenordsNyckel(email) },
    });
  } catch (error) {
    console.error("Kunde inte nollställa lösenordsförsök:", error);
  }
}
