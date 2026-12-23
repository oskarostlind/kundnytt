import Link from "next/link";
import { CompanyIndex } from "@/app/dashboard/companies/_components/CompanyIndex";
import { PortfolioEnrichButton } from "@/app/dashboard/companies/_components/PortfolioEnrichButton";
import { PortfolioSearchButton } from "@/app/dashboard/companies/_components/PortfolioSearchButton";
import { PortfolioSensitivityPanel } from "@/app/dashboard/companies/_components/PortfolioSensitivityPanel";
import { auth } from "@/lib/auth";
import { getCompanyIndexView } from "@/lib/companies/queries";
import { BTN_PRIMARY, CARD, KICKER } from "@/components/ui";

/**
 * 300 sekunder, samma tak som morgonkörningen.
 *
 * Gäller sidans serverfunktioner, och den som behöver tiden är "Leta nyheter
 * för alla": hundra bolag är hundra sökningar. Utan det här hade funktionen
 * dödats vid 60 sekunder mitt i, och användaren fått ett nätverksfel i
 * stället för ett resultat.
 */
export const maxDuration = 300;

/**
 * Mina bolag — listan, och inget annat i huvudytan.
 */
export default async function CompaniesPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const { companies, accountDefault, overriddenCount } =
    await getCompanyIndexView(userId);

  return (
    <>
      {/* Sidhuvudet ligger direkt på papperet och avslutas med en hårlinje —
          ingen egen vit yta. */}
      <header className="border-b border-linje-svag">
        <div className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4 px-4 py-6 sm:px-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Mina bolag
            </h1>
            <p className="mt-1 text-sm text-ink-mild">
              Klicka på ett bolag för det senaste inför samtalet.
            </p>
          </div>
          <Link href="/dashboard/valkommen" className={BTN_PRIMARY}>
            Lägg till bolag
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {companies.length === 0 ? (
          <div className={`${CARD} px-8 py-16 text-center`}>
            <p className="text-base font-semibold text-ink">Inga bolag ännu</p>
            <p className="mt-2 text-sm text-ink-mild">
              Lägg till bolagen du jobbar mot — sedan kommer ett mejl varje
              morgon när något händer.
            </p>
          </div>
        ) : (
          <>
            <CompanyIndex companies={companies} now={new Date().getTime()} />

            {/* Avancerat: verktyg för hela listan. Hopfällt — de är inte
                dagens ärende, och tre knappar ovanför listan fick sidan att
                se ut som ett kontrollrum. Native <details>. */}
            <details className="group mt-12 border-t border-linje-svag pt-6">
              <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-2 text-sm font-medium text-ink-mild transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
                Avancerat
                <span
                  aria-hidden="true"
                  className="text-xs transition-transform group-open:rotate-180"
                >
                  ▾
                </span>
              </summary>

              <div className="mt-5 flex flex-col gap-8">
                <section className="flex flex-col gap-3">
                  <h2 className={KICKER}>För alla bolag</h2>
                  <p className="text-sm text-ink-mild">
                    Nattens körning gör det här automatiskt. Knapparna finns
                    för när du inte vill vänta.
                  </p>
                  <div className="flex flex-col items-start gap-3">
                    <PortfolioSearchButton />
                    <PortfolioEnrichButton />
                  </div>
                </section>

                <section className="flex flex-col gap-3">
                  <PortfolioSensitivityPanel
                    accountDefault={accountDefault}
                    overriddenCount={overriddenCount}
                  />
                </section>

                <p className="text-xs text-ink-svag">
                  När du tar bort ett bolag raderas även dess sparade nyheter.
                  Borttagning och inställningar per bolag finns på bolagets
                  sida, under «Inställningar för bevakningen».
                </p>
              </div>
            </details>
          </>
        )}
      </main>
    </>
  );
}
