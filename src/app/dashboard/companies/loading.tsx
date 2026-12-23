import { CARD } from "@/components/ui";

/**
 * Sidan väntar på `getCompanyIndexView`, som räknar om filtret för varje
 * sparad nyhet. Utan en laddvy stod föregående sida kvar orörd tills allt var
 * klart, och klicket på "Mina bolag" kändes som att inget hände. Next lägger
 * filen som Suspense-gräns runt sidan och visar den direkt vid navigering.
 *
 * Gäller även bolagssidan och importen under samma segment, så vyn är
 * avsiktligt allmän: rubrik och ett antal rader i samma kort som listan.
 * Skelettet ligger i samma färg som OrgNumberPicker-skelettet (`bg-falt`).
 */
export default function CompaniesLoading() {
  return (
    <>
      <header className="border-b border-linje-svag">
        <div className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4 px-4 py-6 sm:px-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Mina bolag
            </h1>
            <p className="mt-1 text-sm text-ink-mild">Hämtar dina bolag …</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <p className="sr-only" role="status" aria-live="polite">
          Laddar Mina bolag
        </p>
        <div aria-hidden="true" className={`${CARD} overflow-hidden`}>
          {[0, 1, 2, 3, 4, 5].map((rad) => (
            <div
              key={rad}
              className="flex items-center gap-4 border-t border-linje-svag px-5 py-4 first:border-t-0 motion-safe:animate-pulse"
            >
              <span className="block h-3.5 w-2/5 rounded bg-falt" />
              <span className="ml-auto hidden h-3 w-24 rounded bg-falt sm:block" />
              <span className="block h-3 w-16 rounded bg-falt" />
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
