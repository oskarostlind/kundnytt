/**
 * Texterna som beskriver vad morgonmejlet innehåller.
 *
 * Egen modul, skild från både mejlmallen och `EmailService`, av två skäl. Dels
 * ska ämnesraden och rubriken i mejlet aldrig kunna säga olika saker — de
 * räknar nu på samma funktioner. Dels är det här den enda delen av mejlet som
 * kan bli *osann*, och osanna påståenden ska gå att testa utan att rendera
 * React eller ringa en mejlleverantör.
 */
import { buildProcurementCountLabel } from "@/lib/email/procurementCopy";

export interface NamedItem {
  companyName: string;
}

/**
 * Antal bolag bakgrunden gäller, inte antal poster.
 *
 * "Bakgrund för 12 bolag" säger något en account manager kan handla på.
 * "37 träffar" säger bara att mejlet är långt.
 */
export function countBackgroundCompanies(
  items: readonly NamedItem[],
  jobAds: readonly NamedItem[],
): number {
  return new Set([...items, ...jobAds].map((entry) => entry.companyName)).size;
}

export function buildArticleCountLabel(count: number): string {
  return count === 1 ? "1 ny artikel" : `${count} nya artiklar`;
}

export function buildJobCountLabel(count: number): string {
  return count === 1 ? "1 ny jobbannons" : `${count} nya jobbannonser`;
}

/**
 * Rubrikraden i mejlet — och därmed också preheadern, den grå textsnutten
 * bredvid ämnesraden i inkorgen.
 *
 * Ett mejl som bara bär bakgrund får inte påstå "0 nya artiklar hittades under
 * nattens sökning". Det är både osant och nedslående, när sanningen är att ett
 * antal nya bolag just fick sin historik genomsökt.
 */
export function buildSummaryLine(
  newsCount: number,
  backgroundCompanies: number,
  jobCount = 0,
  procurementCount = 0,
): string {
  const backgroundTail =
    backgroundCompanies === 0
      ? ""
      : backgroundCompanies === 1
        ? " Dessutom bakgrund för 1 nytt bolag."
        : ` Dessutom bakgrund för ${backgroundCompanies} nya bolag.`;

  if (
    newsCount === 0 &&
    jobCount === 0 &&
    procurementCount === 0 &&
    backgroundCompanies > 0
  ) {
    return backgroundCompanies === 1
      ? "Bakgrund för 1 nytt bolag i bevakningen."
      : `Bakgrund för ${backgroundCompanies} nya bolag i bevakningen.`;
  }

  const parts: string[] = [];

  if (newsCount > 0 || (jobCount === 0 && procurementCount === 0)) {
    parts.push(buildArticleCountLabel(newsCount));
  }

  if (jobCount > 0) {
    parts.push(buildJobCountLabel(jobCount));
  }

  if (procurementCount > 0) {
    parts.push(buildProcurementCountLabel(procurementCount));
  }

  const joined =
    parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} och ${parts[parts.length - 1]}`
      : parts[0];

  return `${joined} hittades under nattens sökning.${backgroundTail}`;
}

/**
 * Ämnesraden avgör om mejlet öppnas. Den ska därför säga vad som faktiskt
 * finns i det — inte "sammanfattning" när det bara är en jobbannons.
 */
export function buildMorningSubject(
  newsCount: number,
  jobCount: number,
  backgroundCompanies = 0,
  procurementCount = 0,
): string {
  const parts: string[] = [];

  if (newsCount > 0) {
    parts.push(buildArticleCountLabel(newsCount));
  }

  if (jobCount > 0) {
    parts.push(buildJobCountLabel(jobCount));
  }

  if (procurementCount > 0) {
    parts.push(buildProcurementCountLabel(procurementCount));
  }

  if (backgroundCompanies > 0) {
    parts.push(
      backgroundCompanies === 1
        ? "bakgrund för 1 nytt bolag"
        : `bakgrund för ${backgroundCompanies} nya bolag`,
    );
  }

  return `Morgonsammanfattning – ${parts.join(", ")}`;
}
