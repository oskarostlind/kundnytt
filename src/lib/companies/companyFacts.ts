import { formatOrgNumber, normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import {
  isActiveJobAd,
  type ProcurementOutcomeValue,
} from "@/lib/signals/definitions";

/**
 * Bolagssidans underlag — vad som är "senaste", vad som är äldre, och vad
 * "Läget just nu" kan säga med siffror. Ren modul utan IO.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Antal anställda ur SCB:s storleksklass, men inte när klassen bara säger
 * att uppgiften saknas eller att bolaget inte har några — det är inget
 * samtalsunderlag.
 */
export function meningsfullaAnstallda(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const text = value.trim().toLocaleLowerCase("sv");

  if (/^0\b|^0 anst|okänd|uppgift saknas|^inga\b/.test(text)) {
    return null;
  }

  return value.trim();
}

/**
 * Sökningar som hjälper inför ett samtal, byggda enbart av namn och org.nr.
 * Vanliga länkar i ny flik — ingen hämtning, ingen skrapning: det är samma
 * sökning användaren annars skrivit in själv.
 */
export function lookupLinks(
  name: string,
  orgNumber: string | null,
): { label: string; href: string }[] {
  const normalized = normalizeOrgNumber(orgNumber);
  const allabolagQuery = normalized ? formatOrgNumber(normalized) : name;

  return [
    {
      label: "Allabolag",
      href: `https://www.allabolag.se/what/${encodeURIComponent(allabolagQuery)}`,
    },
    {
      label: "LinkedIn",
      href: `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(name)}`,
    },
    {
      label: "Google",
      href: `https://www.google.com/search?q=${encodeURIComponent(`"${name}"`)}`,
    },
  ];
}

function dateOf(item: { publishedAt: Date | null; createdAt?: Date }): Date | null {
  return item.publishedAt ?? item.createdAt ?? null;
}

/** Delar en lista i "senaste" och "äldre" på datum; datumlösa räknas som äldre. */
export function splitByAge<T extends { publishedAt: Date | null; createdAt?: Date }>(
  items: readonly T[],
  now: Date,
  days: number,
): { recent: T[]; older: T[] } {
  const since = now.getTime() - days * DAY_MS;
  const recent: T[] = [];
  const older: T[] = [];

  for (const item of items) {
    const date = dateOf(item);

    (date !== null && date.getTime() >= since ? recent : older).push(item);
  }

  return { recent, older };
}

export interface CompanyStatus {
  /** Senaste säkra nyheten, eller null när inget finns det senaste året. */
  latestNews: Date | null;
  activeJobAds: number;
  expiredJobAds: number;
  procurement: { won: number; lost: number; other: number } | null;
  employees: string | null;
}

/**
 * "Läget just nu" — siffror, inga omdömen. Upphandlingarna räknas för
 * samma halvår som sektionen visar; okända och äldre rader (NULL) räknas
 * för sig och aldrig som vunna.
 */
export function buildCompanyStatus(input: {
  recentNews: readonly { publishedAt: Date | null; createdAt: Date }[];
  jobAds: readonly { deadline: Date | null; publishedAt: Date | null }[];
  recentProcurements: readonly { outcome: ProcurementOutcomeValue | null }[];
  employeeSizeClass: string | null | undefined;
  now: Date;
}): CompanyStatus {
  const latest = input.recentNews
    .map((item) => dateOf(item))
    .filter((date): date is Date => date !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const active = input.jobAds.filter((ad) => isActiveJobAd(ad, input.now)).length;

  return {
    latestNews: latest ?? null,
    activeJobAds: active,
    expiredJobAds: input.jobAds.length - active,
    procurement:
      input.recentProcurements.length === 0
        ? null
        : {
            won: input.recentProcurements.filter((row) => row.outcome === "WON").length,
            lost: input.recentProcurements.filter((row) => row.outcome === "LOST").length,
            other: input.recentProcurements.filter(
              (row) => row.outcome !== "WON" && row.outcome !== "LOST",
            ).length,
          },
    employees: meningsfullaAnstallda(input.employeeSizeClass),
  };
}
