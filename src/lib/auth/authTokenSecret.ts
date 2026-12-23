import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Hemligheten i en engångslänk, skild från databasfrågorna som använder den.
 *
 * Uppdelningen är gjord av samma skäl som `portfolioCapacity.ts` är skild från
 * `portfolioLimit.ts`: en modul som importerar Prisma-klienten går inte att
 * ladda i en testkörning utan databas. Låg det här i `authTokens.ts` gick den
 * mest säkerhetskänsliga koden i tjänsten inte att testa alls.
 *
 * **Varför länken bara bär en slumpsträng.** Tjänsten använde först signerade
 * tokens som bar användar-id, måladress och utgångstid direkt i URL:en:
 *
 *   /byt-mejl?u=c615a1&e=ny@adress.se&x=1786190000000&t=9fad9685...
 *
 * Länken är nu `/verifiera?t=3aF9_kQ2LmZpXq7BvN1sYw` och avslöjar varken vem
 * den gäller eller vad den gör.
 */

/**
 * 24 slumpade byte blir 32 tecken i base64url. Gott om entropi mot gissning,
 * och kort nog att inte radbrytas i en mejlklient — en bruten URL är en URL
 * som inte går att klicka på.
 */
const SECRET_BYTES = 24;

export function generateTokenSecret(): string {
  return randomBytes(SECRET_BYTES).toString("base64url");
}

/**
 * Ingen salt och ingen kostnadsparameter, till skillnad från lösenord. Det är
 * med flit: hemligheten är redan 192 slumpade bitar, så det finns ingen
 * ordlista att pröva mot. En långsam hash hade bara gjort varje klick
 * långsammare utan att göra något svårare.
 *
 * Deterministisk måste den vara, eftersom uppslagningen slår på hashen.
 */
export function hashTokenSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("base64url");
}

export type AuthTokenFailure = "saknas" | "ogiltig" | "utgangen" | "forbrukad";

/**
 * Ett besked användaren kan agera på. Formuleringarna skiljer på "länken är
 * slut" och "länken var aldrig giltig", eftersom råden är olika: det första
 * betyder begär en ny, det andra att länken sannolikt brutits i mejlprogrammet.
 */
export function describeAuthTokenFailure(reason: AuthTokenFailure): string {
  switch (reason) {
    case "utgangen":
      return "Länken har gått ut. Begär en ny så skickar vi ett nytt mejl.";
    case "forbrukad":
      return "Länken är redan använd. Begär en ny om du behöver göra om det.";
    case "saknas":
      return "Länken är ofullständig. Prova att kopiera hela adressen från mejlet.";
    case "ogiltig":
      return "Länken gäller inte. Den kan ha brutits i mejlprogrammet, eller ersatts av en nyare.";
  }
}

/**
 * **Sex siffror, inte fler.** Källan till risken är gissning, och den är
 * begränsad av `checkCodeRateLimit` (åtta försök per adress och timme) och en
 * TTL på 15 minuter — inte av kodens längd. En längre kod hade bara gjort
 * avskrivningen från mejlet till formuläret mer felbenägen.
 */
const CODE_LENGTH = 6;
const CODE_EXCLUSIVE_MAX = 10 ** CODE_LENGTH;

/**
 * `randomInt` och inte `Math.random()`: koden är en hemlighet, om än en kort
 * en, och ska dras från samma slumpkälla som länkhemligheten.
 */
export function generateVerificationCode(): string {
  return randomInt(0, CODE_EXCLUSIVE_MAX).toString().padStart(CODE_LENGTH, "0");
}

/**
 * Samma resonemang som `hashTokenSecret`: ingen salt, deterministisk så att
 * uppslagningen kan slå på hashen. Skillnaden mot länken är att en kod på sex
 * siffror *går* att pröva sig igenom offline om hashen läcker — men det skydd
 * en salt hade gett stannar vid databasläckan, medan det som faktiskt stoppar
 * gissning är att koden bara går att pröva den vägen tjänsten själv styr:
 * rate limit och TTL, se ovan.
 */
export function hashVerificationCode(code: string): string {
  return createHash("sha256").update(code).digest("base64url");
}

/**
 * Spärren mot att klicka "skicka igen" i klump. Den riktiga spärren mot att
 * bränna mejlkvoten eller spamma en adress är `MEJL_POLICY` (fem per timme) i
 * `loginRateLimitPolicy.ts` — den här är kortare och finare: ett par klick i
 * följd, av misstag eller otålighet, ska inte skapa flera mejl bara för att
 * det första inte hunnit landa än.
 */
export const RESEND_COOLDOWN_MS = 30 * 1000;

/** Millisekunder kvar av cooldownen. Noll eller mindre betyder att den gått ut. */
export function resendCooldownRemainingMs(lastSentAt: Date, now: Date): number {
  return Math.max(0, RESEND_COOLDOWN_MS - (now.getTime() - lastSentAt.getTime()));
}
