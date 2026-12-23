import { prisma } from "@/lib/prisma";
import { normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import { TedService } from "@/lib/procurement/TedService";
import { classifyTedOutcome } from "@/lib/procurement/tedOutcome";
import {
  buildNoticeUrl,
  parseTedDate,
  pickTitle,
  type RawTedNotice,
} from "@/lib/procurement/tedNotice";
import { fetchBolagsverketFacts } from "@/lib/enrichment/bolagsverket";
import {
  fetchScbFacts,
  searchScbOrgNumberByName,
} from "@/lib/enrichment/scb";
import { resolveWebsite } from "@/lib/enrichment/website";

/**
 * Berikningen av ett bolag — det som fyller profilsidans faktaruta.
 *
 * Ordningen är vald efter beroenden, inte viktighet: organisationsnumret
 * först, eftersom TED, Bolagsverket och SCB alla söker på det. Saknas nummer
 * körs bara webbplats/logotyp — och det är ett normalt tillstånd, inte ett
 * fel: bolag som aldrig annonserat på Platsbanken har inget verifierat nummer
 * förrän Bolagsverket-nycklarna finns och kan slå på namn.
 *
 * Varje källa fångar sina egna fel. En källa som ligger nere ska kosta sina
 * egna fält den natten, inte hela bolagets berikning — och aldrig kön: kör
 * anroparen tio bolag ska ett trasigt inte stoppa de nio.
 *
 * `enrichedAt` sätts alltid, även när allt misslyckades. Kön tar äldst
 * först, och ett bolag som alltid felar ska rotera bakåt i kön i stället för
 * att blockera den varje natt.
 */

/** Första TED-sökningen tar tre år bakåt — ett kontrakt är säljbar kontext länge. */
const TED_INITIAL_WINDOW_DAYS = 3 * 365;

/** Inkrementell sökning överlappar en vecka, så en sen indexering inte tappas. */
const TED_OVERLAP_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface EnrichmentOutcome {
  companyId: string;
  orgNumberFound: boolean;
  tedSearched: boolean;
  tedNoticesUpserted: number;
  websiteResolved: boolean;
  bolagsverket: "ok" | "error" | "not-configured" | "skipped";
  scb: "ok" | "error" | "not-configured" | "skipped";
}

export interface EnrichmentOptions {
  /** Hoppa över TED-sökningen. För portföljsvepet, där hundratals treårs-
      fönster mot TED vore både långsamt och ovänligt — nattkön tar dem. */
  skipTed?: boolean;
  /** Hoppa över webbplats/logotyp. Uppslagningen går via Google Custom
      Search, vars dagskvot ett svep över hela portföljen skulle äta upp. */
  skipWebsite?: boolean;
}

/**
 * Organisationsnumret vi känner till, i första hand ur JobTechs annonser.
 *
 * JobTech levererar arbetsgivarens organisationsnummer i varje annons och
 * `persistJobAds` sparar det redan — ett *verifierat* nummer gratis för varje
 * bolag som någon gång annonserat. Numret Luhn-valideras ändå: ett skadat
 * nummer ska inte bli en sökfråga som kan träffa fel bolag.
 */
async function resolveOrgNumberFromJobAds(companyId: string) {
  const rows = await prisma.jobAd.findMany({
    where: { companyId, organizationNumber: { not: null } },
    select: { organizationNumber: true },
    distinct: ["organizationNumber"],
    take: 5,
  });

  for (const row of rows) {
    const normalized = normalizeOrgNumber(row.organizationNumber);

    if (normalized !== null) {
      return normalized;
    }
  }

  return null;
}

interface NoticeRow {
  publicationNumber: string;
  title: string;
  buyerName: string | null;
  url: string;
  publishedAt: Date | null;
}

/**
 * Notisen som en sparad upphandlingsrad, eller null när den saknar det som
 * krävs. Utfallet prövas av anroparen (`classifyTedOutcome`) — frågan till
 * TED på `winner-identifier` räcker inte, fältet innehåller även
 * anbudsgivare som inte fick någon del.
 */
function toNoticeRow(notice: RawTedNotice): NoticeRow | null {
  const publicationNumber = notice["publication-number"]?.trim();
  const title = pickTitle(notice["notice-title"]);

  if (!publicationNumber || !title) {
    return null;
  }

  const buyerRaw = notice["organisation-name-buyer"];
  const buyerNames = Array.isArray(buyerRaw)
    ? buyerRaw
    : (buyerRaw?.swe ?? buyerRaw?.eng);
  const buyerName =
    buyerNames?.find((name) => name.trim().length > 0)?.trim() ?? null;

  return {
    publicationNumber,
    title,
    buyerName,
    url: buildNoticeUrl(publicationNumber),
    publishedAt: parseTedDate(notice["publication-date"]),
  };
}

export async function enrichCompany(
  companyId: string,
  tedService: TedService = new TedService(),
  options: EnrichmentOptions = {},
): Promise<EnrichmentOutcome> {
  const now = new Date();
  const existing = await prisma.companyProfile.findUnique({
    where: { companyId },
  });
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { name: true },
  });

  const outcome: EnrichmentOutcome = {
    companyId,
    orgNumberFound: false,
    tedSearched: false,
    tedNoticesUpserted: 0,
    websiteResolved: false,
    bolagsverket: "skipped",
    scb: "skipped",
  };

  if (!company) {
    return outcome;
  }

  // --- organisationsnummer -------------------------------------------------
  //
  // Tre led, i stigande osäkerhet och fallande hastighet:
  //
  //  1. Det vi redan sparat.
  //  2. Bolagets egna jobbannonser — ett *verifierat* nummer, gratis, för
  //     varje bolag som någon gång annonserat på Platsbanken.
  //  3. SCB:s namnsökning, som bara svarar när namnet är entydigt. Den
  //     kostar ett anrop mot en tjänst med 10 anrop per 10 sekunder, och
  //     körs därför sist och bara för bolag som saknar nummer helt. Vid
  //     skrivandet är det ~300 av 351 bolag; talet sjunker för varje natt
  //     som hittar ett nummer, eftersom hittade nummer sparas.
  const existingOrgNumber = normalizeOrgNumber(existing?.orgNumber);
  const fromJobAds =
    existingOrgNumber ?? (await resolveOrgNumberFromJobAds(companyId));
  const orgNumber =
    fromJobAds ?? (await searchScbOrgNumberByName(company.name));

  outcome.orgNumberFound = orgNumber !== null;

  // Vilken källa numret kom ifrån. Spårbarhet, inte logik — men den skiljer
  // ett nummer vi läst ur en annons från ett vi matchat fram på namn, och
  // den skillnaden vill man ha den dagen ett nummer visar sig vara fel.
  const orgNumberSource =
    existingOrgNumber !== null
      ? (existing?.orgNumberSource ?? null)
      : orgNumber === null
        ? (existing?.orgNumberSource ?? null)
        : fromJobAds !== null
          ? "jobtech"
          : "scb";

  // --- TED -----------------------------------------------------------------
  let tedAt = existing?.tedAt ?? null;

  if (orgNumber !== null && !options.skipTed) {
    const since = tedAt
      ? new Date(tedAt.getTime() - TED_OVERLAP_DAYS * DAY_MS)
      : new Date(now.getTime() - TED_INITIAL_WINDOW_DAYS * DAY_MS);
    const { ok, notices } = await tedService.searchNotices(orgNumber, since);

    if (ok) {
      outcome.tedSearched = true;
      tedAt = now;

      for (const notice of notices) {
        // Utfallet sparas med raden: vann, förlorade eller okänt.
        const tedOutcome = classifyTedOutcome(notice, orgNumber);
        const row = toNoticeRow(notice);

        if (!row) {
          continue;
        }

        await prisma.procurementNotice.upsert({
          where: {
            companyId_publicationNumber: {
              companyId,
              publicationNumber: row.publicationNumber,
            },
          },
          create: { companyId, ...row, outcome: tedOutcome },
          update: {},
        });

        // En rad som redan fanns får sitt utfall om det saknades eller var
        // okänt. Bara `outcome` skrivs — `createdAt`, som morgonmejlet
        // använder för att avgöra vad som är nytt, rörs aldrig, så en
        // omklassning kan inte få en gammal rad att mejlas som ny.
        if (tedOutcome !== "UNKNOWN") {
          await prisma.procurementNotice.updateMany({
            where: {
              companyId,
              publicationNumber: row.publicationNumber,
              OR: [{ outcome: null }, { outcome: "UNKNOWN" }],
            },
            data: { outcome: tedOutcome },
          });
        }
        outcome.tedNoticesUpserted += 1;
      }
    }
  }

  // --- webbplats och logotyp ----------------------------------------------
  let website = existing?.website ?? null;
  let logoUrl = existing?.logoUrl ?? null;

  if (!website && !options.skipWebsite) {
    const resolved = await resolveWebsite(company.name);

    if (resolved) {
      website = resolved.website;
      logoUrl = resolved.logoUrl;
      outcome.websiteResolved = true;
    }
  }

  // --- Bolagsverket ---------------------------------------------------------
  let bolagsverketFields = {};

  if (orgNumber !== null) {
    const result = await fetchBolagsverketFacts(orgNumber);

    if (!result.configured) {
      outcome.bolagsverket = "not-configured";
    } else if (!result.ok) {
      outcome.bolagsverket = "error";
    } else {
      outcome.bolagsverket = "ok";
      bolagsverketFields = { ...result.facts, bolagsverketAt: now };
    }
  }

  // --- SCB ------------------------------------------------------------------
  let scbFields = {};

  if (orgNumber !== null) {
    const result = await fetchScbFacts(orgNumber);

    if (!result.configured) {
      outcome.scb = "not-configured";
    } else if (!result.ok) {
      outcome.scb = "error";
    } else {
      outcome.scb = "ok";
      // Fälten plockas ut ett och ett i stället för att spridas. `ScbFacts`
      // bär även SCB:s `sniCode`/`sniText`, och de kolumnerna ägs av
      // Bolagsverket — en spridning hade tyst skrivit över dem med en annan
      // källas klassning. Klienten läser dem för jämförelsens skull, profilen
      // sparar dem inte.
      scbFields = {
        employeeSizeClass: result.facts.employeeSizeClass,
        workplaceCount: result.facts.workplaceCount,
        municipality: result.facts.municipality,
        county: result.facts.county,
        scbAt: now,
      };
    }
  }

  // --- skriv profilen -------------------------------------------------------
  const data = {
    orgNumber: orgNumber ?? existing?.orgNumber ?? null,
    orgNumberSource,
    website,
    logoUrl,
    tedAt,
    enrichedAt: now,
    ...bolagsverketFields,
    ...scbFields,
  };

  await prisma.companyProfile.upsert({
    where: { companyId },
    create: { companyId, ...data },
    update: data,
  });

  return outcome;
}
