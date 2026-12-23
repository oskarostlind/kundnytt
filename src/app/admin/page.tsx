import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { requireAdminPage } from "@/lib/admin/guard";
import { searchUsersAction } from "@/lib/admin/userAdminActions";
import {
  ACCESS_LABEL_TEXT,
  accessLabel,
  countUsersByAccess,
  isUserFilter,
  listUsers,
  PAGE_SIZE,
  USER_FILTERS,
  USER_FILTER_LABELS,
  type AdminUserRow,
} from "@/lib/admin/userQueries";
import { BTN_SECONDARY, BYLINE, CARD, INPUT, KICKER, SELECT } from "@/components/ui";
import { ProcurementOutcomeCheck } from "@/app/admin/_components/ProcurementOutcomeCheck";
import { resolveProcurementMailableSince } from "@/lib/procurement/mailCutoff";
import { prismaOutcomeBackfillRepo } from "@/lib/procurement/outcomeBackfillRepo";

export const dynamic = "force-dynamic";

/** Knappen "Kontrollera senaste 6 månaderna" får köra upp till 240 s. */
export const maxDuration = 300;

/**
 * Användarlistan — panelens startsida.
 *
 * Grinden kallas här igen trots att layouten redan gjort det. Se `layout.tsx`:
 * kontrollen ska sitta närmast datan, och den här sidan är den som läser
 * kundregistret.
 */

interface AdminPageProps {
  searchParams: Promise<{ q?: string; filter?: string; sida?: string }>;
}

const DATUM = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short" });

/** Färgen på tillgångsprickan. Enda accenten i tabellen — den bär hela svaret. */
const PRICK: Record<ReturnType<typeof accessLabel>, string> = {
  betalande: "bg-gran",
  komp: "bg-hav",
  trial: "bg-ink-blek",
  team: "bg-gran",
  ingen: "bg-rost",
};

function Rad({ row, now }: { row: AdminUserRow; now: Date }) {
  const access = accessLabel(row, now);

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <Link
        href={`/admin/anvandare/${row.id}`}
        className="group flex flex-wrap items-baseline gap-x-3 gap-y-1"
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 self-center rounded-full ${PRICK[access]}`}
        />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink underline-offset-4 group-hover:underline">
          {row.email}
        </span>
        <span className={`${BYLINE} shrink-0`}>
          {ACCESS_LABEL_TEXT[access]}
        </span>
        <span className={`${BYLINE} w-16 shrink-0 text-right`}>
          {row.companies} bolag
        </span>
        <span className={`${BYLINE} w-20 shrink-0 text-right`}>
          {DATUM.format(row.createdAt)}
        </span>
      </Link>
      {row.emailVerified === null ? (
        <p className="mt-1 pl-[18px] font-mono text-[11px] text-rost">
          Ej verifierad mejladress
        </p>
      ) : null}
    </li>
  );
}

export default async function AdminUsersPage({ searchParams }: AdminPageProps) {
  await requireAdminPage();

  const { q, filter: rawFilter, sida } = await searchParams;
  const filter = isUserFilter(rawFilter) ? rawFilter : "alla";
  const page = Number.parseInt(sida ?? "1", 10);
  const now = new Date();

  const [summering, resultat, oklassade] = await Promise.all([
    countUsersByAccess(now),
    listUsers({
      query: q,
      filter,
      page: Number.isFinite(page) ? page : 1,
      now,
    }),
    resolveProcurementMailableSince().then((mailableSince) =>
      prismaOutcomeBackfillRepo({ mailableSince, scope: 6, now }).countPending(),
    ),
  ]);

  /** Bygger en adress till en annan sida med samma sökning och filter. */
  const sidlank = (till: number): string => {
    const params = new URLSearchParams();

    if (q) params.set("q", q);
    if (filter !== "alla") params.set("filter", filter);
    if (till > 1) params.set("sida", String(till));

    const suffix = params.toString();

    return suffix.length > 0 ? `/admin?${suffix}` : "/admin";
  };

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="border-b border-linje-svag pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Användare
        </h1>
        <p className="mt-1 text-sm text-ink-mild">
          Vem som finns, vad de har, och vad de fått gratis.
        </p>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            ["Konton", summering.totalt],
            ["Betalande", summering.betalande],
            ["Provperiod", summering.trial],
            ["Gratis premium", summering.komp],
            ["Overifierade", summering.overifierade],
          ] as const
        ).map(([etikett, antal]) => (
          <div key={etikett} className="rounded-lg bg-falt p-4">
            <dt className={KICKER}>{etikett}</dt>
            <dd className="mt-1.5 text-2xl font-semibold tabular-nums text-ink">
              {antal}
            </dd>
          </div>
        ))}
      </dl>

      <form
        action={searchUsersAction}
        className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center"
      >
        <input
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Sök på mejladress eller namn"
          aria-label="Sök användare"
          className={`${INPUT} sm:flex-1`}
        />
        <select
          name="filter"
          defaultValue={filter}
          aria-label="Filtrera på status"
          className={SELECT}
        >
          {USER_FILTERS.map((value) => (
            <option key={value} value={value}>
              {USER_FILTER_LABELS[value]}
            </option>
          ))}
        </select>
        <SubmitButton pendingLabel="Söker..." className={BTN_SECONDARY}>
          Sök
        </SubmitButton>
      </form>

      {/* Omklassningen av äldre upphandlingsrader. Här och inte i
          kunddelen: den anropar TED för alla konton och ska köras av den
          som vet varför. Samma logik som /api/admin/procurement-outcome. */}
      <section aria-labelledby="upphandlingar" className={`mt-6 ${CARD} p-6`}>
        <h2 id="upphandlingar" className="text-lg font-semibold tracking-tight text-ink">
          Upphandlingar: kontrollera utfall
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-mild">
          Upphandlingar som sparades innan utfallet började lagras har inget — då
          räknades alla som vinster. Knappen frågar TED om varje sådan rad från
          de senaste sex månaderna och sparar om bolaget vann eller förlorade.
          Inget mejlas, och ingen rad blir «ny». Säker att köra flera gånger.
        </p>
        <div className="mt-4">
          <ProcurementOutcomeCheck pending={oklassade} />
        </div>
      </section>

      <section className={`mt-6 ${CARD} p-6`}>
        <p className={KICKER}>
          {resultat.total} träffar
          {q ? ` för "${q}"` : ""}
          {filter !== "alla" ? ` · ${USER_FILTER_LABELS[filter]}` : ""}
        </p>

        {resultat.rows.length === 0 ? (
          <p className="mt-4 text-sm text-ink-mild">
            Inga konton matchar. Prova en annan sökning eller ta bort filtret.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y divide-linje-svag">
            {resultat.rows.map((row) => (
              <Rad key={row.id} row={row} now={now} />
            ))}
          </ul>
        )}
      </section>

      {resultat.pageCount > 1 ? (
        <nav className="mt-5 flex items-center justify-between gap-4">
          {resultat.page > 1 ? (
            <Link href={sidlank(resultat.page - 1)} className={BTN_SECONDARY}>
              ← Föregående
            </Link>
          ) : (
            <span />
          )}
          <span className={BYLINE}>
            Sida {resultat.page} av {resultat.pageCount} · {PAGE_SIZE} per sida
          </span>
          {resultat.page < resultat.pageCount ? (
            <Link href={sidlank(resultat.page + 1)} className={BTN_SECONDARY}>
              Nästa →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </main>
  );
}
