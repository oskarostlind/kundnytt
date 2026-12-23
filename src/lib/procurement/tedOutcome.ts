import { isSameOrgNumber, type NormalizedOrgNumber } from "@/lib/procurement/orgNumber";
import type { RawTedNotice } from "@/lib/procurement/tedNotice";

/**
 * Vann bolaget, eller lade det bara anbud?
 *
 * ## Regeln
 *
 *  1. Hitta bolaget bland anbudsgivarna på organisationsnummer.
 *  2. Ta namnet på samma plats i namnlistan.
 *  3. **WON** om namnet (normaliserat) står i `winner-name`.
 *  4. **LOST** om det inte gör det och notisen har minst en tilldelad del
 *     (`winner-selection-status` = `selec-w`).
 *  5. Annars **UNKNOWN**: listorna går inte att para ihop, bolaget finns inte
 *     bland anbudsgivarna, samma namn förekommer två gånger, eller ingen del
 *     tilldelades (avbruten upphandling).
 *
 * `winner-listed` prövades också — den ser ut att vara en direkt flagga per
 * anbudsgivare — men var parallell med anbudsgivarlistan i bara 74 av 240
 * notiser och sade emot `winner-name` i sex av dem. Den används inte.
 *
 * Hellre UNKNOWN än en gissning: en upphandling vi felaktigt säger att kunden
 * vann är värre än en vi inte visar.
 *
 * Ren modul utan IO.
 */

export type TedOutcome = "WON" | "LOST" | "UNKNOWN";

export interface TedOutcomeFields {
  "winner-name"?: Record<string, string[]> | string[];
  "winner-selection-status"?: string[];
  "organisation-identifier-tenderer"?: string[];
  "organisation-name-tenderer"?: Record<string, string[]> | string[];
}

/**
 * Namnlistan på ett språk. Namnen är egennamn och samma på alla språk, men
 * TED kan leverera dem under flera språkkoder — vi tar svenska, annars
 * engelska, annars den första som finns, och blandar aldrig två listor
 * (då går positionerna inte längre att lita på).
 */
function nameList(value: Record<string, string[]> | string[] | undefined): string[] {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value;
  }

  return value.swe ?? value.eng ?? Object.values(value)[0] ?? [];
}

export function normalizeTenderName(name: string): string {
  return name
    .toLocaleLowerCase("sv")
    .replace(/\b(aktiebolag|ab|publ|hb|kb)\b/gu, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function classifyTedOutcome(
  notice: TedOutcomeFields | RawTedNotice,
  orgNumber: NormalizedOrgNumber,
): TedOutcome {
  const fields = notice as TedOutcomeFields;
  const ids = fields["organisation-identifier-tenderer"] ?? [];
  const names = nameList(fields["organisation-name-tenderer"]);

  if (ids.length === 0 || ids.length !== names.length) {
    return "UNKNOWN";
  }

  const index = ids.findIndex((id) => isSameOrgNumber(id, orgNumber));

  if (index === -1) {
    return "UNKNOWN";
  }

  const ownName = normalizeTenderName(names[index]);

  if (!ownName) {
    return "UNKNOWN";
  }

  // Två anbudsgivare med samma namn men olika nummer: namnet kan inte
  // avgöra vem av dem som vann.
  const sameName = names.filter((name) => normalizeTenderName(name) === ownName);

  if (sameName.length > 1) {
    return "UNKNOWN";
  }

  const winners = new Set(nameList(fields["winner-name"]).map(normalizeTenderName));

  if (winners.has(ownName)) {
    return "WON";
  }

  const anyAwarded = (fields["winner-selection-status"] ?? []).includes("selec-w");

  return anyAwarded ? "LOST" : "UNKNOWN";
}
