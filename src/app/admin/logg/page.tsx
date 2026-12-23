import Link from "next/link";
import { ADMIN_ACTION_LABELS, readAuditLog } from "@/lib/admin/auditLog";
import { requireAdminPage } from "@/lib/admin/guard";
import { BYLINE, CARD, KICKER } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Hela revisionsloggen, nyast först.
 *
 * Finns för frågan "varför har det här kontot premium?" ett halvår senare, när
 * minnet av eftermiddagen då knappen trycktes är borta. Se `auditLog.ts`.
 */

const DATUM_TID = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeStyle: "short",
});

const MAX_RADER = 200;

export default async function AdminLoggPage() {
  await requireAdminPage();

  const rader = await readAuditLog({ take: MAX_RADER });

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="border-b border-linje-svag pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Adminlogg
        </h1>
        <p className="mt-1 text-sm text-ink-mild">
          Vad som gjorts från panelen, av vem, och när. De senaste{" "}
          {MAX_RADER} raderna.
        </p>
      </header>

      <section className={`mt-6 ${CARD} p-6`}>
        {rader.length === 0 ? (
          <p className="text-sm text-ink-mild">
            Loggen är tom. Den fylls först när något görs härifrån.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-linje-svag">
            {rader.map((rad) => (
              <li key={rad.id} className="py-3 first:pt-0 last:pb-0">
                <p className={KICKER}>{DATUM_TID.format(rad.createdAt)}</p>
                <p className="mt-1 text-sm text-ink">
                  {ADMIN_ACTION_LABELS[
                    rad.action as keyof typeof ADMIN_ACTION_LABELS
                  ] ?? rad.action}
                  {rad.detail ? (
                    <span className="text-ink-mild"> — {rad.detail}</span>
                  ) : null}
                </p>
                <p className={`mt-0.5 ${BYLINE}`}>
                  {rad.actorEmail}
                  {rad.targetEmail ? " → " : ""}
                  {rad.targetUserId && rad.targetEmail ? (
                    <Link
                      href={`/admin/anvandare/${rad.targetUserId}`}
                      className="underline underline-offset-4 hover:text-ink"
                    >
                      {rad.targetEmail}
                    </Link>
                  ) : (
                    (rad.targetEmail ?? "")
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
