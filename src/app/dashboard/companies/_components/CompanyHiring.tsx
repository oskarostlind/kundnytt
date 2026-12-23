import type { CompanyJobAdRow } from "@/lib/companies/queries";
import { isActiveJobAd } from "@/lib/signals/definitions";

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
});

/**
 * "Rekryterar nu" — bara de aktiva annonserna.
 *
 * Samma aktivregel som korten på Start och filtret på Mina bolag (`isActiveJobAd`), så att de två aldrig är
 * oense om samma annons.
 */
export function CompanyHiring({
  jobAds,
  now,
}: {
  jobAds: CompanyJobAdRow[];
  now: Date;
}) {
  if (jobAds.length === 0) {
    return null;
  }

  const active = jobAds.filter((ad) => isActiveJobAd(ad, now));
  const expired = jobAds.length - active.length;

  return (
    <section aria-labelledby="rekryterar" className="flex flex-col gap-3">
      <h2
        id="rekryterar"
        className="border-b border-linje pb-3 text-base font-semibold tracking-tight text-ink"
      >
        Rekryterar nu
      </h2>

      {active.length === 0 ? (
        <p className="text-sm text-ink-mild">Inga aktiva annonser just nu.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {active.map((ad) => (
            <li key={ad.id}>
              <a
                href={ad.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[15px] font-semibold leading-snug text-ink transition-colors hover:text-hav"
              >
                {ad.headline}
                <span className="sr-only"> (öppnas i ny flik)</span>
              </a>
              <p className="mt-0.5 text-sm text-ink-mild">
                {[
                  ad.occupation,
                  ad.municipality,
                  ad.publishedAt ? dateFormat.format(ad.publishedAt) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      )}

      {expired > 0 ? (
        <p className="text-[13px] text-ink-svag">
          {expired === 1
            ? "1 tidigare annons har gått ut."
            : `${expired} tidigare annonser har gått ut.`}
        </p>
      ) : null}
    </section>
  );
}
