import type { CompanyProfileView } from "@/lib/companies/queries";
import { lookupLinks, meningsfullaAnstallda } from "@/lib/companies/companyFacts";
import { formatRelativeSv } from "@/lib/utils/relativeTime";

/**
 * "Kort om bolaget" och "Slå upp bolaget" — sidospalten inför samtalet.
 *
 * Saknade uppgifter utelämnas i stället för att visas som streck. En rad
 * "Anställda: —" är inget att säga i ett samtal.
 */

function Rad({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-x-3 py-1.5">
      <dt className="text-sm text-ink-svag">{label}</dt>
      <dd className="min-w-0 text-sm leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

function bolagsform(legalForm: string | null, status: string | null): string | null {
  const parts = [legalForm?.trim(), status?.trim().toLocaleLowerCase("sv")].filter(
    (part): part is string => Boolean(part),
  );

  return parts.length > 0 ? parts.join(", ") : null;
}

const RUBRIK =
  "border-b border-linje pb-3 text-base font-semibold tracking-tight text-ink";

export function CompanyFacts({
  view,
  companyName,
}: {
  view: CompanyProfileView;
  companyName: string;
}) {
  const { profile } = view;
  const form = bolagsform(profile?.legalForm ?? null, profile?.registryStatus ?? null);
  const anstallda = meningsfullaAnstallda(profile?.employeeSizeClass ?? null);
  const harFakta = Boolean(
    profile &&
      (profile.address || form || anstallda || profile.website || profile.businessDescription),
  );

  const kallor = [
    profile?.bolagsverketAt ? "Bolagsverket" : null,
    profile?.scbAt ? "SCB" : null,
    profile?.tedAt ? "TED" : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="kort-om-bolaget" className="flex flex-col gap-2">
        <h2 id="kort-om-bolaget" className={RUBRIK}>
          Kort om bolaget
        </h2>

        {!harFakta ? (
          <p className="text-sm leading-relaxed text-ink-svag">
            Uppgifterna hämtas i nästa nattkörning — de fylls på automatiskt.
          </p>
        ) : (
          <dl>
            {profile?.address ? <Rad label="Adress">{profile.address}</Rad> : null}
            {form ? <Rad label="Bolagsform">{form}</Rad> : null}
            {anstallda ? <Rad label="Anställda">{anstallda}</Rad> : null}
            {profile?.website ? (
              <Rad label="Webb">
                <a
                  href={`https://${profile.website}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-words text-hav underline decoration-hav/25 underline-offset-4 transition-colors hover:decoration-hav"
                >
                  {profile.website}
                </a>
              </Rad>
            ) : null}
          </dl>
        )}

        {profile?.businessDescription ? (
          <p className="line-clamp-5 text-sm leading-relaxed text-ink-mild">
            {profile.businessDescription}
          </p>
        ) : null}

        {kallor.length > 0 && profile?.enrichedAt ? (
          <p className="text-xs text-ink-blek">
            Från {kallor.join(", ")} · uppdaterad {formatRelativeSv(profile.enrichedAt)}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="sla-upp" className="flex flex-col gap-3">
        <h2 id="sla-upp" className={RUBRIK}>
          Slå upp bolaget
        </h2>
        <ul className="flex flex-wrap gap-2">
          {lookupLinks(companyName, profile?.orgNumber ?? null).map((link) => (
            <li key={link.label}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm text-ink-mild shadow-[inset_0_0_0_1px_var(--linje)] transition-colors hover:bg-falt hover:text-ink"
              >
                {link.label} ↗<span className="sr-only"> (öppnas i ny flik)</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
