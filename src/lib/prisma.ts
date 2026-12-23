import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};


/**
 * Fail fast på anslutningen. Utan gräns hänger en trasig anslutning tills
 * funktionens `maxDuration` löper ut, och då är hela vågen borta. Tio sekunder
 * är gott om tid för Neon att svara och kort nog att `withDbRetry` hinner göra
 * om anropet innan vågens 100-sekundersbudget tagit slut.
 */
const CONNECT_TIMEOUT_MS = 10_000;

/**
 * Släpp lediga anslutningar snabbt. Det här är samma rot som byggfelet P1002
 * i går: en kvarlämnad anslutning i Neons pgbouncer höll `pg_advisory_lock`,
 * och den hölls vid liv just för att nattvågorna går varannan minut. En
 * anslutning som ingen använder ska inte överleva till nästa våg.
 */
const IDLE_TIMEOUT_MS = 30_000;

/**
 * En fråga som hänger ska bli ett fel, inte en tystnad. Utan gräns äter en
 * enda låst fråga hela funktionens livstid; med gräns blir den ett fel som
 * `withDbRetry` kan göra om och som `recordSubjectFailure` kan bokföra.
 */
const STATEMENT_TIMEOUT_MS = 20_000;

/**
 * Poolen delas av bolagen i en våg, och `DISCOVERY_CONCURRENCY` står på tio.
 * Tio anslutningar är pg:s grundvärde och råkar vara rätt här — men explicit,
 * så att den som höjer parallelliteten ser att den här siffran hör ihop.
 */
const POOL_MAX = 10;

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("Missing environment variable: DATABASE_URL");
  }

  const adapter = new PrismaPg({
    connectionString,
    max: POOL_MAX,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: STATEMENT_TIMEOUT_MS,
    // Håller socketen vid liv genom NAT och lastbalanserare. En tyst
    // bortglömd socket är den klassiska källan till just `ETIMEDOUT`.
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    // Syns i `pg_stat_activity`. Nästa gång ett lås hålls av en anslutning
    // som ingen kan placera ska frågan "vem är det här?" gå att besvara.
    application_name: process.env.VERCEL ? "kundnytt-vercel" : "kundnytt-lokal",
  });

  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
