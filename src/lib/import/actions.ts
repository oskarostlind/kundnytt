"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CompanyMatchMode } from "@/generated/prisma/enums";
import { getRequiredUserId } from "@/lib/auth";
import {
  describePortfolioLimit,
  getPortfolioCapacity,
} from "@/lib/companies/portfolioLimit";
import { estimateCompanyNewsVolume } from "@/lib/companies/volumeEstimate";
import {
  buildImportPreview,
  type ExistingCompany,
} from "@/lib/import/buildImportPreview";
import {
  EMPTY_COMMIT_STATE,
  EMPTY_PREVIEW_STATE,
  type CommitState,
  type PasteState,
  type PreviewState,
} from "@/lib/import/importState";
import { cleanImportedName, companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { parseCsv } from "@/lib/import/parseCsv";
import { parseXlsxSheets, XlsxError, type XlsxSheet } from "@/lib/import/parseXlsx";
import {
  buildColumnChoices,
  detectHeaderRow,
  detectNameColumn,
  detectOrgNumberColumn,
  pickBestSheet,
} from "@/lib/import/sheetShape";
import { normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import { prisma } from "@/lib/prisma";
import { chunk } from "@/lib/search/discoveryBudget";
import { executeDiscoveryJob } from "@/lib/search/executeDiscoveryJob";

/**
 * Massimport av bolag från fil.
 *
 * Uppdelad i två steg med flit: `previewImport` läser och bedömer utan att
 * skriva något, `commitImport` skriver. Förhandsgranskningen är ett krav,
 * och skälet är att en felaktig import av 150 rader är svår att ångra — varje
 * rad blir en bevakning som mejlar varje morgon.
 */

const COMPANIES_PATH = "/dashboard/companies";

/** 2 MB. En bolagslista med tiotusen rader ryms; en hel databasdump gör det inte. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Tak per import. Inte en teknisk gräns utan en kostnadsgräns: varje bolag är
 * fyra utgående anrop per morgon, för alltid. I övrigt
 * saknas kostnadskontroll per användare, och det här är det första taket
 * som faktiskt finns.
 */
const MAX_IMPORT_ROWS = 500;

/**
 * Tak för hur många namn "Kontrollera bolagsstorlek" hinner fråga Google
 * News om i ett svep. Varje namn är ett utgående anrop med egen timeout (se
 * `volumeEstimate.ts`) — 500 sådana i grupper om `VOLUME_CHECK_CONCURRENCY`
 * hade kunnat dra ut på tiden längre än vad en användare väntar på en knapp.
 * Ett tak som sägs rakt ut i gränssnittet är bättre än ett svar som bara blir
 * långsamt.
 */
const MAX_VOLUME_CHECK_NAMES = 150;

/** Hur många namn som kontrolleras samtidigt. Samma resonemang som `DISCOVERY_CONCURRENCY`. */
const VOLUME_CHECK_CONCURRENCY = 10;

/**
 * Tak för hur många rader granskningen visar.
 *
 * Inte en gräns för hur stor fil som får läsas, utan för hur stort svar som
 * skickas tillbaka till webbläsaren: varje rad reser med namn, status och skäl.
 * En fil på tiotusen rader hade gjort svaret flera megabyte, och en tabell
 * ingen ändå scrollar igenom. Att raderna föll bort **sägs rakt ut** i
 * granskningen — en tyst avkortning ser ut som att filen var mindre än den var,
 * och det är precis den sortens fel den här sidan finns för att förhindra.
 */
const MAX_PREVIEW_ROWS = 1_000;

// Tillstånden och deras utgångsvärden ligger i `importState.ts`. En
// `"use server"`-fil får bara exportera asynkrona funktioner — se den filen för
// vad det kostade att ha dem här.

function errorState(message: string): PreviewState {
  return { ...EMPTY_PREVIEW_STATE, status: "error", error: message };
}

async function readSheetsFromFile(
  file: File,
): Promise<{ sheets: XlsxSheet[] } | { error: string }> {
  if (file.size === 0) {
    return { error: "Filen är tom." };
  }

  if (file.size > MAX_FILE_BYTES) {
    return { error: "Filen är större än 2 MB." };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();

  try {
    if (name.endsWith(".xlsx")) {
      return { sheets: parseXlsxSheets(buffer) };
    }

    if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
      // En textfil har inga flikar, men resten av flödet vill ha samma form.
      const rows = parseCsv(buffer.toString("utf8"));

      return { sheets: [{ name: file.name, rows }] };
    }

    // `.xls` är ett helt annat, binärt format — inte en zip med XML. Att låtsas
    // stödja det och sedan misslyckas kryptiskt är sämre än att säga nej.
    if (name.endsWith(".xls")) {
      return {
        error:
          "Gamla .xls stöds inte. Spara om filen som .xlsx eller .csv i Excel.",
      };
    }

    return { error: "Filformatet stöds inte. Använd .xlsx eller .csv." };
  } catch (error) {
    if (error instanceof XlsxError) {
      return { error: error.message };
    }

    console.error("Failed to parse import file:", error);
    return { error: "Kunde inte läsa filen." };
  }
}

/**
 * Läser ett heltalsfält som användaren kan ha ändrat, eller `null` när fältet
 * inte fanns i formuläret alls.
 *
 * Skillnaden är inte formell. Fältet saknas vid första uppladdningen, och då
 * ska tjänsten gissa. Fältet finns men är oförändrat betyder att användaren
 * sett gissningen och låtit den stå — också ett val, och det ska respekteras.
 */
function readChoice(formData: FormData, field: string): number | null {
  const raw = formData.get(field);

  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }

  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Portföljen som granskningen jämför mot: namnen *och* de nummer de redan har.
 *
 * Numret följer med därför att en import numera kan fylla i det som saknas.
 * Skillnaden mellan "bevakas redan" och "bevakas redan, men utan nummer" är
 * hela skälet till att en andra uppladdning av samma fil är meningsfull.
 */
/**
 * Användarens val i nummerkolumnmenyn.
 *
 * Tom sträng är "Ingen" och ska respekteras rakt av — den som valt bort
 * kolumnen ska inte få den gissad tillbaka vid nästa omritning. Ett val som
 * pekar på namnkolumnen eller på en kolumn som inte finns behandlas som
 * "ingen": hellre inget nummer än fel nummer.
 */
function pickOrgColumn(
  raw: FormDataEntryValue | null,
  columns: readonly { index: number }[],
  nameColumn: number,
): number | null {
  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }

  const parsed = Number(raw);

  if (!Number.isInteger(parsed) || parsed < 0 || parsed === nameColumn) {
    return null;
  }

  return columns.some((column) => column.index === parsed) ? parsed : null;
}

async function existingCompanies(userId: string): Promise<ExistingCompany[]> {
  const companies = await prisma.company.findMany({
    where: { userId },
    select: { name: true, profile: { select: { orgNumber: true } } },
  });

  return companies.map((company) => ({
    name: company.name,
    orgNumber: company.profile?.orgNumber ?? null,
  }));
}

/**
 * Läser filen och räknar ut vad en import skulle göra. Skriver ingenting.
 *
 * Anropas om varje gång användaren byter blad, kolumn eller rubrikinställning,
 * och läser då om filen från början.
 *
 * **Varför filen läses om i stället för att raderna skickas fram och tillbaka.**
 * Tidigare cachades hela rutnätet som JSON i ett dolt fält, för att slippa
 * ladda upp igen vid ett kolumnbyte. Det var gratis för en liten fil och en
 * tickande bomb för en stor: en fil nära taket på 2 MB blir långt mer än så som
 * JSON, och serveråtgärder har en storleksgräns på begäran. Kolumnbytet hade
 * alltså slutat fungera exakt för de filer där kolumnvalet är svårast.
 *
 * Klienten skickar med samma fil varje gång, så omläsningen kostar användaren
 * ingenting — inget nytt filval, ingen förlorad plats.
 */
export async function previewImport(
  _previous: PreviewState,
  formData: FormData,
): Promise<PreviewState> {
  const userId = await getRequiredUserId();

  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return errorState("Välj en fil att importera.");
  }

  const parsed = await readSheetsFromFile(file);

  if ("error" in parsed) {
    return errorState(parsed.error);
  }

  const { sheets } = parsed;

  // Bladet först: kolumnen och rubrikraden hör till ett visst blad, och att
  // avgöra dem innan man vet vilket blad det gäller är att avgöra dem om fel
  // sak.
  const requestedSheet = readChoice(formData, "sheetIndex");
  const sheetIndex =
    requestedSheet !== null && requestedSheet < sheets.length
      ? requestedSheet
      : pickBestSheet(sheets);

  // Byter användaren blad är kolumnvalet från förra bladet inte längre ett val
  // utan ett arv. Bättre att gissa om från det nya bladets innehåll än att
  // troget tillämpa ett tal som betydde något annat.
  const sheetChanged = readChoice(formData, "renderedSheetIndex") !== sheetIndex;

  const allRows = sheets[sheetIndex].rows;
  const rows = allRows.slice(0, MAX_PREVIEW_ROWS);
  const droppedRows = allRows.length - rows.length;

  if (rows.length === 0) {
    return errorState("Filen innehåller inga rader.");
  }

  // En avmarkerad kryssruta skickas inte alls, så frånvaro betyder två olika
  // saker: "fältet fanns inte i formuläret" (första uppladdningen) och
  // "användaren kryssade ur den". Markören skiljer fallen åt — utan den går
  // rubrikraden aldrig att slå av.
  const headerFieldWasPresent =
    !sheetChanged && formData.get("hasHeaderRowPresent") === "1";
  const hasHeaderRow = headerFieldWasPresent
    ? formData.get("hasHeaderRow") === "true"
    : detectHeaderRow(rows);

  const columns = buildColumnChoices(rows, hasHeaderRow);
  const requestedColumn = sheetChanged ? null : readChoice(formData, "columnIndex");

  // Kontrollen går mot kolumnernas `index`, inte mot listans längd: tomma
  // kolumner är bortfiltrerade ur menyn, så plats tre i listan kan vara kolumn
  // sju i filen. En längdjämförelse hade tyst kastat användarens val.
  const columnIndex =
    requestedColumn !== null &&
    columns.some((column) => column.index === requestedColumn)
      ? requestedColumn
      : detectNameColumn(rows, hasHeaderRow);

  // Nummerkolumnen efter namnkolumnen, och med den utesluten: en kolumn kan
  // inte vara båda. Tomt värde betyder "filen har ingen" och är ett val
  // användaren kan göra själv — därför krävs markören för att skilja det från
  // ett fält som aldrig skickades.
  const orgFieldWasPresent =
    !sheetChanged && formData.get("orgNumberColumnPresent") === "1";
  const requestedOrgColumn = formData.get("orgNumberColumnIndex");
  const orgNumberColumnIndex = orgFieldWasPresent
    ? pickOrgColumn(requestedOrgColumn, columns, columnIndex)
    : detectOrgNumberColumn(rows, hasHeaderRow, columnIndex);

  const preview = buildImportPreview({
    rows,
    columnIndex,
    orgNumberColumnIndex,
    hasHeaderRow,
    existing: await existingCompanies(userId),
  });

  return {
    status: "ready",
    error: null,
    columns,
    columnIndex,
    orgNumberColumnIndex,
    hasHeaderRow,
    autoDetected: !headerFieldWasPresent || requestedColumn === null,
    sheets: sheets.map((sheet, index) => ({
      index,
      name: sheet.name,
      rowCount: sheet.rows.length,
    })),
    sheetIndex,
    preview,
    fileName: file.name,
    droppedRows,
  };
}

export interface VolumeCheckResult {
  /** Namn (exakt som skickades in) vars nyhetsvolym är hög. */
  highVolumeNames: string[];
  checkedCount: number;
  /** Namn som inte hanns med inom `MAX_VOLUME_CHECK_NAMES`. */
  skippedCount: number;
}

/**
 * "Kontrollera bolagsstorlek" i granskningssteget — samma volymuppskattning
 * som varningen vid ett enskilt tillägg (`estimateCompanyNewsVolume`), körd
 * över hela importlistan i grupper.
 *
 * Egen knapp och inte en del av `previewImport` med flit: förhandsgranskningen
 * läser om filen och kör vid *varje* ändring av blad, kolumn eller
 * rubrikinställning, och att hänga ett nätverksanrop per bolag på det hade
 * gjort varje sådan ändring märkbart långsam. Kontrollen är ett medvetet,
 * separat steg användaren själv begär.
 */
export async function checkImportVolumes(
  names: readonly string[],
): Promise<VolumeCheckResult> {
  await getRequiredUserId();

  const toCheck = names.slice(0, MAX_VOLUME_CHECK_NAMES);
  const highVolumeNames: string[] = [];

  for (const group of chunk(toCheck, VOLUME_CHECK_CONCURRENCY)) {
    const results = await Promise.all(
      group.map(async (name) => ({
        name,
        estimate: await estimateCompanyNewsVolume(name),
      })),
    );

    for (const { name, estimate } of results) {
      if (estimate.ok && estimate.isHighVolume) {
        highVolumeNames.push(name);
      }
    }
  }

  return {
    highVolumeNames,
    checkedCount: toCheck.length,
    skippedCount: names.length - toCheck.length,
  };
}

/** Källvärdet på ett nummer som kommit ur en uppladdad fil. */
const IMPORT_SOURCE = "import";

/** Hur många påfyllnader som skrivs samtidigt. Samma resonemang som volymkontrollen. */
const BACKFILL_CONCURRENCY = 10;

/** En rad som ska bli, eller fylla på, en bevakning. */
export interface ImportEntry {
  name: string;
  /** Rått ur filen — valideras om här, aldrig av klienten. */
  orgNumber: string | null;
}

/**
 * Läser listan klienten skickar.
 *
 * Tar emot både `{name, orgNumber}` och en naken sträng. Strängformen är det
 * gamla protokollet och kostar tre rader att behålla — men den betyder att en
 * flik som stod öppen över utrullningen inte svarar "Listan kunde inte tolkas"
 * på ett tryck användaren gjort tio gånger förut.
 */
function parseEntries(raw: FormDataEntryValue | null): ImportEntry[] | null {
  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return null;
    }

    const entries: ImportEntry[] = [];

    for (const item of parsed) {
      if (typeof item === "string") {
        entries.push({ name: item, orgNumber: null });
        continue;
      }

      if (item !== null && typeof item === "object" && "name" in item) {
        const record = item as { name: unknown; orgNumber?: unknown };

        if (typeof record.name === "string") {
          entries.push({
            name: record.name,
            orgNumber:
              typeof record.orgNumber === "string" ? record.orgNumber : null,
          });
        }
      }
    }

    return entries;
  } catch {
    return null;
  }
}

/**
 * Fyller i ett organisationsnummer som saknas — och bara då.
 *
 * Villkoret ligger i frågan och inte i koden ovanför. Mellan läsningen och
 * skrivningen kan någon ha satt numret för hand via väljaren på bolagssidan,
 * och databasen är det enda stället där "bara om det saknas" faktiskt går att
 * garantera. Ett nummer som redan står där är någons svar; en fil ska aldrig
 * köra över det.
 */
async function fillMissingOrgNumber(
  companyId: string,
  orgNumber: string,
): Promise<boolean> {
  const filled = await prisma.companyProfile.updateMany({
    where: { companyId, orgNumber: null, orgNumberSource: null },
    data: { orgNumber, orgNumberSource: IMPORT_SOURCE },
  });

  if (filled.count > 0) {
    return true;
  }

  try {
    // Noll ändrade rader betyder antingen "profilen saknas" eller "profilen
    // har redan ett nummer". Bara det första fallet går att skriva.
    await prisma.companyProfile.create({
      data: { companyId, orgNumber, orgNumberSource: IMPORT_SOURCE },
    });

    return true;
  } catch {
    return false;
  }
}

/**
 * Skapar bevakningarna, och fyller i numren som saknas.
 *
 * Raderna kommer från klienten och räknas därför om från grunden: dubbletter
 * mot portföljen och inom listan kontrolleras igen här, och varje
 * organisationsnummer valideras om. Förhandsgranskningen är ett hjälpmedel för
 * användaren, inte ett skydd — den som postar direkt mot åtgärden har aldrig
 * sett den.
 */
export async function commitImport(
  _previous: CommitState,
  formData: FormData,
): Promise<CommitState> {
  const userId = await getRequiredUserId();
  const entries = parseEntries(formData.get("rader") ?? formData.get("names"));

  if (entries === null) {
    return {
      ...EMPTY_COMMIT_STATE,
      status: "error",
      error: "Listan kunde inte tolkas.",
    };
  }

  if (entries.length === 0) {
    return { ...EMPTY_COMMIT_STATE, status: "error", error: "Inget att importera." };
  }

  // Namnen användaren satt Skärpt på i granskningen, jämförda på samma
  // normaliserade nyckel som dubblettkontrollen — inte på exakt sträng, som
  // hade brustit så fort `cleanImportedName` städar bort ett dubbelt
  // mellanslag.
  const skarptRaw = formData.get("skarptNames");
  let skarptKeys = new Set<string>();

  if (typeof skarptRaw === "string" && skarptRaw.length > 0) {
    try {
      const parsed = JSON.parse(skarptRaw) as unknown;

      if (Array.isArray(parsed)) {
        skarptKeys = new Set(
          parsed
            .filter((entry): entry is string => typeof entry === "string")
            .map(companyMatchKey),
        );
      }
    } catch {
      // En trasig `skarptNames` ska inte stoppa importen — bolagen sparas
      // då bara som Bred, samma som om ingen kryssats.
    }
  }

  if (entries.length > MAX_IMPORT_ROWS) {
    return {
      ...EMPTY_COMMIT_STATE,
      status: "error",
      error: `Högst ${MAX_IMPORT_ROWS} bolag per import.`,
    };
  }

  return (await commitEntries(userId, entries, skarptKeys)).state;
}

/**
 * Själva skrivningen, delad mellan filimporten och inklistringen på
 * välkomstsidan. En kärna och två ingångar — inte två serverfunktioner med
 * varsin dubblettkontroll och varsitt tak, som förr eller senare börjar
 * säga olika saker om samma lista.
 *
 * Returnerar också namnen som faktiskt skapades, så att inklistringen kan
 * söka igenom just dem och leda vidare till rätt bolagssida.
 */
async function commitEntries(
  userId: string,
  entries: readonly ImportEntry[],
  skarptKeys: ReadonlySet<string>,
): Promise<{ state: CommitState; createdNames: string[] }> {
  const existing = await prisma.company.findMany({
    where: { userId },
    select: {
      id: true,
      name: true,
      profile: { select: { orgNumber: true, orgNumberSource: true } },
    },
  });

  const existingByKey = new Map(
    existing.map((company) => [companyMatchKey(company.name), company]),
  );

  // Ett organisationsnummer hör till ett bolag. Samma regel som granskningen
  // visar: numret hoppas över, bolaget skapas ändå.
  const takenOrgNumbers = new Set<string>();

  for (const company of existing) {
    const normalized = normalizeOrgNumber(company.profile?.orgNumber);

    if (normalized) {
      takenOrgNumbers.add(normalized);
    }
  }

  const seenKeys = new Set<string>();
  const seenOrgNumbers = new Set<string>();
  const toCreate: { name: string; orgNumber: string | null }[] = [];
  const toBackfill: { companyId: string; orgNumber: string }[] = [];

  for (const entry of entries) {
    const name = cleanImportedName(entry.name);
    const key = companyMatchKey(name);

    if (name.length === 0 || key.length === 0 || seenKeys.has(key)) {
      continue;
    }

    seenKeys.add(key);

    const normalized = normalizeOrgNumber(entry.orgNumber);
    const orgNumber: string | null =
      normalized !== null &&
      !seenOrgNumbers.has(normalized) &&
      !takenOrgNumbers.has(normalized)
        ? normalized
        : null;

    const match = existingByKey.get(key);

    if (match) {
      const profile = match.profile;
      const saknarNummer =
        profile === null ||
        (profile.orgNumber === null && profile.orgNumberSource === null);

      if (orgNumber !== null && saknarNummer) {
        seenOrgNumbers.add(orgNumber);
        toBackfill.push({ companyId: match.id, orgNumber });
      }

      continue;
    }

    if (orgNumber !== null) {
      seenOrgNumbers.add(orgNumber);
    }

    toCreate.push({ name, orgNumber });
  }

  const capacity = await getPortfolioCapacity(userId);
  // Delimport i stället för avslag när filen är större än vad som ryms.
  // Att avvisa hela uppladdningen för att de sista tjugo raderna inte får plats
  // vore att straffa användaren för en gräns hen inte känner till — och de
  // rader som föll bort syns i `skipped`.
  const accepted = toCreate.slice(0, Math.max(capacity.remaining, 0));

  // Full portfölj stoppar inte påfyllnaden. Att sätta ett nummer på en
  // bevakning som redan finns kostar ingen ny plats, och att avvisa hela
  // uppladdningen hade nekat den som mest behöver den — den vars portfölj är
  // full av bolag utan nummer.
  if (accepted.length === 0 && toBackfill.length === 0) {
    return {
      createdNames: [],
      state:
        toCreate.length > 0
          ? {
              ...EMPTY_COMMIT_STATE,
              status: "error",
              error: describePortfolioLimit(capacity),
            }
          : {
              status: "done",
              created: 0,
              backfilled: 0,
              skipped: entries.length,
              error: null,
            },
    };
  }

  try {
    let created = 0;

    if (accepted.length > 0) {
      // `skipDuplicates` mot `@@unique([userId, name])` fångar det som
      // normaliseringen inte gör: exakt samma namn tillagt i en annan flik
      // mellan förhandsgranskningen och sparandet.
      const result = await prisma.company.createMany({
        data: accepted.map(({ name }) => ({
          name,
          userId,
          matchMode: skarptKeys.has(companyMatchKey(name))
            ? CompanyMatchMode.SKARPT
            : CompanyMatchMode.BRED,
        })),
        skipDuplicates: true,
      });

      created = result.count;

      const withNumber = accepted.filter((row) => row.orgNumber !== null);

      if (withNumber.length > 0) {
        // `createMany` lämnar inga id:n tillbaka. Namnet är unikt per konto
        // (`@@unique([userId, name])`), så en läsning på namn är entydig — och
        // billigare än en `create` per rad.
        const saved = await prisma.company.findMany({
          where: { userId, name: { in: withNumber.map((row) => row.name) } },
          select: { id: true, name: true },
        });

        const idByName = new Map(saved.map((row) => [row.name, row.id]));
        const profiles = withNumber.flatMap((row) => {
          const companyId = idByName.get(row.name);

          return companyId && row.orgNumber
            ? [
                {
                  companyId,
                  orgNumber: row.orgNumber,
                  orgNumberSource: IMPORT_SOURCE,
                },
              ]
            : [];
        });

        if (profiles.length > 0) {
          await prisma.companyProfile.createMany({
            data: profiles,
            skipDuplicates: true,
          });
        }
      }
    }

    let backfilled = 0;

    for (const group of chunk(toBackfill, BACKFILL_CONCURRENCY)) {
      const results = await Promise.all(
        group.map((row) => fillMissingOrgNumber(row.companyId, row.orgNumber)),
      );

      backfilled += results.filter(Boolean).length;
    }

    revalidatePath(COMPANIES_PATH);
    revalidatePath("/dashboard");

    const droppedForLimit = toCreate.length - accepted.length;

    return {
      createdNames: accepted.map((row) => row.name),
      state: {
      status: "done",
      created,
      backfilled,
      skipped: Math.max(entries.length - created - backfilled, 0),
      // Inte `status: "error"` — importen lyckades, men användaren måste få
      // veta att en del av filen inte kom med. Utan beskedet ser det ut som
      // att raderna försvann.
      error:
        droppedForLimit > 0
          ? `${droppedForLimit} bolag fick inte plats. ${describePortfolioLimit(capacity)}`
          : null,
      },
    };
  } catch (error) {
    console.error("Failed to import companies:", error);

    return {
      createdNames: [],
      state: {
        ...EMPTY_COMMIT_STATE,
        status: "error",
        error: "Importen misslyckades. Försök igen.",
      },
    };
  }
}

/**
 * "Bara bolag som aldrig sökts" uttryckt med `skipCheckedWithinMs`.
 *
 * Hundra år bakåt: inget bolag har en senaste kontroll så gammal, så kvar
 * blir exakt de med `lastCheckedAt = null` — alltså de som just lades till.
 * Hellre det här än en ny flagga i sökjobbet: jobbets egna regler
 * (rättighet, parallellitet, tidsbudget) gäller oförändrade, och den som
 * lägger till tre bolag till sina 300 väntar inte på att alla 303 söks om.
 */
const NEVER_CHECKED_ONLY_MS = 100 * 365 * 24 * 60 * 60 * 1000;

function pasteError(message: string): PasteState {
  return { status: "error", error: message };
}

/** "«A», «B» och 3 till" — en kort uppräkning i ett felbesked. */
function listNames(names: readonly string[], max = 3): string {
  const shown = names.slice(0, max).map((name) => `«${name}»`);
  const rest = names.length - shown.length;

  if (rest > 0) {
    return `${shown.join(", ")} och ${rest} till`;
  }

  return shown.length > 1
    ? `${shown.slice(0, -1).join(", ")} och ${shown[shown.length - 1]}`
    : (shown[0] ?? "");
}

/**
 * **Samma tolkning som importens "Klistra in namn".** Raderna går genom
 * `buildImportPreview` (städning, rimlighetsprövning, dubbletter mot listan
 * och mot bolagen som redan finns) och sedan genom `commitEntries` (samma
 * tak, samma skrivning). Det enda som skiljer är att ingen granskning visas:
 * den som skriver tre namn i en ruta behöver inte en tabell över dem.
 *
 * Efter sparningen söks de nya bolagen direkt, så att Start har något att
 * visa. Sökfel stoppar aldrig flödet — bolagen är sparade, och nattens
 * körning tar dem annars.
 *
 * Ett enda nytt bolag leder till bolagets sida, flera till Start. Ser ett
 * ensamt bolag ut att vara stort (många färska nyheter) söks det inte
 * direkt — sidan frågar först om användaren vill ha allt eller bara
 * affärshändelser. Det är volymkontrollen från gamla "Lägg till företag",
 * flyttad till efter sparningen så att den gäller båda vägarna in.
 */
export async function addPastedCompanies(
  _previous: PasteState,
  formData: FormData,
): Promise<PasteState> {
  const userId = await getRequiredUserId();
  const raw = formData.get("namn");
  const lines = (typeof raw === "string" ? raw : "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return pasteError("Skriv minst ett bolagsnamn, ett per rad.");
  }

  if (lines.length > MAX_IMPORT_ROWS) {
    return pasteError(
      `Högst ${MAX_IMPORT_ROWS} bolag åt gången. Har du fler — ladda upp kundlistan från Excel.`,
    );
  }

  // Ingen rubrikrad: det här är namn någon skrivit eller klistrat in, inte
  // en export. Rubrikliknande rader ("Kundnamn") fångas ändå av
  // rimlighetsprövningen i `buildImportPreview`.
  const existing = await prisma.company.findMany({
    where: { userId },
    select: { id: true, name: true, profile: { select: { orgNumber: true } } },
  });
  const preview = buildImportPreview({
    rows: lines.map((line) => [line]),
    columnIndex: 0,
    orgNumberColumnIndex: null,
    hasHeaderRow: false,
    existing: existing.map((company) => ({
      name: company.name,
      orgNumber: company.profile?.orgNumber ?? null,
    })),
  });

  const implausible = preview.rows
    .filter((row) => row.status === "implausible")
    .map((row) => row.raw.trim());
  const alreadyWatched = preview.rows.filter(
    (row) => row.status === "already-watched",
  );

  if (preview.importable.length === 0) {
    // Ett enda namn som redan finns: användaren letar efter bolaget, inte
    // efter ett felmeddelande. Visa det.
    if (lines.length === 1 && alreadyWatched.length === 1) {
      const key = companyMatchKey(alreadyWatched[0].name);
      const match = existing.find((company) => companyMatchKey(company.name) === key);

      if (match) {
        redirect(`/dashboard/companies/${match.id}`);
      }
    }

    const reasons: string[] = [];

    if (alreadyWatched.length > 0) {
      reasons.push(
        `${listNames(alreadyWatched.map((row) => row.name))} finns redan bland dina bolag.`,
      );
    }

    if (implausible.length > 0) {
      reasons.push(
        `${listNames(implausible)} ser inte ut som ${implausible.length === 1 ? "ett bolagsnamn" : "bolagsnamn"}.`,
      );
    }

    return pasteError(
      reasons.length > 0 ? reasons.join(" ") : "Inget nytt bolag att lägga till.",
    );
  }

  const { state, createdNames } = await commitEntries(
    userId,
    preview.importable.map((row) => ({ name: row.name, orgNumber: null })),
    new Set(),
  );

  if (state.status === "error") {
    return pasteError(state.error ?? "Bolagen kunde inte sparas. Försök igen.");
  }

  const created = await prisma.company.findMany({
    where: { userId, name: { in: createdNames } },
    select: { id: true, name: true },
  });

  if (created.length === 0) {
    return pasteError("Bolagen kunde inte sparas. Försök igen.");
  }

  const droppedForLimit = preview.importable.length - createdNames.length;

  if (created.length === 1) {
    const [company] = created;
    // Kortare tidsgräns än sökningen själv (se `volumeEstimate.ts`), och ett
    // misslyckat svar betyder bara "ingen fråga".
    const volume = await estimateCompanyNewsVolume(company.name);

    if (volume.ok && volume.isHighVolume) {
      redirect(`/dashboard/companies/${company.id}?tillagt=1&stort=1`);
    }
  }

  try {
    await executeDiscoveryJob({
      userId,
      skipCheckedWithinMs: NEVER_CHECKED_ONLY_MS,
    });
  } catch (error) {
    // NO_COMPANIES, nätverksfel, blockerade källor: inget av det får kosta
    // användaren bolagen som just sparades.
    console.error(`Direktsökning efter tillägg misslyckades för ${userId}:`, error);
  }

  revalidatePath(COMPANIES_PATH);
  revalidatePath("/dashboard");

  if (created.length === 1) {
    redirect(`/dashboard/companies/${created[0].id}?tillagt=1`);
  }

  redirect(
    `/dashboard?ny=${created.length}${droppedForLimit > 0 ? `&utanfor=${droppedForLimit}` : ""}`,
  );
}
