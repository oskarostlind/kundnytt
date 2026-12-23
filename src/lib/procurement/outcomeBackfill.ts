import { normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import type { RawTedNotice } from "@/lib/procurement/tedNotice";
import { classifyTedOutcome, type TedOutcome } from "@/lib/procurement/tedOutcome";

/**
 * Varje sida: läs nästa rader med NULL efter markören, hämta deras notiser ur
 * TED i klumpar om upp till 50 publiceringsnummer per anrop, klassa varje rad
 * mot sitt eget bolags org.nr och skriv **bara** `outcome`. `createdAt` rörs
 * aldrig: morgonmejlet avgör vad som är nytt på `createdAt`, och en
 * omklassning får inte få en gammal rad att se ny ut.
 *
 * Rader som TED inte längre returnerar, eller vars bolag saknar org.nr,
 * lämnas som NULL — markören flyttas förbi dem så att körningen ändå tar
 * slut. `dry` räknar och klassar utan att skriva.
 *
 * Databasen och TED är injicerade, så att logiken går att testa utan någon av
 * dem; rutten `/api/admin/procurement-outcome` kopplar in de riktiga.
 */

export interface PendingNoticeRow {
  id: string;
  publicationNumber: string;
  orgNumber: string | null;
}

export interface OutcomeBackfillRepo {
  /** Rader med `outcome IS NULL` och `id > cursor`, sorterade på id. */
  listPending(limit: number, cursor: string | null): Promise<PendingNoticeRow[]>;
  /** Sätter utfallet, bara där det fortfarande är NULL. Returnerar antal. */
  setOutcome(id: string, outcome: TedOutcome): Promise<number>;
}

export interface OutcomeBackfillOptions {
  limit?: number;
  cursor?: string | null;
  dry?: boolean;
  /** Hur länge en sida får hålla på innan den lämnar över till nästa anrop. */
  timeBudgetMs?: number;
  /** Paus mellan TED-anropen — källan är gratis och ska behandlas så. */
  pauseMs?: number;
  repo: OutcomeBackfillRepo;
  fetchNotices: (publicationNumbers: readonly string[]) => Promise<RawTedNotice[]>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface OutcomeBackfillResult {
  dry: boolean;
  scanned: number;
  tedCalls: number;
  classified: Record<TedOutcome, number>;
  /** Raderna skrevs (0 vid dry). */
  written: number;
  /** TED returnerade inte notisen — raden lämnas NULL. */
  notFound: number;
  /** Bolaget saknar org.nr — går inte att klassa, lämnas NULL. */
  noOrgNumber: number;
  /** Anropa igen med den här markören, eller null när allt är genomgånget. */
  nextCursor: string | null;
  done: boolean;
}

/** TED:s `IN`-lista: så många publiceringsnummer per anrop. */
export const TED_BATCH_SIZE = 50;

export async function runOutcomeBackfillPage(
  options: OutcomeBackfillOptions,
): Promise<OutcomeBackfillResult> {
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);
  const dry = options.dry ?? false;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const pauseMs = options.pauseMs ?? 1_000;
  const deadline = now() + (options.timeBudgetMs ?? 240_000);

  const result: OutcomeBackfillResult = {
    dry,
    scanned: 0,
    tedCalls: 0,
    classified: { WON: 0, LOST: 0, UNKNOWN: 0 },
    written: 0,
    notFound: 0,
    noOrgNumber: 0,
    nextCursor: options.cursor ?? null,
    done: false,
  };

  const rows = await options.repo.listPending(limit, options.cursor ?? null);

  for (let start = 0; start < rows.length; start += TED_BATCH_SIZE) {
    if (start > 0 && now() >= deadline) {
      return result;
    }

    const batch = rows.slice(start, start + TED_BATCH_SIZE);
    const numbers = [...new Set(batch.map((row) => row.publicationNumber))];

    if (result.tedCalls > 0) {
      await sleep(pauseMs);
    }

    const notices = await options.fetchNotices(numbers);
    result.tedCalls += 1;

    const byNumber = new Map(
      notices.map((notice) => [notice["publication-number"]?.trim(), notice]),
    );

    for (const row of batch) {
      result.scanned += 1;
      result.nextCursor = row.id;

      const orgNumber = normalizeOrgNumber(row.orgNumber);

      if (!orgNumber) {
        result.noOrgNumber += 1;
        continue;
      }

      const notice = byNumber.get(row.publicationNumber);

      if (!notice) {
        result.notFound += 1;
        continue;
      }

      const outcome = classifyTedOutcome(notice, orgNumber);
      result.classified[outcome] += 1;

      if (!dry) {
        result.written += await options.repo.setOutcome(row.id, outcome);
      }
    }
  }

  result.done = rows.length < limit;

  if (result.done) {
    result.nextCursor = null;
  }

  return result;
}

/** Hur långt bakåt omklassningen går, i månader — eller alla rader. */
export type BackfillScope = number | "all";

export const DEFAULT_BACKFILL_MONTHS = 6;
export const MAX_BACKFILL_MONTHS = 24;

/**
 * Tolkar `months` ur adressen eller formuläret: förval 6, högst 24, "all"
 * för alla rader (även de utan publiceringsdatum). Ogiltigt blir förvalet —
 * ett skrivfel ska ge den försiktiga körningen, inte den största.
 */
export function parseBackfillScope(raw: string | null | undefined): BackfillScope {
  if (raw === "all") {
    return "all";
  }

  const parsed = Number(raw);

  if (!raw || !Number.isInteger(parsed) || parsed < 1) {
    return DEFAULT_BACKFILL_MONTHS;
  }

  return Math.min(parsed, MAX_BACKFILL_MONTHS);
}

/**
 * Tidigaste publiceringsdatum som ingår, eller null för "all". Kalender-
 * månader bakåt från `now`.
 */
export function publishedSinceFor(scope: BackfillScope, now: Date): Date | null {
  if (scope === "all") {
    return null;
  }

  const since = new Date(now);
  since.setUTCMonth(since.getUTCMonth() - scope);

  return since;
}
