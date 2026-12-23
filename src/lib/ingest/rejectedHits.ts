import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { sourceDomainOf } from "@/lib/news/reportPolicy";

/**
 * Avvisade träffar som rader i `RejectedHit` — urval, tak och normalisering.
 *
 * Ren modul utan Prisma, så att besluten — vilka 50 som sparas när det finns
 * 300, hur långa fälten får vara — är testade och inte gömda i en skrivning.
 */

export const DEFAULT_REJECTED_HIT_RETENTION_DAYS = 30;

/**
 * Tak per subjekt och körning.
 */
export const REJECTED_HITS_PER_SUBJECT = 50;

const MAX_TITLE_LENGTH = 500;
const MAX_URL_LENGTH = 2_000;
const MAX_REASON_LENGTH = 100;

const MS_PER_DAY = 86_400_000;

export function resolveRejectedHitRetentionDays(
  raw: string | undefined = process.env.REJECTED_HIT_RETENTION_DAYS,
): number {
  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_REJECTED_HIT_RETENTION_DAYS;
}

/** Äldsta `createdAt` som får finnas kvar efter städningen. */
export function rejectedHitCutoff(
  now: Date,
  retentionDays: number = resolveRejectedHitRetentionDays(),
): Date {
  return new Date(now.getTime() - retentionDays * MS_PER_DAY);
}

/** Avvisningen som `filterAndRankHits` lämnar den. */
export interface RejectedDecision {
  url: string;
  title: string;
  reason: string;
}

/** En rad redo för `prisma.rejectedHit.createMany`. */
export interface RejectedHitRow {
  subjectKey: string;
  companyName: string;
  url: string;
  title: string;
  reason: string;
  sourceDomain: string | null;
}

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();

  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

/**
 * Väljer och formar raderna för ett subjekt.
 *
 * **Turordning per orsak, inte de första femtio.** Avvisningarna kommer i
 * källornas ordning, och en enda högljudd orsak — typiskt `off-topic-sport`
 * för en idrottsförening med samma namn — hade annars fyllt hela taket och
 * gömt de tre `foreign-market`-avvisningar som är de intressanta att granska.
 * Turordningen ger varje orsak plats innan någon får en andra.
 *
 * Samma adress två gånger blir en rad; den unika nyckeln i databasen är
 * `(subjectKey, url)`, och en dubblett inom samma `createMany` vore en
 * onödig konflikt. Rader utan adress hoppas över — de går inte att granska.
 */
export function planRejectedHitRows(
  rejected: readonly RejectedDecision[],
  companyName: string,
  options: {
    /** `Subject.key` när den finns; annars härleds den ur namnet. */
    subjectKey?: string;
    cap?: number;
  } = {},
): RejectedHitRow[] {
  const cap = options.cap ?? REJECTED_HITS_PER_SUBJECT;

  if (rejected.length === 0 || cap <= 0) {
    return [];
  }

  const subjectKey = options.subjectKey ?? companyMatchKey(companyName);
  const seen = new Set<string>();
  const byReason = new Map<string, RejectedHitRow[]>();

  for (const decision of rejected) {
    const url = decision.url.trim().slice(0, MAX_URL_LENGTH);

    if (url.length === 0 || seen.has(url)) {
      continue;
    }

    seen.add(url);

    const reason = clip(decision.reason || "unknown", MAX_REASON_LENGTH);
    const list = byReason.get(reason) ?? [];

    list.push({
      subjectKey,
      companyName,
      url,
      title: clip(decision.title ?? "", MAX_TITLE_LENGTH),
      reason,
      sourceDomain: sourceDomainOf(url),
    });
    byReason.set(reason, list);
  }

  const queues = [...byReason.values()];
  const rows: RejectedHitRow[] = [];

  for (let round = 0; rows.length < cap; round += 1) {
    let tookAny = false;

    for (const queue of queues) {
      if (round < queue.length && rows.length < cap) {
        rows.push(queue[round]);
        tookAny = true;
      }
    }

    if (!tookAny) {
      break;
    }
  }

  return rows;
}

export interface RejectedHitSummaryRow {
  companyName: string;
  url: string;
  title: string;
  reason: string;
  sourceDomain: string | null;
  createdAt: Date;
}

export interface RejectedReasonGroup {
  reason: string;
  count: number;
  latest: RejectedHitSummaryRow[];
}

/**
 * Adminvyns gruppering: per orsak, flest först, med de senaste rubrikerna
 * under varje. `count` räknar alla rader i urvalet, `latest` visar högst
 * `perReason` av dem.
 */
export function groupRejectedByReason(
  rows: readonly RejectedHitSummaryRow[],
  perReason = 10,
): RejectedReasonGroup[] {
  const groups = new Map<string, RejectedHitSummaryRow[]>();

  for (const row of rows) {
    const list = groups.get(row.reason) ?? [];
    list.push(row);
    groups.set(row.reason, list);
  }

  return [...groups.entries()]
    .map(([reason, list]) => ({
      reason,
      count: list.length,
      latest: [...list]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, perReason),
    }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}
