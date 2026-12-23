import Link from "next/link";
import { AddCompaniesForm } from "@/app/dashboard/valkommen/_components/AddCompaniesForm";
import { auth } from "@/lib/auth";
import {
  describePortfolioLimit,
  getPortfolioCapacity,
  type PortfolioCapacity,
} from "@/lib/companies/portfolioLimit";
import { KICKER } from "@/components/ui";

/**
 * Formuläret sparar och söker sedan igenom de nya bolagen direkt — för en
 * lång lista tar det tid. Samma tak som morgonkörningen och "Leta nyheter
 * för alla"; serverfunktionen ärver sidans tidsgräns.
 */
export const maxDuration = 300;

/**
 * Hjälpraden om vad som ingår, ur samma kapacitetsräkning som taket i
 * serverfunktionen. Hårdkodat "200 bolag" hade varit fel för Start-planen,
 * för team och för admin — och för provperioden den dag taket ändras.
 */
function capacityNote(capacity: PortfolioCapacity): string | null {
  if (capacity.remaining <= 0) {
    return describePortfolioLimit(capacity);
  }

  if (!Number.isFinite(capacity.planLimit)) {
    return null;
  }

  switch (capacity.access) {
    case "trial":
      return `Upp till ${capacity.planLimit} bolag ingår under provperioden.`;
    case "team":
      return `Teamets pott rymmer ${capacity.planLimit} bolag.`;
    case "comp":
      return `Upp till ${capacity.planLimit} bolag ingår i din gratis premium.`;
    case "plan":
      return `Upp till ${capacity.planLimit} bolag ingår i din plan.`;
    default:
      return null;
  }
}

/**
 * Första gången — ett steg: vilka bolag jobbar du mot?
 *
 * Har användaren redan bolag är sidan "Lägg till bolag" — samma formulär,
 * annan rubrik. Det är den enda vägen in för nya bolag (Mina bolag länkar
 * hit), så att det inte finns två formulär med var sina regler.
 */
export default async function ValkommenPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const capacity = await getPortfolioCapacity(userId);
  const forstaGangen = capacity.used === 0;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
      {forstaGangen ? (
        <section className="flex flex-col gap-3">
          <span className={`${KICKER} text-hav!`}>Välkommen · ett steg kvar</span>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[2.125rem]">
            Vilka bolag jobbar du mot?
          </h1>
          <p className="text-base leading-relaxed text-ink-mild sm:text-[17px]">
            Klistra in namnen, ett per rad. Vi letar direkt och visar vad vi
            hittar — sedan kommer ett mejl varje morgon när något nytt händer.
          </p>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <Link
            href="/dashboard/companies"
            className="inline-flex min-h-10 items-center self-start text-sm text-ink-mild transition-colors hover:text-ink"
          >
            ← Mina bolag
          </Link>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink">
            Lägg till bolag
          </h1>
          <p className="text-base leading-relaxed text-ink-mild">
            Ett namn per rad. Vi letar nyheter om dem direkt.
          </p>
        </section>
      )}

      <AddCompaniesForm capacityNote={capacityNote(capacity)} />

      {forstaGangen ? (
        <section className="flex flex-col gap-3.5 border-t border-linje pt-6">
          <h2 className={KICKER}>Det här händer sedan</h2>
          <ol className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[15px] leading-relaxed text-ink">
            {[
              ["Direkt:", "du ser det senaste om varje bolag, inom någon minut."],
              ["I morgon bitti:", "första morgonmejlet, om något har hänt."],
              [
                "När du ska ringa:",
                "sök på bolaget här och få läget på några sekunder.",
              ],
            ].map(([when, what], index) => (
              <li key={when} className="contents">
                <span aria-hidden="true" className="font-mono text-hav">
                  {index + 1}
                </span>
                <span>
                  <strong className="font-semibold">{when}</strong> {what}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </main>
  );
}
