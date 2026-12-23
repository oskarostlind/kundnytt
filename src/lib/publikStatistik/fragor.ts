import { Prisma } from "@/generated/prisma/client";
import { JOB_AD_FALLBACK_DAYS } from "@/lib/signals/definitions";
import {
  K_MIN_BOLAG,
  K_MIN_HANDELSER,
  KALLALIAS,
  RIKSMEDIA_NYCKLAR,
} from "@/lib/publikStatistik/klassning";

/**
 * SQL-frågorna bakom /statistik. Varje fråga returnerar aggregat — antal och
 * andelar — aldrig en rad per artikel, annons eller bolag.
 *
 * Byggarna är skilda från IO:n (`hamta.ts`) så att exakt samma SQL kan
 * skrivas ut och prövas mot databasen för hand.
 *
 * **Tider.** Kolumnerna är Prismas `TIMESTAMP(3)` utan tidszon, lagrade i
 * UTC. Gränserna skickas därför som naiva UTC-strängar, precis som i
 * `lib/stats/collect.ts`, så att jämförelsen inte beror på sessionens
 * `TimeZone`.
 *
 * **Reguljära uttryck** skickas som parametrar och inte inbäddade i
 * mallsträngen: `Prisma.sql` läser den tolkade strängen, där `\s` blir `s`.
 */

const DAG_MS = 24 * 60 * 60 * 1000;

export const naivUtc = (d: Date) => d.toISOString().replace("Z", "");

export function dagarFore(nu: Date, dagar: number): Date {
  return new Date(nu.getTime() - dagar * DAG_MS);
}

/** Högst så många medier i topplistan. */
export const TOPPLISTA_MAX = 20;

// Regex (Postgres ARE). Speglar `lib/news/newsSource.ts`, se `nyhetstraffar`.
const RE_VARD = String.raw`^https?://([^/:?#]+)`;
const RE_WWW = String.raw`^www\.`;
const RE_BLANK = String.raw`\s+`;
const RE_INLEDNING = String.raw`^[\s\-|–—·:]+`;
const RE_AVSLUT = String.raw`\s+[-|–—]$`;
const RE_VERSAL = "^[[:upper:]]";
const RE_DOMANSLUT = String.raw`\.[a-z]{2,}/?$`;
const RE_PROTOKOLL = String.raw`^https?://(www\.)?|/+$`;
const RE_REGDOMAN = String.raw`^(?:[a-z0-9-]+\.)*([a-z0-9-]+\.(se|nu|com))$`;
const RE_TLD = String.raw`\.(se|nu|com)$`;
const RE_AGGREGATOR_UNDERDOMAN = String.raw`\.(news\.google|bing|msn|news\.yahoo)\.com$`;

/** Samma lista som `AGGREGATOR_HOSTS` i newsSource.ts (som inte exporteras). */
const AGGREGATORER = ["news.google.com", "bing.com", "msn.com", "news.yahoo.com"];

const bevakad = (alias: string) =>
  Prisma.sql`EXISTS (SELECT 1 FROM "Watch" w WHERE w."subjectId" = ${Prisma.raw(alias)}."subjectId")`;

/**
 * CTE-kedjan som ger en rad per säker nyhetsträff (`Article.confident`) i
 * fönstret, med källans nyckel och grupp. Slutar i tabellen `klass`:
 * `("subjectId", raw, k, grupp)` där grupp är `riks`, `ovrig` eller `okand`.
 *
 * Källan härleds som i `resolveNewsSource`, med en skillnad i ordningen:
 *
 *  1. En riktig adress → värden (utan www.).
 *  2. En förmedlad adress (Google News, MSN, Bing) → publicisten ur
 *     ingressen, som Google News bygger som "Rubrik Publicist". Ingressen
 *     går före rubrikens " - X" här, eftersom rubrikens svans oftare är en
 *     del av rubriken ("… – aktien faller") än en publicist; ingressens rest
 *     efter rubriken är det alltid.
 *  3. Annars okänd. Samma rimlighetskrav som i newsSource.ts: högst fyra ord
 *     och versal i början, eller en domän.
 *
 * Nyckeln: gemener, utan protokoll och www.; en .se/.nu/.com-domän kortas
 * till sitt registrerade namn utan toppdomän (nyheter.di.se → di), så att
 * "PT.se", "pt.se" och "https://www.pt.se/" blir samma källa. Sist slås kända
 * dubbelnamn ihop via `KALLALIAS`.
 */
function nyhetstraffar(fran: Date, till: Date): Prisma.Sql {
  const alias = Prisma.join(
    KALLALIAS.map(([f, t]) => Prisma.sql`(${f}::text, ${t}::text)`),
  );
  const riks = Prisma.join(RIKSMEDIA_NYCKLAR.map((k) => Prisma.sql`${k}::text`));

  return Prisma.sql`
    bas AS (
      SELECT a."subjectId",
             regexp_replace(lower(substring(a.url from ${RE_VARD}::text)), ${RE_WWW}::text, '') AS host,
             regexp_replace(a.title, ${RE_BLANK}::text, ' ', 'g') AS t,
             regexp_replace(coalesce(a.snippet, ''), ${RE_BLANK}::text, ' ', 'g') AS sn
      FROM "Article" a
      WHERE a.confident
        AND a."publishedAt" >= ${naivUtc(fran)}::timestamp
        AND a."publishedAt" <= ${naivUtc(till)}::timestamp
        AND ${bevakad("a")}
    ),
    kalla AS (
      SELECT "subjectId",
             CASE
               WHEN host IS NULL THEN NULL
               WHEN host <> ALL (ARRAY[${Prisma.join(AGGREGATORER.map((h) => Prisma.sql`${h}::text`))}])
                    AND host !~ ${RE_AGGREGATOR_UNDERDOMAN}::text THEN host
               WHEN starts_with(lower(sn), lower(t)) THEN
                 btrim(regexp_replace(regexp_replace(substr(sn, length(t) + 1), ${RE_INLEDNING}::text, ''), ${RE_AVSLUT}::text, ''))
             END AS raw
      FROM bas
    ),
    nyckel AS (
      SELECT "subjectId",
             CASE
               WHEN raw IS NULL OR raw = ''
                 OR array_length(regexp_split_to_array(raw, ${RE_BLANK}::text), 1) > 4
                 OR NOT (raw ~ ${RE_VERSAL}::text OR raw ~* ${RE_DOMANSLUT}::text)
               THEN NULL
               ELSE raw
             END AS raw
      FROM kalla
    ),
    nyckel2 AS (
      SELECT "subjectId", raw,
             regexp_replace(
               regexp_replace(
                 regexp_replace(lower(regexp_replace(raw, ${RE_PROTOKOLL}::text, '', 'g')), ${RE_REGDOMAN}::text, ${String.raw`\1`}::text),
                 ${RE_TLD}::text, ''),
               ${RE_BLANK}::text, ' ', 'g') AS k0
      FROM nyckel
    ),
    alias (fran, till) AS (VALUES ${alias}),
    klass AS (
      SELECT n."subjectId", n.raw,
             coalesce(al.till, n.k0) AS k,
             CASE
               WHEN n.k0 IS NULL OR n.k0 = '' THEN 'okand'
               WHEN coalesce(al.till, n.k0) IN (${riks}) THEN 'riks'
               ELSE 'ovrig'
             END AS grupp
      FROM nyckel2 n
      LEFT JOIN alias al ON al.fran = n.k0
    )
  `;
}

export interface NyhetsKallorRad {
  traffar: number;
  okand: number;
  riks: number;
  ovriga: number;
  kallor: number;
  bolag_med_kand_kalla: number;
  bolag_med_riks: number;
}

/** Huvudtalet: säkra träffar i fönstret fördelade på riksmedia/övriga/okänd. */
export function nyhetsKallorFraga(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    WITH ${nyhetstraffar(fran, till)}
    SELECT count(*)::int AS traffar,
           count(*) FILTER (WHERE grupp = 'okand')::int AS okand,
           count(*) FILTER (WHERE grupp = 'riks')::int AS riks,
           count(*) FILTER (WHERE grupp = 'ovrig')::int AS ovriga,
           count(DISTINCT k) FILTER (WHERE grupp <> 'okand')::int AS kallor,
           count(DISTINCT "subjectId") FILTER (WHERE grupp <> 'okand')::int AS bolag_med_kand_kalla,
           count(DISTINCT "subjectId") FILTER (WHERE grupp = 'riks')::int AS bolag_med_riks
    FROM klass
  `;
}

export interface ToppKallaRad {
  /** null = Övriga (alla källor utanför listan). */
  nyckel: string | null;
  visning: string | null;
  handelser: number;
  bolag: number;
}

/**
 * Topplistan: de medier som oftast skrev om bevakade bolag. Bara källor som
 * klarar k-regeln kan komma med; resten blir en Övriga-rad (nyckel null)
 * med rätt antal unika bolag.
 */
export function toppKallorFraga(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    WITH ${nyhetstraffar(fran, till)},
    g AS (
      SELECT k, count(*) AS n, count(DISTINCT "subjectId") AS b
      FROM klass WHERE grupp <> 'okand' GROUP BY k
    ),
    topp AS (
      SELECT k FROM g
      WHERE n >= ${K_MIN_HANDELSER} AND b >= ${K_MIN_BOLAG}
      ORDER BY n DESC, k
      LIMIT ${TOPPLISTA_MAX}
    )
    SELECT t.k AS nyckel,
           CASE WHEN t.k IS NULL THEN NULL ELSE mode() WITHIN GROUP (ORDER BY klass.raw) END AS visning,
           count(*)::int AS handelser,
           count(DISTINCT klass."subjectId")::int AS bolag
    FROM klass
    LEFT JOIN topp t ON t.k = klass.k
    WHERE klass.grupp <> 'okand'
    GROUP BY t.k
  `;
}

export interface BolagRad {
  bevakade: number;
  med_traff_30: number;
  med_traff_90: number;
  med_aktiv_annons: number;
  aktiva_annonser: number;
}

/** Omfång och "hur ofta händer något" — andelar av de bevakade bolagen. */
export function bolagFraga(nu: Date): Prisma.Sql {
  const till = naivUtc(nu);
  const f30 = naivUtc(dagarFore(nu, 30));
  const f90 = naivUtc(dagarFore(nu, 90));
  const jobbFallback = naivUtc(dagarFore(nu, JOB_AD_FALLBACK_DAYS));

  // Aktiv annons = samma regel som `isActiveJobAd` i lib/signals/definitions.
  const aktiv = Prisma.sql`(
    (j.deadline IS NOT NULL AND j.deadline >= ${till}::timestamp)
    OR (j.deadline IS NULL AND coalesce(j."publishedAt", j."createdAt") >= ${jobbFallback}::timestamp)
  )`;

  return Prisma.sql`
    SELECT
      (SELECT count(*)::int FROM "Subject" s
         WHERE EXISTS (SELECT 1 FROM "Watch" w WHERE w."subjectId" = s.id)) AS bevakade,
      (SELECT count(DISTINCT a."subjectId")::int FROM "Article" a
         WHERE a.confident AND a."publishedAt" >= ${f30}::timestamp
           AND a."publishedAt" <= ${till}::timestamp AND ${bevakad("a")}) AS med_traff_30,
      (SELECT count(DISTINCT a."subjectId")::int FROM "Article" a
         WHERE a.confident AND a."publishedAt" >= ${f90}::timestamp
           AND a."publishedAt" <= ${till}::timestamp AND ${bevakad("a")}) AS med_traff_90,
      (SELECT count(DISTINCT j."subjectId")::int FROM "JobPosting" j
         WHERE ${aktiv} AND ${bevakad("j")}) AS med_aktiv_annons,
      (SELECT count(*)::int FROM "JobPosting" j
         WHERE ${aktiv} AND ${bevakad("j")}) AS aktiva_annonser
  `;
}

export interface GruppSqlRad {
  grupp: string | null;
  handelser: number;
  bolag: number;
}

/**
 * Jobbannonser per län, publicerade i fönstret. Län som inte klarar k-regeln
 * — och annonser utan län — blir null (Övriga). Kommunfältet läses aldrig.
 */
export function lanFraga(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    WITH h AS (
      SELECT j.region AS grupp, j."subjectId"
      FROM "JobPosting" j
      WHERE coalesce(j."publishedAt", j."createdAt") >= ${naivUtc(fran)}::timestamp
        AND coalesce(j."publishedAt", j."createdAt") <= ${naivUtc(till)}::timestamp
        AND ${bevakad("j")}
    ),
    g AS (
      SELECT grupp, count(*) AS n, count(DISTINCT "subjectId") AS b
      FROM h WHERE grupp IS NOT NULL GROUP BY grupp
    ),
    synlig AS (
      SELECT grupp FROM g WHERE n >= ${K_MIN_HANDELSER} AND b >= ${K_MIN_BOLAG}
    )
    SELECT s.grupp, count(*)::int AS handelser, count(DISTINCT h."subjectId")::int AS bolag
    FROM h LEFT JOIN synlig s ON s.grupp = h.grupp
    GROUP BY s.grupp
  `;
}

/**
 * Upphandlingsnotiser ur TED i fönstret, en rad per (notis, bolag).
 *
 * `ProcurementNotice` hänger på `Company`, som finns en gång per kund — samma
 * notis om samma bolag kan alltså ligga två gånger om två kunder bevakar
 * bolaget. `DISTINCT ON (notis, bolagsnamn i gemener)` tar bort den
 * dubbleringen; en klassad rad går före en oklassad.
 */
function upphandlingCte(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    n AS (
      SELECT DISTINCT ON (pn."publicationNumber", lower(btrim(c.name)))
             pn."publicationNumber" AS pub,
             lower(btrim(c.name)) AS bolag,
             CASE pn.outcome::text WHEN 'WON' THEN 'WON' WHEN 'LOST' THEN 'LOST' ELSE 'OKANT' END AS utfall
      FROM "ProcurementNotice" pn
      JOIN "Company" c ON c.id = pn."companyId"
      WHERE coalesce(pn."publishedAt", pn."createdAt") >= ${naivUtc(fran)}::timestamp
        AND coalesce(pn."publishedAt", pn."createdAt") <= ${naivUtc(till)}::timestamp
      ORDER BY pn."publicationNumber", lower(btrim(c.name)), (pn.outcome IS NULL), pn.outcome
    )
  `;
}

/** Utfallen (vann/förlorade/okänt) med k-regeln; för små utfall blir null. */
export function upphandlingUtfallFraga(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    WITH ${upphandlingCte(fran, till)},
    g AS (SELECT utfall, count(*) AS r, count(DISTINCT bolag) AS b FROM n GROUP BY utfall),
    synlig AS (SELECT utfall FROM g WHERE r >= ${K_MIN_HANDELSER} AND b >= ${K_MIN_BOLAG})
    SELECT s.utfall AS grupp, count(*)::int AS handelser, count(DISTINCT n.bolag)::int AS bolag
    FROM n LEFT JOIN synlig s ON s.utfall = n.utfall
    GROUP BY s.utfall
  `;
}

export interface UpphandlingTotalRad {
  notiser: number;
  rader: number;
  bolag: number;
}

export function upphandlingTotalFraga(fran: Date, till: Date): Prisma.Sql {
  return Prisma.sql`
    WITH ${upphandlingCte(fran, till)}
    SELECT count(DISTINCT pub)::int AS notiser, count(*)::int AS rader, count(DISTINCT bolag)::int AS bolag
    FROM n
  `;
}
