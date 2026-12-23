import Link from "next/link";
import type { PortfolioSignalsView, SignalGroup, SignalHit } from "@/lib/signals/queries";
import { formatRelativeSv } from "@/lib/utils/relativeTime";
import { BYLINE, CARD, KICKER } from "@/components/ui";

/**
 * Signalkorten — vad som händer hos användarens bolag, grupperat efter
 * ärende: rekryterar, upphandlingar, varsel och så vidare.
 */

/** Fler bolag än så här per kort göms bakom en utfällning — korten är en
    löpsedel, och ett kort som blir en hel sida är ett flöde igen. */
const MAX_HITS_PER_CARD = 6;

function HitRow({ hit, now }: { hit: SignalHit; now: Date }) {
  return (
    <li className="border-t border-linje-svag first:border-t-0">
      <Link
        href={`/dashboard/companies/${hit.companyId}`}
        className="group block py-2.5"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-medium text-ink transition-colors group-hover:text-hav">
            {hit.companyName}
          </span>
          <span className={`shrink-0 ${BYLINE}`}>
            {formatRelativeSv(hit.date, now)}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-ink-svag">
          {/* Utfallet först. Vann i gran (positivt), förlorade lugnt i
              ink-mild — ett förlorat anbud är information, inte ett larm.
              Okända och äldre rader får bara köparen, aldrig ett utfall. */}
          {hit.lead ? (
            <span
              className={
                hit.outcome === "WON"
                  ? "font-medium text-gran"
                  : hit.outcome === "LOST"
                    ? "text-ink-mild"
                    : ""
              }
            >
              {hit.lead}:{" "}
            </span>
          ) : null}
          {hit.headline}
          {hit.extraCount > 0 ? ` · +${hit.extraCount} till` : ""}
        </span>
      </Link>
    </li>
  );
}

function SignalCard({ group, now }: { group: SignalGroup; now: Date }) {
  const visible = group.hits.slice(0, MAX_HITS_PER_CARD);
  const hidden = group.hits.slice(MAX_HITS_PER_CARD);

  return (
    <section
      aria-labelledby={`signal-${group.key}`}
      className={`${CARD} flex min-w-0 flex-col p-5`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3
          id={`signal-${group.key}`}
          className="text-base font-semibold leading-snug tracking-tight text-ink"
        >
          {group.title}
        </h3>
        <span className="shrink-0 font-mono text-xs tabular-nums text-ink-svag">
          {group.hits.length} bolag
        </span>
      </div>
      <p className="mt-0.5 text-xs text-ink-svag">{group.description}</p>

      <ul className="mt-3">
        {visible.map((hit) => (
          <HitRow key={hit.companyId} hit={hit} now={now} />
        ))}
      </ul>

      {hidden.length > 0 ? (
        <details className="group/fler">
          <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1 border-t border-linje-svag text-xs font-medium text-hav [&::-webkit-details-marker]:hidden">
            <span className="group-open/fler:hidden">
              + {hidden.length} bolag till i den här gruppen
            </span>
            <span className="hidden group-open/fler:inline">Visa färre</span>
            <span
              aria-hidden="true"
              className="transition-transform group-open/fler:rotate-180"
            >
              ▾
            </span>
          </summary>
          <ul>
            {hidden.map((hit) => (
              <HitRow key={hit.companyId} hit={hit} now={now} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

export function SignalOverview({
  signals,
  now,
}: {
  signals: PortfolioSignalsView;
  now: Date;
}) {
  if (signals.groups.length === 0) {
    return null;
  }

  const kopsignaler = signals.groups.filter((group) => !group.warning);
  const varningar = signals.groups.filter((group) => group.warning);

  return (
    <section aria-labelledby="signaler" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-linje pb-3">
        <h2 id="signaler" className={`${KICKER} text-ink!`}>
          Det händer hos dina bolag
        </h2>
        <span className="text-sm text-ink-svag">
          {signals.companiesWithSignals} bolag · nyheter från de senaste{" "}
          {signals.newsWindowDays} dagarna
        </span>
      </div>

      {kopsignaler.length > 0 ? (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {kopsignaler.map((group) => (
            <SignalCard key={group.key} group={group} now={now} />
          ))}
        </div>
      ) : null}

      {/* Varningssignalerna avskilt: konkurs hör inte hemma bland
          köpsignalerna, men den ska inte heller missas. */}
      {varningar.length > 0 ? (
        <div className="mt-2 flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className={KICKER}>Varningssignaler</h2>
            <span className="text-sm text-ink-svag">
              bevaka exponeringen mot de här bolagen
            </span>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            {varningar.map((group) => (
              <SignalCard key={group.key} group={group} now={now} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
