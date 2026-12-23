import type { MorningSummaryNewsItem } from "@/emails/MorningSummaryEmail";
import { groupDuplicateNews } from "@/lib/news/groupDuplicates";
import { isAggregatorUrl, hostOf, sourceLabelFor } from "@/lib/news/newsSource";

/**
 * Mejlets nyhetsrader, med samma ihopslagning av dubbletter som Start och
 * bolagssidan.
 *
 * **Bara rendering.** Körs i `EmailService` på listan leveransen redan
 * byggt — vilka artiklar som ingår, hur `Delivery`-raden räknas och vilket
 * fönster den täcker är avgjort innan den här funktionen ser något. Två
 * rader som slås ihop här är fortfarande två levererade artiklar; de står
 * bara på samma rad, med den andra som "+ 1 källa till".
 *
 * Leveransens egen klustring (`clusterByEvent`) har redan kört och satt
 * `alsoCount`/`otherSources` på sina rader. De följer med in i gruppen, så
 * att räkningen "+ N källor till" blir summan av båda.
 */
export function mergeDuplicateEmailNews(
  items: readonly MorningSummaryNewsItem[],
): MorningSummaryNewsItem[] {
  const groups = groupDuplicateNews(
    items.map((item) => ({
      ...item,
      // Rader utan bolags-id (äldre anropare) grupperas på namnet — samma
      // namn i samma mejl är samma bevakning.
      companyId: item.companyId ?? `namn:${item.companyName}`,
    })),
  );

  const byId = new Map(items.map((item) => [item.id, item]));
  const position = new Map(items.map((item, index) => [item.id, index]));

  // Leveransens ordning (nyast först) behålls: gruppen står där dess
  // första medlem stod i listan, inte där `groupDuplicateNews` sorterar den.
  const firstPosition = (ids: string[]) =>
    Math.min(...ids.map((id) => position.get(id) ?? Number.MAX_SAFE_INTEGER));

  const merged = groups.map(({ lead, others }) => {
    const original = byId.get(lead.id)!;
    const at = firstPosition([lead.id, ...others.map((other) => other.id)]);

    if (others.length === 0) {
      return { at, item: original };
    }

    const members = others.map((other) => byId.get(other.id)!);
    const otherSources = [
      ...(original.otherSources ?? []),
      ...members.flatMap((member) => [
        { url: member.url, label: sourceLabelFor(member) },
        ...(member.otherSources ?? []),
      ]),
    ];
    const alsoCount =
      (original.alsoCount ?? 0) +
      members.reduce((sum, member) => sum + 1 + (member.alsoCount ?? 0), 0);
    const moreFromCompanyCount = Math.max(
      original.moreFromCompanyCount ?? 0,
      ...members.map((member) => member.moreFromCompanyCount ?? 0),
    );

    return {
      at,
      item: {
        ...original,
        alsoCount,
        otherSources,
        ...(moreFromCompanyCount > 0 ? { moreFromCompanyCount } : {}),
      },
    };
  });

  return merged.sort((a, b) => a.at - b.at).map(({ item }) => item);
}

/**
 * Länktexten för en extra källa: publicisten när den är känd, annars
 * domänen — men aldrig en aggregator som news.google.com (se `newsSource.ts`).
 */
export function sourceLabel(source: { url: string; label?: string | null }): string {
  if (source.label) {
    return source.label;
  }

  return isAggregatorUrl(source.url) ? "annan källa" : (hostOf(source.url) ?? "annan källa");
}

/**
 * Länken till bolagets sida i appen, eller null när den inte går att bygga.
 * Ett mejl utan adress till tjänsten ska hellre sakna länken än peka fel.
 */
export function companyPageUrl(
  appBaseUrl: string | null | undefined,
  companyId: string | null | undefined,
): string | null {
  if (!appBaseUrl || !companyId) {
    return null;
  }

  return `${appBaseUrl.replace(/\/+$/, "")}/dashboard/companies/${encodeURIComponent(companyId)}`;
}

export function dashboardUrl(appBaseUrl: string | null | undefined): string | null {
  return appBaseUrl ? `${appBaseUrl.replace(/\/+$/, "")}/dashboard` : null;
}
