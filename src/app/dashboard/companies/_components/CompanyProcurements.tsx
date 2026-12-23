import type { CompanyProfileView } from "@/lib/companies/queries";
import { procurementLine } from "@/lib/signals/definitions";

const dateFormat = new Intl.DateTimeFormat("sv-SE", { dateStyle: "medium" });

type Notice = CompanyProfileView["procurementNotices"][number];

/**
 * Utfallet som en liten etikett. Vann i gran, förlorade lugnt — ett
 * förlorat anbud är information, inte ett larm. Okänt och äldre rader
 * (NULL) får ingen etikett alls: vi påstår inget vi inte vet.
 */
function OutcomeLabel({ outcome }: { outcome: Notice["outcome"] }) {
  if (outcome !== "WON" && outcome !== "LOST") {
    return null;
  }

  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.1em] ${
        outcome === "WON" ? "bg-gran-hinna text-gran" : "bg-falt text-ink-mild"
      }`}
    >
      {outcome === "WON" ? "Vann" : "Förlorade"}
    </span>
  );
}

function NoticeRow({ notice }: { notice: Notice }) {
  const line = procurementLine(notice.outcome, notice.buyerName, notice.title);
  const date = notice.publishedAt;

  return (
    <li className="flex flex-col gap-1 border-b border-linje-svag py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <OutcomeLabel outcome={notice.outcome} />
        {notice.buyerName ? (
          <span className="text-sm text-ink-mild">{notice.buyerName}</span>
        ) : null}
        {date ? (
          <time
            dateTime={date.toISOString()}
            className="ml-auto font-mono text-xs tabular-nums text-ink-svag"
          >
            {dateFormat.format(date)}
          </time>
        ) : null}
      </div>
      <a
        href={notice.url}
        target="_blank"
        rel="noopener noreferrer"
        // Hela raden som skärmläsartext — utfallet står i etiketten ovanför,
        // som en seende läser före titeln.
        aria-label={`${line.text} (öppnas i ny flik)`}
        className="text-[15px] font-medium leading-snug text-ink transition-colors hover:text-hav"
      >
        {notice.title}
      </a>
    </li>
  );
}

/**
 * Upphandlingar på bolagssidan — egen sektion i huvudspalten, inte en rad i
 * faktarutan: titlarna är långa och vägde ned faktarutan till en smal
 * textremsa. Senaste halvåret visas, äldre bakom "Visa äldre".
 */
export function CompanyProcurements({
  recent,
  older,
}: {
  recent: Notice[];
  older: Notice[];
}) {
  return (
    <>
      {recent.length === 0 ? (
        <p className="py-4 text-[15px] text-ink-mild">
          Inga upphandlingar det senaste halvåret.
        </p>
      ) : (
        <ul>
          {recent.map((notice) => (
            <NoticeRow key={notice.id} notice={notice} />
          ))}
        </ul>
      )}
      {older.length > 0 ? (
        <details className="group mt-2">
          <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-2 text-sm font-medium text-ink-mild transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
            Visa äldre ({older.length})
            <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <ul>
            {older.map((notice) => (
              <NoticeRow key={notice.id} notice={notice} />
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
