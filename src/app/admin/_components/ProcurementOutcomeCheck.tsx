"use client";

import { useActionState } from "react";
import { checkProcurementOutcomesAction } from "@/lib/admin/procurementOutcomeActions";
import { EMPTY_PROCUREMENT_CHECK } from "@/lib/admin/procurementOutcomeState";
import { ALERT_ERROR, BTN_PRIMARY, KICKER } from "@/components/ui";

/**
 * Knappen som klassar om äldre upphandlingsrader (vann/förlorade) mot TED,
 * för de senaste sex månaderna. Väntar ut hela körningen och visar sedan
 * en enkel summering; "Kör igen" när tiden tog slut före sista raden.
 */
export function ProcurementOutcomeCheck({ pending: pendingBefore }: { pending: number }) {
  const [state, action, pending] = useActionState(
    checkProcurementOutcomesAction,
    EMPTY_PROCUREMENT_CHECK,
  );
  const ran = state.status !== "idle";

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="months" value="6" />
      <p className="text-sm text-ink-mild">
        {ran
          ? `${state.remaining} oklassade rader kvar senaste 6 månaderna.`
          : `${pendingBefore} oklassade rader senaste 6 månaderna.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending}
          className={`${BTN_PRIMARY} disabled:cursor-not-allowed disabled:opacity-70`}
        >
          {pending ? (
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : null}
          {pending
            ? "Kontrollerar mot TED …"
            : state.status === "partial"
              ? "Kör igen"
              : "Kontrollera senaste 6 månaderna"}
        </button>
        {pending ? (
          <span className="text-sm text-ink-svag">Kan ta några minuter — lämna sidan öppen.</span>
        ) : null}
      </div>

      {state.status === "error" ? (
        <p role="alert" className={ALERT_ERROR}>
          Körningen avbröts: {state.error}. Det som hann klassas är sparat — kör igen.
        </p>
      ) : null}

      {ran && state.status !== "error" ? (
        <div role="status" className="rounded-lg bg-falt p-4">
          <p className={KICKER}>
            {state.status === "done" ? "Klart" : "Tiden tog slut — kör igen för resten"}
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            {(
              [
                ["Kontrollerade", state.checked],
                ["Vann", state.won],
                ["Förlorade", state.lost],
                ["Okänt", state.unknown],
                ["Kvar oklassade", state.remaining],
                ["TED-anrop", state.tedCalls],
              ] as const
            ).map(([etikett, antal]) => (
              <div key={etikett} className="flex justify-between gap-3">
                <dt className="text-ink-mild">{etikett}</dt>
                <dd className="font-mono tabular-nums text-ink">{antal}</dd>
              </div>
            ))}
          </dl>
          {state.unresolved > 0 ? (
            <p className="mt-2 text-xs text-ink-svag">
              {state.unresolved} rader gick inte att avgöra (TED returnerade inte
              notisen, eller bolaget saknar org.nr) och lämnas oklassade.
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
