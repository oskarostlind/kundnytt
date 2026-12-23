import Link from "next/link";
import { redirect } from "next/navigation";
import { CompanySearch } from "@/app/dashboard/_components/CompanySearch";
import { OtherSources } from "@/app/dashboard/_components/OtherSources";
import { SignalOverview } from "@/app/dashboard/_components/SignalOverview";
import { auth } from "@/lib/auth";
import { getCompanyNames } from "@/lib/companies/queries";
import type { FeedRow } from "@/lib/feed/buildFeed";
import { getStartFeed } from "@/lib/feed/queries";
import { getPortfolioSignals } from "@/lib/signals/queries";
import { formatRelativeSv } from "@/lib/utils/relativeTime";
import { ALERT_NOTICE, CARD, TEXT_LINK } from "@/components/ui";

/**
 * "Lägg till «namn»" i sökrutan sparar bolaget och söker igenom det direkt —
 * serverfunktionen ärver sidans tidsgräns. Samma tak som välkomstsidan.
 */
export const maxDuration = 300;

/** Flödets två lägen: de senaste två veckorna, eller "Visa äldre". */
const NORMAL = { windowDays: 14, limit: 40 };
const FLER = { windowDays: 90, limit: 200 };

/** Hur länge efter en sparning raderna räknas som "det vi just hittade". */
const JUST_HITTAT_MS = 30 * 60 * 1000;

interface StartPageProps {
  searchParams: Promise<{
    visa?: string;
    ny?: string;
    utanfor?: string;
    losenord?: string;
  }>;
}

function positiveInt(value: string | undefined): number {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * En nyhet i listan. Hela raden leder till bolagets sida (länken på
 * bolagsnamnet sträcks över raden med `after:absolute`), medan "Läs
 * artikeln" och "+ N källor" ligger ovanpå med `relative z-10` — länkar i
 * länkar är ogiltig HTML, och så här får varje mål en egen riktig länk.
 *
 * Ingen etikett per rad längre: listan innehåller bara nyheter, och
 * "NYHET" på varje rad var brus. Varsel och konkurs får en egen etikett —
 * den raden ska inte läsas som vilken nyhet som helst.
 */
function NyhetsRad({ row, now }: { row: FeedRow; now: Date }) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-linje-svag py-4 transition-colors hover:bg-hav-hinna sm:grid-cols-[minmax(0,1fr)_6.5rem] sm:gap-x-5 sm:px-2">
      <span className="min-w-0">
        {row.kind === "varning" ? (
          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-rost">
            Varsel · konkurs
          </span>
        ) : null}
        <Link
          href={`/dashboard/companies/${row.companyId}`}
          className="block font-semibold text-ink after:absolute after:inset-0 after:content-['']"
        >
          {row.companyName}
        </Link>
        <span className="block text-[15px] leading-snug text-ink-mild">
          {row.headline}
        </span>
        <span className="mt-0.5 flex flex-wrap items-start gap-x-5">
          <a
            href={row.url}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-10 inline-flex min-h-8 items-center text-sm text-ink-svag underline decoration-linje underline-offset-4 transition-colors hover:text-ink"
          >
            {row.source ? `Läs i ${row.source} ↗` : "Läs artikeln ↗"}
            <span className="sr-only"> (öppnas i ny flik)</span>
          </a>
          <OtherSources sources={row.otherSources} />
        </span>
      </span>
      <span className="text-right font-mono text-xs tabular-nums text-ink-svag sm:pt-0.5">
        {formatRelativeSv(row.date, now)}
      </span>
    </li>
  );
}

/**
 * Produkten används till två saker: morgonmejlet, och att slå upp ett bolag
 * precis innan man ringer det. Sidan är byggd för den andra: sökrutan
 * överst, sedan signalkorten (rekryterar, upphandlingar, varsel …) och
 * sist nyheterna — samma urval som mejlet, utan något att bocka av.
 * Godkänn/Ignorera är borta ur gränssnittet; statusfältet i databasen ligger
 * kvar orört (avvisade poster visas fortfarande inte).
 *
 * Utan bolag finns inget att söka i eller visa, och sidan skickar vidare
 * till välkomststeget.
 */
export default async function StartPage({ searchParams }: StartPageProps) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const fler = params.visa === "fler";
  const nyaBolag = positiveInt(params.ny);
  const utanfor = positiveInt(params.utanfor);
  const now = new Date();
  const lage = fler ? FLER : NORMAL;
  const hittatSedan =
    nyaBolag > 0 ? new Date(now.getTime() - JUST_HITTAT_MS) : null;

  const companies = await getCompanyNames(userId);

  if (companies.length === 0) {
    redirect("/dashboard/valkommen");
  }

  const [rows, signals] = await Promise.all([
    getStartFeed(userId, { ...lage, includeFoundSince: hittatSedan, now }),
    getPortfolioSignals(userId, now),
  ]);

  // "Här är det senaste vi hittade" gäller både korten och listan: efter
  // ett tillägg är det ofta annonserna som hittas först.
  const hittadeNagot =
    hittatSedan !== null &&
    (rows.some(
      (row) => row.foundAt !== null && row.foundAt.getTime() >= hittatSedan.getTime(),
    ) ||
      signals.groups.some((group) =>
        group.hits.some((hit) => hit.foundAt.getTime() >= hittatSedan.getTime()),
      ));

  const kvitto =
    nyaBolag > 0
      ? (hittadeNagot
          ? `Klart — ${nyaBolag} bolag tillagda. Här är det senaste vi hittade.`
          : `${nyaBolag} bolag tillagda. Inget nytt om dem just nu — första morgonmejlet kommer när något händer.`) +
        (utanfor > 0
          ? ` ${utanfor} bolag fick inte plats i din plan.`
          : "")
      : params.losenord === "bytt"
        ? "Lösenordet är bytt."
        : null;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      {kvitto ? (
        <p role="status" className={ALERT_NOTICE}>
          {kvitto}
        </p>
      ) : null}

      <section className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[2.125rem]">
          Vilket bolag ska du ringa?
        </h1>
        <CompanySearch companies={companies} size="stor" />
      </section>

      <SignalOverview signals={signals} now={now} />

      <section aria-labelledby="senaste">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-linje pb-3">
          <h2
            id="senaste"
            className="text-lg font-semibold tracking-tight text-ink sm:text-xl"
          >
            Senaste nyheter
          </h2>
          <p className="text-sm text-ink-mild">
            Samma som i morgonmejlet. Inget att bocka av — läs det du vill.
          </p>
        </div>

        {rows.length === 0 ? (
          <div className={`${CARD} mt-6 px-8 py-12 text-center`}>
            <p className="text-sm text-ink-mild">
              {fler
                ? "Inga nyheter om dina bolag de senaste månaderna."
                : "Inga nyheter de senaste två veckorna. Vi letar varje natt och mejlar när något händer."}
            </p>
          </div>
        ) : (
          <ul>
            {rows.map((row) => (
              <NyhetsRad key={row.key} row={row} now={now} />
            ))}
          </ul>
        )}

        {fler ? (
          <p className="mt-4 text-sm text-ink-svag">
            Visar upp till {FLER.limit} rader från de senaste {FLER.windowDays}{" "}
            dagarna.{" "}
            <Link href="/dashboard" className={TEXT_LINK}>
              Visa bara de senaste två veckorna
            </Link>
          </p>
        ) : rows.length > 0 ? (
          <p className="mt-4">
            <Link href="/dashboard?visa=fler" className={`${TEXT_LINK} text-sm`}>
              Visa äldre →
            </Link>
          </p>
        ) : null}
      </section>
    </main>
  );
}
