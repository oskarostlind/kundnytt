import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { ADMIN_ACTION_LABELS, readAuditLog } from "@/lib/admin/auditLog";
import {
  COMP_DURATION_LABELS,
  COMP_DURATIONS,
  isCompActive,
} from "@/lib/admin/compPremium";
import { requireAdminPage } from "@/lib/admin/guard";
import {
  extendTrialAction,
  grantCompPremiumAction,
  resendVerificationAction,
  revokeCompPremiumAction,
  signOutEverywhereAction,
  verifyEmailAction,
} from "@/lib/admin/userAdminActions";
import {
  ACCESS_LABEL_TEXT,
  accessLabel,
  getUserCompanies,
  getUserDetail,
} from "@/lib/admin/userQueries";
import { isTrialActive, PLANS } from "@/lib/billing/plans";
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BYLINE,
  CARD,
  INPUT,
  KICKER,
  SELECT,
} from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Ett konto, och vad jag kan göra åt det.
 *
 * Sidan visar allt den vet och lovar ingenting den inte kan hålla: det finns
 * ingen knapp för att logga in som kunden, läsa ett lösenord eller se en
 * verifieringskod. Panelen kan öppna dörren för kunden — aldrig gå in i
 * stället för kunden. Se `userAdminActions.ts`.
 */

const DATUM = new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" });
const DATUM_TID = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeStyle: "short",
});

function Fakta({
  etikett,
  children,
}: {
  etikett: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-falt p-4">
      <dt className={KICKER}>{etikett}</dt>
      <dd className="mt-1.5 text-sm text-ink">{children}</dd>
    </div>
  );
}

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage();

  const { id } = await params;
  const konto = await getUserDetail(id);

  if (!konto) {
    notFound();
  }

  const [bolag, logg] = await Promise.all([
    getUserCompanies(konto.id),
    readAuditLog({ targetUserId: konto.id, take: 20 }),
  ]);

  const now = new Date();
  const access = accessLabel(konto, now);
  const harKomp = isCompActive(konto.compPlan, konto.compUntil, now);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <p className={BYLINE}>
        <Link
          href="/admin"
          className="underline underline-offset-4 hover:text-ink"
        >
          ← Alla användare
        </Link>
      </p>

      <header className="mt-4 border-b border-linje-svag pb-6">
        <h1 className="text-2xl font-semibold tracking-tight break-all text-ink">
          {konto.email}
        </h1>
        <p className="mt-1 text-sm text-ink-mild">
          {konto.name ? `${konto.name} · ` : ""}
          {ACCESS_LABEL_TEXT[access]} · konto sedan{" "}
          {DATUM.format(konto.createdAt)}
        </p>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Fakta etikett="Bevakade bolag">{konto._count.companies}</Fakta>
        <Fakta etikett="Bevakningar i kön">{konto._count.watches}</Fakta>
        <Fakta etikett="Aktiva sessioner">{konto._count.sessions}</Fakta>
        <Fakta etikett="Morgonmejl">
          {konto.morningEmailOptOutAt == null ? "På" : "Avstängt"}
        </Fakta>
        <Fakta etikett="Mejladress">
          {konto.emailVerified ? (
            `Verifierad ${DATUM.format(konto.emailVerified)}`
          ) : (
            <span className="text-rost">Ej verifierad</span>
          )}
        </Fakta>
        <Fakta etikett="Provperiod">
          {konto.trialEndsAt
            ? `${isTrialActive(konto.trialEndsAt, now) ? "Löper till" : "Slut"} ${DATUM.format(konto.trialEndsAt)}`
            : "Ingen"}
        </Fakta>
        <Fakta etikett="Prenumeration">
          {konto.plan
            ? `${PLANS[konto.plan].namn} · ${konto.subscriptionStatus ?? "okänd"}`
            : "Ingen"}
        </Fakta>
        <Fakta etikett="Team">
          {konto.team ? `${konto.team.name}` : "Nej"}
        </Fakta>
      </dl>

      {/* --- Gratis premium ------------------------------------------------ */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Gratis premium
        </h2>

        {harKomp ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              Kontot har{" "}
              <strong className="font-semibold text-ink">
                {PLANS[konto.compPlan!].namn}
              </strong>{" "}
              gratis{" "}
              {konto.compUntil
                ? `till och med ${DATUM.format(konto.compUntil)}`
                : "tills vidare"}
              , alltså upp till {PLANS[konto.compPlan!].bolag} bolag.
              {konto.compGrantedBy
                ? ` Satt av ${konto.compGrantedBy}`
                : ""}
              {konto.compGrantedAt
                ? ` ${DATUM.format(konto.compGrantedAt)}.`
                : konto.compGrantedBy
                  ? "."
                  : ""}
            </p>
            {konto.compNote ? (
              <p className="mt-2 text-sm text-ink-svag">
                Anteckning: {konto.compNote}
              </p>
            ) : null}
            <form action={revokeCompPremiumAction} className="mt-4">
              <input type="hidden" name="userId" value={konto.id} />
              <SubmitButton
                pendingLabel="Tar bort..."
                className={BTN_DANGER}
              >
                Ta bort gratis premium
              </SubmitButton>
            </form>
          </>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            Kontot har ingen gratis premium. Att ge en påverkar varken Stripe
            eller kontots egna prenumeration — den läggs vid sidan av, och den
            generösaste rättigheten gäller.
          </p>
        )}

        <form
          action={grantCompPremiumAction}
          className="mt-5 flex flex-col gap-4 border-t border-linje-svag pt-5"
        >
          <input type="hidden" name="userId" value={konto.id} />
          <p className={KICKER}>
            {harKomp ? "Ändra nivå eller längd" : "Ge gratis premium"}
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">Nivå</span>
              <select
                name="plan"
                defaultValue={konto.compPlan ?? "PROFFS"}
                className={SELECT}
              >
                {Object.values(PLANS).map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.namn} ({plan.bolag} bolag)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">Längd</span>
              <select name="langd" defaultValue="12" className={SELECT}>
                {COMP_DURATIONS.map((value) => (
                  <option key={value} value={value}>
                    {COMP_DURATION_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">
                Eget slutdatum
              </span>
              {/* Används bara när "Eget slutdatum" valts ovan. Alltid synligt
                  och aldrig utgråat: ett fält som dyker upp kräver JavaScript
                  i en vy som annars klarar sig utan. */}
              <input
                type="date"
                name="slutdatum"
                className={`${INPUT} sm:w-48`}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">
              Anteckning (varför)
            </span>
            <input
              type="text"
              name="anteckning"
              maxLength={500}
              placeholder="t.ex. pilotkund, kompensation för utebliven leverans"
              defaultValue={konto.compNote ?? ""}
              className={INPUT}
            />
          </label>

          <SubmitButton
            pendingLabel="Sparar..."
            className={`${BTN_PRIMARY} w-full sm:w-fit`}
          >
            {harKomp ? "Uppdatera" : "Ge gratis premium"}
          </SubmitButton>
        </form>
      </section>

      {/* --- Övriga åtgärder ----------------------------------------------- */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Åtgärder
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mild">
          Ingen av dem kan öppna kontot åt någon annan: koden går bara till
          kundens egen adress, och verifieringen skapar ingen session.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          {konto.emailVerified === null ? (
            <form action={verifyEmailAction}>
              <input type="hidden" name="userId" value={konto.id} />
              <SubmitButton
                pendingLabel="Verifierar..."
                className={BTN_SECONDARY}
              >
                Verifiera mejladressen
              </SubmitButton>
            </form>
          ) : null}

          <form action={resendVerificationAction}>
            <input type="hidden" name="userId" value={konto.id} />
            <SubmitButton pendingLabel="Skickar..." className={BTN_SECONDARY}>
              Skicka ny verifieringskod
            </SubmitButton>
          </form>

          <form action={extendTrialAction}>
            <input type="hidden" name="userId" value={konto.id} />
            <SubmitButton
              pendingLabel="Förlänger..."
              className={BTN_SECONDARY}
            >
              Förläng provperioden 14 dagar
            </SubmitButton>
          </form>

          <form action={signOutEverywhereAction}>
            <input type="hidden" name="userId" value={konto.id} />
            <SubmitButton
              pendingLabel="Loggar ut..."
              className={BTN_SECONDARY}
            >
              Logga ut överallt ({konto._count.sessions})
            </SubmitButton>
          </form>
        </div>
      </section>

      {/* --- Bolag ---------------------------------------------------------- */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Senaste bolagen
        </h2>
        {bolag.length === 0 ? (
          <p className="mt-2 text-sm text-ink-mild">
            Kontot bevakar inga bolag ännu.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y divide-linje-svag">
            {bolag.map((rad) => (
              <li
                key={rad.id}
                className="flex flex-wrap items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <span className="text-sm text-ink">{rad.name}</span>
                <span className={BYLINE}>
                  tillagt {DATUM.format(rad.createdAt)}
                  {rad.lastCheckedAt
                    ? ` · senast kollat ${DATUM.format(rad.lastCheckedAt)}`
                    : " · aldrig kollat"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- Logg ----------------------------------------------------------- */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Adminhistorik
        </h2>
        {logg.length === 0 ? (
          <p className="mt-2 text-sm text-ink-mild">
            Ingenting har gjorts med det här kontot från panelen.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y divide-linje-svag">
            {logg.map((rad) => (
              <li key={rad.id} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm text-ink">
                  {ADMIN_ACTION_LABELS[
                    rad.action as keyof typeof ADMIN_ACTION_LABELS
                  ] ?? rad.action}
                  {rad.detail ? (
                    <span className="text-ink-mild"> — {rad.detail}</span>
                  ) : null}
                </p>
                <p className={`mt-0.5 ${BYLINE}`}>
                  {DATUM_TID.format(rad.createdAt)} · {rad.actorEmail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
