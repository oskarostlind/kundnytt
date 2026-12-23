import { OtherSources } from "@/app/dashboard/_components/OtherSources";
import { ReportButton } from "@/app/dashboard/_components/ReportButton";
import type { CompanyNewsHistoryRow } from "@/lib/companies/queries";
import { resolveArticleSnippet } from "@/lib/email/articlePresentation";
import type { NewsGroup } from "@/lib/news/groupDuplicates";
import { resolveNewsSource, sourceLabelFor } from "@/lib/news/newsSource";
import { BYLINE } from "@/components/ui";

const dateFormat = new Intl.DateTimeFormat("sv-SE", { dateStyle: "medium" });

/** Rad i listan: artikeln med bolagets id, som `groupDuplicateNews` kräver. */
export type CompanyNewsEntry = CompanyNewsHistoryRow & {
  companyId: string;
  companyName: string;
};

/**
 * En nyhet som tidningens notis: datum · källa, rubriken som länk till
 * originalet, ingressen. Inga statusbrickor — "Oläst" och "Godkänd" var
 * inkorgens begrepp och säger ingenting inför ett samtal.
 *
 * Ingressen visas bara när den tillför något utöver rubriken (samma regel
 * som morgonmejlet, `resolveArticleSnippet`).
 */
function NewsArticle({ group }: { group: NewsGroup<CompanyNewsEntry> }) {
  const { lead, others } = group;
  const date = lead.publishedAt ?? lead.createdAt;
  // Publicisten, aldrig "news.google.com" — se newsSource.ts.
  const display = resolveNewsSource(lead);
  const snippet = resolveArticleSnippet(display.headline, lead.snippet, display.source);

  return (
    <li className="flex flex-col gap-1.5 border-b border-linje-svag py-4">
      {}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className={BYLINE}>
          <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>
          {display.source ? ` · ${display.source}` : ""}
        </p>
        <div className="-my-1.5 ml-auto max-w-full">
          <ReportButton newsItemId={lead.id} url={lead.url} label="Rapportera" />
        </div>
      </div>
      <h3 className="text-[17px] font-semibold leading-snug tracking-tight">
        <a
          href={lead.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink transition-colors hover:text-hav"
        >
          {display.headline}
          <span className="sr-only"> (öppnas i ny flik)</span>
        </a>
      </h3>
      {snippet ? (
        <p className="text-[15px] leading-relaxed text-ink-mild">{snippet}</p>
      ) : null}
      <OtherSources
        sources={others.map((other) => ({
          url: other.url,
          label: sourceLabelFor(other),
          date: other.publishedAt ?? other.createdAt,
        }))}
      />
    </li>
  );
}

export function CompanyNewsList({
  groups,
}: {
  groups: NewsGroup<CompanyNewsEntry>[];
}) {
  return (
    <ul>
      {groups.map((group) => (
        <NewsArticle key={group.lead.id} group={group} />
      ))}
    </ul>
  );
}
