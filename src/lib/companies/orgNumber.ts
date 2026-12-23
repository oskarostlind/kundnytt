import { enrichCompany } from "@/lib/enrichment/enrichCompany";
import { normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import { prisma } from "@/lib/prisma";

/**
 * Att sätta ett organisationsnummer för hand.
 *
 * **Egen modul, inte i `orgNumberActions.ts`.** En fil med `"use server"`
 * exporterar *varje* funktion som en serveråtgärd — alltså som en publik
 * HTTP-slutpunkt. Låg den här funktionen där hade den gått att anropa utan
 * ägarkontroll, och då spelar det ingen roll hur noga åtgärden bredvid
 * kontrollerar. Skrivningen bor därför utanför, och den enda vägen in går
 * genom åtgärden som först frågar vem som ringer.
 *
 * Att den ligger utanför gör den dessutom testbar: den går att anropa direkt
 * i ett test, vilket en serveråtgärd inte gör (den kräver en request-kontext
 * med kakor).
 */

export type SetOrgNumberOutcome =
  | { ok: true; orgNumber: string }
  | { ok: false; reason: "invalid" | "failed" };

/**
 * Tolkar det användaren skrev eller klickade på.
 *
 * `normalizeOrgNumber` gör grovjobbet: den plockar ut tio siffror, accepterar
 * bindestreck och sekelprefix, och Luhn-kontrollerar. Ett nummer som inte går
 * igenom den är inte ett svenskt organisationsnummer, och ska avvisas här —
 * inte skrivas ned och upptäckas som tystnad hos Bolagsverket i morgon.
 */
export function parseOrgNumberInput(raw: string): string | null {
  return normalizeOrgNumber(raw);
}

/**
 * Skriver numret och berikar direkt.
 *
 * Berikningen körs synkront med flit. Den som just pekat ut rätt bolag ska se
 * faktarutan fyllas, inte en tom ruta med ett löfte om nattkörningen — och
 * `enrichCompany` läser numret vi nyss skrev, så kedjan Bolagsverket → SCB →
 * TED går igång på en gång.
 *
 * `orgNumberSource` sätts till `"manual"`. Spårbarhet, inte logik: den dagen
 * ett nummer visar sig vara fel vill man veta om det gissades fram ur en
 * jobbannons, matchades hos SCB, eller pekades ut av en människa.
 *
 * Ett befintligt nummer får skrivas över. Det är hela "byt bolag"-fallet: den
 * vanligaste orsaken till att någon öppnar väljaren är att numret redan är
 * satt och pekar på fel bolag.
 */
export async function applyOrgNumber(
  companyId: string,
  rawOrgNumber: string,
): Promise<SetOrgNumberOutcome> {
  const orgNumber = parseOrgNumberInput(rawOrgNumber);

  if (!orgNumber) {
    return { ok: false, reason: "invalid" };
  }

  try {
    await prisma.companyProfile.upsert({
      where: { companyId },
      create: { companyId, orgNumber, orgNumberSource: "manual" },
      update: { orgNumber, orgNumberSource: "manual" },
    });

    await enrichCompany(companyId);

    return { ok: true, orgNumber };
  } catch (error) {
    console.error(
      `applyOrgNumber: ${companyId} misslyckades:`,
      error instanceof Error ? error.message : String(error),
    );

    return { ok: false, reason: "failed" };
  }
}
