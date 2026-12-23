import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { isMutedUrl } from "@/lib/news/reportPolicy";
import {
  classifyNewsSignals,
  SIGNAL_DEFINITIONS,
  type SignalKey,
} from "@/lib/signals/classify";
import {
  isActiveJobAd,
  isRecentNews,
  isRecentProcurement,
  NEWS_WINDOW_DAYS,
  procurementLine,
  type ProcurementOutcomeValue,
} from "@/lib/signals/definitions";

/**
 * Signalkortens innehåll — det som händer hos användarens bolag, grupperat
 * efter vad en säljare gör med det. Ren funktion; frågan bor i `queries.ts`.
 *
 *  - **Nyheter klassas bara om de är säkra träffar** (`deriveConfident`) och
 *    inte kommer från en tystad källa — samma urval som mejlet och flödet
 *    under korten. Förut räknades även osäkra träffar, och ett kort kunde då
 *    lyfta en artikel som flödet själv inte visade.
 *  - **"Upphandlingar" kommer bara ur TED**, med utfallet per rad (vann,
 *    förlorade, eller neutralt när det är okänt — se `procurementLine`).
 *    Förut kunde en nyhet med ordet "upphandling" hamna där, men en rubrik
 *    om en upphandling säger inte att bolaget var med i den.
 */

export interface SignalHit {
  companyId: string;
  companyName: string;
  /** Raden under bolagsnamnet. */
  headline: string;
  /** Bara upphandlingar: vann/förlorade/okänt, null för äldre rader. */
  outcome?: ProcurementOutcomeValue | null;
  /** Bara upphandlingar: "Vann hos X" e.d., visas före rubriken. */
  lead?: string | null;
  date: Date | null;
  /** När den nyaste posten sparades hos oss — "hittade vi något nyss?". */
  foundAt: Date;
  /** Fler träffar i samma grupp för samma bolag, utöver den som visas. */
  extraCount: number;
}

export interface SignalGroup {
  key: SignalKey;
  title: string;
  description: string;
  /** Varningssignal — visas avskilt, inte bland köpsignalerna. */
  warning: boolean;
  hits: SignalHit[];
}

export interface PortfolioSignalsView {
  /** Bara grupper med träffar, i definitionsordningen. */
  groups: SignalGroup[];
  /** Hur många bolag som har minst en signal. */
  companiesWithSignals: number;
  newsWindowDays: number;
}

export interface SignalNewsInput {
  companyId: string;
  companyName: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface SignalNoticeInput {
  companyId: string;
  companyName: string;
  title: string;
  buyerName: string | null;
  outcome: ProcurementOutcomeValue | null;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface SignalJobAdInput {
  companyId: string;
  companyName: string;
  headline: string;
  occupation: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  deadline: Date | null;
}

interface RawHit {
  companyId: string;
  companyName: string;
  headline: string;
  outcome?: ProcurementOutcomeValue | null;
  lead?: string | null;
  date: Date | null;
  foundAt: Date;
}

/** Nyaste per bolag vinner; resten blir "+N till" på samma rad. */
function dedupePerCompany(hits: RawHit[]): SignalHit[] {
  const byCompany = new Map<
    string,
    { hit: RawHit; count: number; foundAt: Date }
  >();

  for (const hit of hits) {
    const existing = byCompany.get(hit.companyId);

    if (!existing) {
      byCompany.set(hit.companyId, { hit, count: 1, foundAt: hit.foundAt });
      continue;
    }

    existing.count += 1;

    if (hit.foundAt.getTime() > existing.foundAt.getTime()) {
      existing.foundAt = hit.foundAt;
    }

    if ((hit.date?.getTime() ?? 0) > (existing.hit.date?.getTime() ?? 0)) {
      existing.hit = hit;
    }
  }

  return [...byCompany.values()]
    .map(({ hit, count, foundAt }) => ({
      ...hit,
      foundAt,
      extraCount: count - 1,
    }))
    .sort(
      (a, b) =>
        (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0) ||
        a.companyName.localeCompare(b.companyName, "sv"),
    );
}

export function buildPortfolioSignals(input: {
  news: readonly SignalNewsInput[];
  notices: readonly SignalNoticeInput[];
  jobAds: readonly SignalJobAdInput[];
  mutedDomains: ReadonlySet<string>;
  now: Date;
}): PortfolioSignalsView {
  const rawByKey = new Map<SignalKey, RawHit[]>(
    SIGNAL_DEFINITIONS.map((definition) => [definition.key, []]),
  );

  for (const item of input.news) {
    if (
      !isRecentNews(item, input.now) ||
      isMutedUrl(item.url, input.mutedDomains) ||
      !deriveConfident(item, item.companyName)
    ) {
      continue;
    }

    for (const key of classifyNewsSignals(item.title, item.snippet)) {
      if (key === "upphandling") {
        continue;
      }

      rawByKey.get(key)?.push({
        companyId: item.companyId,
        companyName: item.companyName,
        headline: item.title,
        date: item.publishedAt ?? item.createdAt,
        foundAt: item.createdAt,
      });
    }
  }

  for (const notice of input.notices) {
    if (!isRecentProcurement(notice, input.now)) {
      continue;
    }

    const line = procurementLine(notice.outcome, notice.buyerName, notice.title);

    rawByKey.get("upphandling")?.push({
      companyId: notice.companyId,
      companyName: notice.companyName,
      headline: line.title,
      lead: line.lead,
      outcome: notice.outcome,
      date: notice.publishedAt ?? notice.createdAt,
      foundAt: notice.createdAt,
    });
  }

  for (const ad of input.jobAds) {
    if (!isActiveJobAd(ad, input.now)) {
      continue;
    }

    rawByKey.get("rekryterar")?.push({
      companyId: ad.companyId,
      companyName: ad.companyName,
      headline: ad.occupation ? `${ad.occupation} — ${ad.headline}` : ad.headline,
      date: ad.publishedAt ?? ad.createdAt,
      foundAt: ad.createdAt,
    });
  }

  const groups = SIGNAL_DEFINITIONS.map((definition) => ({
    key: definition.key,
    title: definition.title,
    description: definition.description,
    warning: definition.warning ?? false,
    hits: dedupePerCompany(rawByKey.get(definition.key) ?? []),
  })).filter((group) => group.hits.length > 0);

  const companiesWithSignals = new Set(
    groups.flatMap((group) => group.hits.map((hit) => hit.companyId)),
  ).size;

  return { groups, companiesWithSignals, newsWindowDays: NEWS_WINDOW_DAYS };
}
