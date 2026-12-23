import type { FeedSource } from "@/lib/feed/buildFeed";
import { BYLINE } from "@/components/ui";

const dateFormat = new Intl.DateTimeFormat("sv-SE", { dateStyle: "medium" });

/**
 * "+ N källor till" — samma nyhet från andra redaktioner, hopfälld under
 * raden som visas. Native `<details>`: ingen klientkod för något HTML kan.
 *
 * Används på Start och på bolagssidan. Ligger `relative z-10` så att den går
 * att klicka även där hela raden är en länk (`::after`-ytan i flödet).
 */
export function OtherSources({ sources }: { sources: FeedSource[] }) {
  if (sources.length === 0) {
    return null;
  }

  return (
    <details className="group relative z-10 text-sm">
      <summary className="inline-flex min-h-8 cursor-pointer select-none list-none items-center gap-1 font-medium text-hav [&::-webkit-details-marker]:hidden">
        + {sources.length} {sources.length === 1 ? "källa" : "källor"} till
        <span
          aria-hidden="true"
          className="text-xs transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>
      <ul className="mb-1 mt-1 flex flex-col gap-1 border-l border-linje pl-3">
        {sources.map((source) => (
          <li key={source.url} className="flex flex-wrap items-baseline gap-x-2">
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink-mild underline decoration-linje underline-offset-4 transition-colors hover:text-ink"
            >
              {source.label ?? "Annan källa"}
              <span className="sr-only"> (öppnas i ny flik)</span>
            </a>
            <span className={BYLINE}>
              {source.date ? dateFormat.format(source.date) : "datum saknas"}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
