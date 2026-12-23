import { headerHintColumn } from "@/lib/import/sheetShape";
import {
  classifyNonCompanyValue,
  cleanImportedName,
  companyMatchKey,
  type NonCompanyReason,
} from "@/lib/import/normalizeCompanyName";
import { normalizeOrgNumber } from "@/lib/procurement/orgNumber";

/**
 * Förhandsgranskning av en import, rad för rad.
 *
 * Den finns för att det är svårt att ångra en import av 150 fel namn som
 * alla blivit bevakningar. Därför räknar den här
 * funktionen ut allt som ska visas *innan* något skrivs, och skriver inget
 * själv. Den rör inte databasen alls — anroparen hämtar de befintliga bolagen
 * och skickar in dem.
 */

export type ImportRowStatus =
  | "ok"
  | "empty"
  | "implausible"
  | "duplicate-in-file"
  | "already-watched";

export interface ImportRow {
  /** Radnummer i filen, med rubrikraden som rad 1. Det användaren ser i Excel. */
  lineNumber: number;
  /** Cellens innehåll så som det stod i filen. */
  raw: string;
  /** Namnet som skulle sparas — städat, men inte omskrivet. */
  name: string;
  status: ImportRowStatus;
  reason: string;
  /** Tio siffror utan bindestreck, eller null när raden inte bidrar med något. */
  orgNumber: string | null;
  /** Vad som hände med numret i filen. Null när det inte finns något att säga. */
  orgNumberNote: string | null;
}

/** Ett bolag som redan finns i portföljen. */
export interface ExistingCompany {
  name: string;
  orgNumber: string | null;
}

export interface ImportPreview {
  rows: ImportRow[];
  /** Rader som skulle skapa en ny bevakning. */
  importable: ImportRow[];
  /**
   * Rader som inte skapar något nytt, men som bär ett organisationsnummer till
   * en bevakning som saknar ett.
   *
   * Hela poängen med en andra uppladdning av samma fil: den som redan
   * importerat listan utan nummer ska kunna fylla på numren utan att först
   * radera och göra om.
   */
  backfill: ImportRow[];
  counts: Record<ImportRowStatus, number>;
  /** Antal rader som bär ett giltigt, användbart organisationsnummer. */
  orgNumberCount: number;
}

const REASONS: Record<ImportRowStatus, string> = {
  ok: "Läggs till som nytt bolag.",
  empty: "Tom cell — hoppas över.",
  implausible: "Ser inte ut som ett bolagsnamn — hoppas över.",
  "duplicate-in-file": "Samma bolag förekommer tidigare i filen.",
  "already-watched": "Finns redan bland dina bolag.",
};

/**
 * Skälet i klartext, och alltid vad som *observerats* — inte vad tjänsten
 * beslutat.
 *
 * "Ser inte ut som ett bolagsnamn" på rad 87 av 150 är obrukbart: användaren
 * kan inte avgöra om raden är skräp eller om kolumnvalet är fel. "Ser ut som
 * ett organisationsnummer" på trettio rader i rad säger direkt vad som hänt,
 * och vad man ska göra åt det.
 */
const NON_COMPANY_REASONS: Record<NonCompanyReason, string> = {
  header: "Ser ut som en rubrik- eller summeringsrad.",
  email: "Ser ut som en e-postadress — kanske är det fel kolumn?",
  url: "Ser ut som en webbadress — kanske är det fel kolumn?",
  phone: "Ser ut som ett telefonnummer — kanske är det fel kolumn?",
  orgnr: "Ser ut som ett organisationsnummer — kanske är det fel kolumn?",
  number: "Innehåller bara siffror — kanske är det fel kolumn?",
  date: "Ser ut som ett datum — kanske är det fel kolumn?",
  "no-tokens": "Ser inte ut som ett bolagsnamn.",
};

/**
 * Rubrikraden hoppas alltid över när `hasHeaderRow` är satt, men *dessutom*
 * kontrolleras varje rad mot kända rubrikord. Filer från CRM har ofta en
 * rubrikrad mitt i, en per exporterad grupp, och den som inte upptäcks blir en
 * bevakning på bolaget "Kundnamn".
 */
export function buildImportPreview(options: {
  rows: string[][];
  columnIndex: number;
  /** Kolumnen med organisationsnummer, eller null när filen saknar en. */
  orgNumberColumnIndex?: number | null;
  hasHeaderRow: boolean;
  /** Bolagen som redan finns i portföljen, med de nummer de har. */
  existing: readonly ExistingCompany[];
}): ImportPreview {
  const {
    rows,
    columnIndex,
    orgNumberColumnIndex = null,
    hasHeaderRow,
    existing,
  } = options;

  const existingByKey = new Map(
    existing.map((company) => [
      companyMatchKey(company.name),
      normalizeOrgNumber(company.orgNumber),
    ]),
  );

  // Vem som redan äger vilket nummer. Ett organisationsnummer kan bara peka på
  // ett bolag, och två bevakningar med samma nummer hade hämtat samma
  // registerdata till två profiler — samma uppgift på två ställen, som förr
  // eller senare blir två olika sanningar.
  const orgNumberOwner = new Map<string, string>();

  for (const company of existing) {
    const normalized = normalizeOrgNumber(company.orgNumber);

    if (normalized && !orgNumberOwner.has(normalized)) {
      orgNumberOwner.set(normalized, company.name);
    }
  }

  const seenInFile = new Set<string>();
  const seenOrgNumbers = new Map<string, number>();

  const dataRows = hasHeaderRow ? rows.slice(1) : rows;
  const lineOffset = hasHeaderRow ? 2 : 1;

  const result: ImportRow[] = dataRows.map((row, index) => {
    const raw = row[columnIndex] ?? "";
    const name = cleanImportedName(raw);
    const lineNumber = index + lineOffset;

    const decide = (): { status: ImportRowStatus; reason: string } => {
      if (name.length === 0) {
        return { status: "empty", reason: REASONS.empty };
      }

      const nonCompany = classifyNonCompanyValue(name);

      if (nonCompany) {
        return {
          status: "implausible",
          reason: NON_COMPANY_REASONS[nonCompany],
        };
      }

      const key = companyMatchKey(name);

      if (existingByKey.has(key)) {
        return { status: "already-watched", reason: REASONS["already-watched"] };
      }

      if (seenInFile.has(key)) {
        return {
          status: "duplicate-in-file",
          reason: REASONS["duplicate-in-file"],
        };
      }

      seenInFile.add(key);
      return { status: "ok", reason: REASONS.ok };
    };

    const { status, reason } = decide();

    const { orgNumber, orgNumberNote } = decideOrgNumber({
      raw: orgNumberColumnIndex === null ? "" : (row[orgNumberColumnIndex] ?? ""),
      name,
      status,
      lineNumber,
      existingByKey,
      orgNumberOwner,
      seenOrgNumbers,
    });

    return { lineNumber, raw, name, status, reason, orgNumber, orgNumberNote };
  });

  const counts: Record<ImportRowStatus, number> = {
    ok: 0,
    empty: 0,
    implausible: 0,
    "duplicate-in-file": 0,
    "already-watched": 0,
  };

  for (const row of result) {
    counts[row.status] += 1;
  }

  return {
    rows: result,
    importable: result.filter((row) => row.status === "ok"),
    backfill: result.filter(
      (row) =>
        row.status === "already-watched" &&
        row.orgNumber !== null &&
        existingByKey.get(companyMatchKey(row.name)) === null,
    ),
    counts,
    orgNumberCount: result.filter((row) => row.orgNumber !== null).length,
  };
}

/**
 * Numret på raden, och vad som hände med det.
 *
 * Returnerar aldrig något som ändrar radens status. Ett nummer som inte går
 * att använda blir `null` med ett skäl bredvid; bolaget importeras ändå, och
 * numret kan fyllas i för hand efteråt via väljaren på bolagssidan.
 */
function decideOrgNumber(input: {
  raw: string;
  name: string;
  status: ImportRowStatus;
  lineNumber: number;
  existingByKey: ReadonlyMap<string, string | null>;
  orgNumberOwner: ReadonlyMap<string, string>;
  seenOrgNumbers: Map<string, number>;
}): { orgNumber: string | null; orgNumberNote: string | null } {
  const {
    raw,
    name,
    status,
    lineNumber,
    existingByKey,
    orgNumberOwner,
    seenOrgNumbers,
  } = input;

  const text = raw.trim();

  if (text.length === 0 || status === "empty") {
    return { orgNumber: null, orgNumberNote: null };
  }

  const orgNumber = normalizeOrgNumber(text);

  if (orgNumber === null) {
    return {
      orgNumber: null,
      orgNumberNote:
        "Numret i filen går inte att läsa som ett svenskt organisationsnummer — bolaget läggs till utan det.",
    };
  }

  const key = companyMatchKey(name);
  const owner = orgNumberOwner.get(orgNumber);

  // Numret sitter redan på ett *annat* bolag i portföljen. Att flytta det hade
  // gjort två bevakningar av samma bolag, eller pekat om en bevakning som
  // fungerar — inget av det är rimligt att göra tyst i en massimport.
  if (owner !== undefined && companyMatchKey(owner) !== key) {
    return {
      orgNumber: null,
      orgNumberNote: `Organisationsnumret används redan av bolaget ${owner}.`,
    };
  }

  const first = seenOrgNumbers.get(orgNumber);

  if (first !== undefined) {
    return {
      orgNumber: null,
      orgNumberNote: `Samma organisationsnummer står på rad ${first} — numret används där.`,
    };
  }

  seenOrgNumbers.set(orgNumber, lineNumber);

  if (status === "already-watched") {
    const current = existingByKey.get(key);

    return current === null
      ? {
          orgNumber,
          orgNumberNote: "Bevakas redan — organisationsnumret fylls i.",
        }
      : { orgNumber: null, orgNumberNote: "Bevakas redan, med nummer." };
  }

  return { orgNumber, orgNumberNote: null };
}

/**
 * Gissar vilken kolumn som innehåller bolagsnamnet.
 *
 * Bara en gissning — användaren måste kunna peka ut kolumnen,
 * eftersom filer från CRM sällan har en kolumn som heter "Företagsnamn". Men
 * en förvald kolumn som oftast stämmer är skillnaden mellan ett formulär och
 * ett arbetsmoment.
 */
export function guessNameColumn(headerRow: readonly string[]): number {
  // Kvar som tunn omslagning: noll är svaret när rubriken inte säger något, och
  // den som frågar efter en kolumn behöver ett tal. Själva listan med rubrikord
  // bor i `sheetShape.ts`, tillsammans med den strängare varianten som avgör om
  // rad 1 alls är en rubrik.
  return headerHintColumn(headerRow) ?? 0;
}
