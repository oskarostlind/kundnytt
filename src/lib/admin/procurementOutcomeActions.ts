"use server";

import { revalidatePath } from "next/cache";
import { requireAdminAction } from "@/lib/admin/guard";
import {
  EMPTY_PROCUREMENT_CHECK,
  type ProcurementCheckState,
} from "@/lib/admin/procurementOutcomeState";
import { resolveProcurementMailableSince } from "@/lib/procurement/mailCutoff";
import {
  parseBackfillScope,
  runOutcomeBackfillPage,
} from "@/lib/procurement/outcomeBackfill";
import { prismaOutcomeBackfillRepo } from "@/lib/procurement/outcomeBackfillRepo";
import { fetchNoticesByPublicationNumber } from "@/lib/procurement/TedService";
import { formatErrorMessage } from "@/lib/utils/formatError";

/** Hela klickets tidsbudget — under sidans `maxDuration` (300 s). */
const TOTAL_BUDGET_MS = 240_000;

/**
 * Adminknappen "Kontrollera senaste 6 månaderna": kör omklassningens sidor
 * i följd tills allt är genomgånget eller tiden tar slut, och summerar.
 *
 * Säker att klicka på igen: varje sida läser bara rader som fortfarande är
 * NULL och skriver bara `outcome` (se `outcomeBackfillRepo.ts`). Inte klar
 * inom tiden → "Kör igen" fortsätter där den slutade, eftersom de klassade
 * raderna inte längre är NULL.
 */
export async function checkProcurementOutcomesAction(
  _previous: ProcurementCheckState,
  formData: FormData,
): Promise<ProcurementCheckState> {
  try {
    await requireAdminAction();
  } catch {
    // Samma svar som de andra adminåtgärderna: ingenting hände.
    return EMPTY_PROCUREMENT_CHECK;
  }

  const raw = formData.get("months");
  const scope = parseBackfillScope(typeof raw === "string" ? raw : null);
  const now = new Date();
  const repo = prismaOutcomeBackfillRepo({
    mailableSince: await resolveProcurementMailableSince(),
    scope,
    now,
  });
  const state: ProcurementCheckState = { ...EMPTY_PROCUREMENT_CHECK, status: "partial" };
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let cursor: string | null = null;

  try {
    while (Date.now() < deadline) {
      const page = await runOutcomeBackfillPage({
        cursor,
        repo,
        fetchNotices: (numbers) => fetchNoticesByPublicationNumber(numbers),
        timeBudgetMs: Math.max(deadline - Date.now(), 1),
      });

      state.checked += page.scanned;
      state.won += page.classified.WON;
      state.lost += page.classified.LOST;
      state.unknown += page.classified.UNKNOWN;
      state.unresolved += page.notFound + page.noOrgNumber;
      state.tedCalls += page.tedCalls;

      if (page.done) {
        state.status = "done";
        break;
      }

      cursor = page.nextCursor;
    }

    state.remaining = await repo.countPending();
  } catch (error) {
    return { ...state, status: "error", error: formatErrorMessage(error) };
  }

  revalidatePath("/admin");

  return state;
}
