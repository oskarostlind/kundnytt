/**
 * Filtren på Mina bolag — tolkning av adressen, alternativen i menyerna och
 * själva urvalet.
 *
 * Ren modul utan IO, så att reglerna går att testa och så att server och
 * klient läser adressen likadant. Filtren kombineras med OCH: varje aktivt
 * filter smalnar av listan.
 *
 * **Bolag som saknar kommun eller län ska gå att hitta.** Berikningen når
 * inte alla bolag (utan org.nr finns ingen SCB-data), och en meny som bara
 * listar kända kommuner gör de bolagen osynliga för den som filtrerar. Därför
 * har varje meny ett "Saknas"-alternativ när minst ett bolag saknar värdet.
 */

/** Värdet i adressen för "uppgiften saknas". */
export const MISSING = "saknas";

export const SHOW_ONLY_KEYS = [
  "nyheter",
  "rekryterar",
  "vunnit",
  "forlorat",
  "upphandling",
] as const;
export type ShowOnlyKey = (typeof SHOW_ONLY_KEYS)[number];

export const SHOW_ONLY_LABELS: Record<ShowOnlyKey, string> = {
  nyheter: "Nyheter senaste 14 dagarna",
  rekryterar: "Rekryterar nu",
  vunnit: "Vunnit upphandling",
  forlorat: "Förlorat upphandling",
  // Alla upphandlingar, oavsett utfall — de äldre raderna utan klassat
  // utfall (NULL) matchar varken vunnit eller förlorat, och skulle annars
  // inte gå att filtrera fram alls.
  upphandling: "Upphandling",
};

export interface CompanyFilterRow {
  name: string;
  orgNumber: string | null;
  municipality: string | null;
  county: string | null;
  /** Bransch i klartext (SCB/Bolagsverkets SNI-text), aldrig bara en kod. */
  industry: string | null;
  /** Ort ur bolagets säte eller adress, om den skiljer sig från kommunen. */
  place: string | null;
  flags: Record<ShowOnlyKey, boolean>;
}

export interface CompanyFilters {
  q: string;
  kommun: string | null;
  lan: string | null;
  bransch: string | null;
  visa: ShowOnlyKey[];
}

export const EMPTY_FILTERS: CompanyFilters = {
  q: "",
  kommun: null,
  lan: null,
  bransch: null,
  visa: [],
};

type ParamSource =
  | URLSearchParams
  | { get(name: string): string | null }
  | Record<string, string | string[] | undefined>;

function read(params: ParamSource, key: string): string | null {
  if (typeof (params as URLSearchParams).get === "function") {
    return (params as URLSearchParams).get(key);
  }

  const value = (params as Record<string, string | string[] | undefined>)[key];

  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

function nonEmpty(value: string | null): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

/** Läser filtren ur adressen. Okända "visa"-värden ignoreras tyst. */
export function parseCompanyFilters(params: ParamSource): CompanyFilters {
  const visa = (read(params, "visa") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part): part is ShowOnlyKey =>
      (SHOW_ONLY_KEYS as readonly string[]).includes(part),
    );

  return {
    q: read(params, "q")?.trim() ?? "",
    kommun: nonEmpty(read(params, "kommun")),
    lan: nonEmpty(read(params, "lan")),
    bransch: nonEmpty(read(params, "bransch")),
    // Ordningen i adressen följer definitionen, så att samma urval alltid
    // ger samma adress.
    visa: SHOW_ONLY_KEYS.filter((key) => visa.includes(key)),
  };
}

/** Filtren som söksträng (utan "?"). Tomma filter skrivs inte ut. */
export function serializeCompanyFilters(filters: CompanyFilters): string {
  const params = new URLSearchParams();

  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.kommun) params.set("kommun", filters.kommun);
  if (filters.lan) params.set("lan", filters.lan);
  if (filters.bransch) params.set("bransch", filters.bransch);
  if (filters.visa.length > 0) params.set("visa", filters.visa.join(","));

  return params.toString();
}

export function hasActiveFilters(filters: CompanyFilters): boolean {
  return (
    filters.q.trim().length > 0 ||
    filters.kommun !== null ||
    filters.lan !== null ||
    filters.bransch !== null ||
    filters.visa.length > 0
  );
}

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

/**
 * Alternativen för en meny: bara värden som finns bland bolagen, med antal,
 * A–Ö på svenska, och "Saknas" sist. Tom lista när inget bolag har värdet —
 * då visas inte menyn alls.
 */
function optionsFor(values: (string | null)[]): FilterOption[] {
  const counts = new Map<string, number>();
  let missing = 0;

  for (const value of values) {
    const trimmed = value?.trim();

    if (!trimmed) {
      missing += 1;
      continue;
    }

    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
  }

  if (counts.size === 0) {
    return [];
  }

  const options = [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "sv"))
    .map(([value, count]) => ({ value, label: value, count }));

  if (missing > 0) {
    options.push({ value: MISSING, label: "Saknas", count: missing });
  }

  return options;
}

export interface CompanyFilterOptions {
  kommuner: FilterOption[];
  lan: FilterOption[];
  branscher: FilterOption[];
  visa: Record<ShowOnlyKey, number>;
}

export function buildFilterOptions(
  rows: readonly CompanyFilterRow[],
): CompanyFilterOptions {
  return {
    kommuner: optionsFor(rows.map((row) => row.municipality)),
    lan: optionsFor(rows.map((row) => row.county)),
    branscher: optionsFor(rows.map((row) => row.industry)),
    visa: {
      nyheter: rows.filter((row) => row.flags.nyheter).length,
      rekryterar: rows.filter((row) => row.flags.rekryterar).length,
      upphandling: rows.filter((row) => row.flags.upphandling).length,
      vunnit: rows.filter((row) => row.flags.vunnit).length,
      forlorat: rows.filter((row) => row.flags.forlorat).length,
    },
  };
}

function matchesSelect(value: string | null, wanted: string | null): boolean {
  if (wanted === null) {
    return true;
  }

  const trimmed = value?.trim() || null;

  return wanted === MISSING ? trimmed === null : trimmed === wanted;
}

/**
 * Fritexten matchar namn, ort/kommun/län — och org.nr på siffrorna, så att
 * "556000-9994" träffar oavsett hur numret skrevs.
 */
function matchesText(row: CompanyFilterRow, q: string): boolean {
  const query = q.trim().toLocaleLowerCase("sv");

  if (!query) {
    return true;
  }

  const haystack = [row.name, row.municipality, row.county, row.place]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("sv");

  if (haystack.includes(query)) {
    return true;
  }

  const digits = query.replace(/\D/g, "");

  return (
    digits.length > 0 &&
    // Bara när frågan i huvudsak är ett nummer — annars träffar "Bygg 2" alla
    // org.nr med en tvåa.
    digits.length >= query.replace(/[\s-]/g, "").length &&
    row.orgNumber !== null &&
    row.orgNumber.includes(digits)
  );
}

export function filterCompanies<T extends CompanyFilterRow>(
  rows: readonly T[],
  filters: CompanyFilters,
): T[] {
  return rows.filter(
    (row) =>
      matchesText(row, filters.q) &&
      matchesSelect(row.municipality, filters.kommun) &&
      matchesSelect(row.county, filters.lan) &&
      matchesSelect(row.industry, filters.bransch) &&
      filters.visa.every((key) => row.flags[key]),
  );
}
