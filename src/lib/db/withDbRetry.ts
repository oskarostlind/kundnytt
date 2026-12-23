/**
 * Omförsök för transienta databasfel.
 *
 * Det är precis den formen ett omförsök är till för: ett nätverkshack som är
 * över innan man hunnit läsa larmet. Ett fel i frågan eller i schemat blir inte
 * bättre av att ställas igen, så de kastas vidare direkt — annars byter vi ut
 * ett tydligt fel mot tre likadana och en fördröjning.
 *
 * OBS: det här skyddar bara operationer som tål att köras om. Varje anropsplats
 * måste vara idempotent eller ha ett tillstånd som ordnar upp efter sig; se
 * kommentarerna i `runIngestWave`.
 */

import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * Prismas felkoder för "servern gick inte att nå eller svarade inte i tid".
 * Ingen av dem säger något om frågan i sig — de handlar alla om vägen dit.
 */
const TRANSIENTA_PRISMA_KODER = new Set([
  "P1001", // Kan inte nå databasservern
  "P1002", // Servern nåddes men timeoutade
  "P1008", // Operationen timeoutade
  "P1017", // Servern stängde anslutningen
  "P2024", // Fick ingen anslutning ur poolen i tid
]);

/**
 * Socketnivån. `ETIMEDOUT` är den vi faktiskt såg; resten är samma familj och
 * uppträder när en pgbouncer startar om eller en NAT glömmer bort oss.
 */
const TRANSIENTA_SOCKET_KODER = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "EAI_AGAIN",
  "ENETUNREACH",
  "ENETDOWN",
  "EHOSTUNREACH",
]);

/**
 * node-postgres (som PrismaPg använder) kastar anslutningsfelen som vanliga
 * `Error` *utan* kod, och PrismaPg skickar dem vidare oförändrade eftersom de
 * varken är socket- eller Postgres-fel. Därför känns de igen på meddelandet,
 * och bara på exakt de meddelanden pg och pg-pool själva skriver.
 *
 * `Query read timeout` står medvetet inte här: då har frågan nått servern och
 * kan ha körts, och det felet ska inte göras om i blindo.
 */
const TRANSIENTA_PG_MEDDELANDEN = new Set([
  "Connection terminated due to connection timeout", // pg-pool, connectionTimeoutMillis
  "Connection terminated unexpectedly", // pg, socketen stängdes
  "Connection terminated", // pg, klienten stängdes under anslutningen
  "timeout exceeded when trying to connect", // pg-pool, ingen ledig anslutning
]);

/** Djupaste `cause`-kedjan först — drivrutinen lindar ofta in originalet. */
function* felkedja(error: unknown): Generator<unknown> {
  let current = error;
  // Taket finns för cykliska `cause`-kedjor. Fem nivåer är fler än någon
  // drivrutin lindar i praktiken.
  for (let steg = 0; steg < 5 && current != null; steg += 1) {
    yield current;

    if (typeof current !== "object" || !("cause" in current)) {
      return;
    }

    current = (current as { cause?: unknown }).cause;
  }
}

function kodFor(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null;
  }

  const { code } = error as { code?: unknown };

  return typeof code === "string" ? code : null;
}

/**
 * Sant för fel som är värda att ställa om. Faller åt "nej" vid tvekan: ett
 * permanent fel som görs om är en fördröjd krasch, medan ett transient fel som
 * inte görs om är exakt det vi redan har.
 */
export function isTransientDbError(error: unknown): boolean {
  for (const led of felkedja(error)) {
    const kod = kodFor(led);

    if (kod && (TRANSIENTA_PRISMA_KODER.has(kod) || TRANSIENTA_SOCKET_KODER.has(kod))) {
      return true;
    }

    if (led instanceof Error && TRANSIENTA_PG_MEDDELANDEN.has(led.message)) {
      return true;
    }

    // Prismas initieringsfel bär inte alltid en kod, men namnet räcker: den
    // klassen kastas bara när klienten inte fick kontakt.
    if (led instanceof Error && led.name === "PrismaClientInitializationError") {
      return true;
    }
  }

  return false;
}

export interface DbRetryOptions {
  /** Totalt antal försök, inklusive det första. */
  attempts?: number;
  /** Väntan före andra försöket; fördubblas sedan. */
  baseDelayMs?: number;
  /** Namn i loggen, så att en rad går att härleda till en anropsplats. */
  label?: string;
  /** Injicerbar för test — annars riktig `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Tre försök och inte fler. Vågen har `maxDuration = 120` och en mjuk budget på
 * 100 sekunder; 0,25 + 0,5 sekunders väntan är osynligt i den ramen, medan ett
 * generöst antal omförsök hade ätit av tiden som skulle gått till bolagen.
 */
const DEFAULT_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 250;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Kör `operation` och gör om den vid transienta fel.
 *
 * Kastar alltid vidare till slut — det här är en dämpare, inte en tystare. Ger
 * sista försöket också upp ska larmet gå precis som förut.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options: DbRetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? DEFAULT_ATTEMPTS);
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const label = options.label ?? "databasanrop";
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      const sistaForsoket = attempt >= attempts;

      if (sistaForsoket || !isTransientDbError(error)) {
        throw error;
      }

      const delayMs = baseDelayMs * 2 ** (attempt - 1);

      console.warn(
        `${label}: transient databasfel (försök ${attempt}/${attempts}), ` +
          `väntar ${delayMs} ms — ${formatErrorMessage(error)}`,
      );

      await sleep(delayMs);
    }
  }
}
