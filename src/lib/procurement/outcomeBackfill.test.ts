import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  parseBackfillScope,
  publishedSinceFor,
  runOutcomeBackfillPage,
  type PendingNoticeRow,
} from "./outcomeBackfill.ts";
import type { RawTedNotice } from "./tedNotice.ts";

const FIXTURES = JSON.parse(
  readFileSync(new URL("./__fixtures__/ted-tilldelningar.json", import.meta.url), "utf8"),
) as Record<string, RawTedNotice>;

function memoryRepo(rows: PendingNoticeRow[]) {
  const outcomes = new Map<string, string>();

  return {
    outcomes,
    repo: {
      async listPending(limit: number, cursor: string | null) {
        return rows
          .filter((row) => !outcomes.has(row.id) && (cursor === null || row.id > cursor))
          .slice(0, limit);
      },
      async setOutcome(id: string, outcome: string) {
        if (outcomes.has(id)) return 0;
        outcomes.set(id, outcome);
        return 1;
      },
    },
  };
}

const ROWS: PendingNoticeRow[] = [
  { id: "a", publicationNumber: "683787-2026", orgNumber: "5591646814" }, // Hörnhems: vann
  { id: "b", publicationNumber: "683787-2026", orgNumber: "556197-5714" }, // Stångby: förlorade
  { id: "c", publicationNumber: "675144-2026", orgNumber: "556241-4366" }, // avbruten: okänt
  { id: "d", publicationNumber: "999999-2026", orgNumber: "5565415097" }, // finns inte i TED
  { id: "e", publicationNumber: "675216-2026", orgNumber: null }, // inget org.nr
];

const fetchNotices = async (numbers: readonly string[]) =>
  numbers.flatMap((number) => (FIXTURES[number] ? [FIXTURES[number]] : []));

test("dry-run klassar och räknar men skriver ingenting", async () => {
  const memory = memoryRepo(ROWS);
  const result = await runOutcomeBackfillPage({
    dry: true,
    repo: memory.repo,
    fetchNotices,
    sleep: async () => {},
  });

  assert.deepEqual(result.classified, { WON: 1, LOST: 1, UNKNOWN: 1 });
  assert.equal(result.notFound, 1);
  assert.equal(result.noOrgNumber, 1);
  assert.equal(result.written, 0);
  assert.equal(memory.outcomes.size, 0);
  assert.equal(result.tedCalls, 1);
  assert.equal(result.done, true);
});

test("skarp körning skriver utfallen; okänd notis och saknat org.nr lämnas NULL", async () => {
  const memory = memoryRepo(ROWS);
  const result = await runOutcomeBackfillPage({ repo: memory.repo, fetchNotices, sleep: async () => {} });

  assert.equal(result.written, 3);
  assert.deepEqual(Object.fromEntries(memory.outcomes), { a: "WON", b: "LOST", c: "UNKNOWN" });
});

test("sidor med markör och tidsbudget tar slut", async () => {
  const many: PendingNoticeRow[] = Array.from({ length: 120 }, (_, index) => ({
    id: `r${String(index).padStart(3, "0")}`,
    publicationNumber: "683787-2026",
    orgNumber: "5591646814",
  }));
  const memory = memoryRepo(many);
  let clock = 0;
  const first = await runOutcomeBackfillPage({
    limit: 120,
    dry: true,
    repo: memory.repo,
    // Varje TED-anrop "tar" 100 ms.
    fetchNotices: async (numbers) => {
      clock += 100;
      return fetchNotices(numbers);
    },
    timeBudgetMs: 10,
    now: () => clock,
    sleep: async () => {},
  });

  // Första klumpen (50) hinns, sedan är tiden slut.
  assert.equal(first.scanned, 50);
  assert.equal(first.done, false);
  assert.equal(first.nextCursor, "r049");

  const rest = await runOutcomeBackfillPage({
    limit: 120,
    cursor: first.nextCursor,
    dry: true,
    repo: memory.repo,
    fetchNotices,
    sleep: async () => {},
  });

  assert.equal(rest.scanned, 70);
  assert.equal(rest.done, true);
});

test("months: förval 6, högst 24, all för alla, ogiltigt blir förvalet", () => {
  assert.equal(parseBackfillScope(null), 6);
  assert.equal(parseBackfillScope("12"), 12);
  assert.equal(parseBackfillScope("99"), 24);
  assert.equal(parseBackfillScope("all"), "all");
  assert.equal(parseBackfillScope("-3"), 6);
  assert.equal(parseBackfillScope("sex"), 6);
});

test("months ger tidigaste publiceringsdatum i kalendermånader", () => {
  const now = new Date("2026-11-30T07:00:00Z");

  assert.equal(publishedSinceFor(6, now)?.toISOString(), "2026-05-30T07:00:00.000Z");
  assert.equal(publishedSinceFor("all", now), null);
});
