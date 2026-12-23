import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { isAdminEmail } from "@/lib/admin/preview";
import { markDomainReviewed } from "@/lib/admin/reportActions";
import {
  summarizeReports,
  type ReportRow,
} from "@/lib/admin/reportDigest";
import { getRequiredUserId } from "@/lib/auth";
import { REPORT_REASON_COPY } from "@/lib/news/reportPolicy";
import { prisma } from "@/lib/prisma";
import { formatNewsDate } from "@/lib/utils/formatDate";
import { BTN_SECONDARY, BYLINE, CARD, KICKER } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Hur många rapporter som läses in. Taket finns för att sidan ska ha en känd
 * kostnad, inte för att äldre rapporter vore ointressanta — när det här taket
 * börjar bita är rätt svar en tidsfilterrad i gränssnittet, inte ett högre tal.
 */
const MAX_ROWS = 500;

/**
 * Adminvyn över rapporterade träffar.
 *
 * **Vyn föreslår, den beslutar aldrig.** Ingenting här ändrar en regel i
 * `relevance.ts`. Förslagen är text jag läser innan jag skriver koden för
 * hand, och den handpåläggningen är avsiktlig: med en automatisk tröskel
 * räcker en irriterad användare för att göra en riktig nyhetskälla osynlig för
 * hela kundstocken, och den skadan syns inte som ett fel utan som tystnad.
 */
export default async function RapporterPage() {
  const userId = await getRequiredUserId();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  // 404 och inte 403: sidan ska inte avslöja för en inloggad kund att det
  // finns en adminvy att gissa sig till.
  if (!isAdminEmail(user?.email)) {
    notFound();
  }

  const rows: ReportRow[] = await prisma.articleReport.findMany({
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    select: {
      reason: true,
      sourceDomain: true,
      subjectKey: true,
      companyName: true,
      articleTitle: true,
      articleUrl: true,
      note: true,
      userId: true,
      createdAt: true,
      reviewedAt: true,
    },
  });

  const digests = summarizeReports(rows);
  const ohanterade = rows.filter((row) => row.reviewedAt === null).length;

  return (
    <>
      <header className="border-b border-linje-svag">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Rapporter
            </h1>
            <p className="mt-1 text-sm text-ink-mild">
              Vad användarna säger är fel med filtret, grupperat på källa.
            </p>
            <p className="mt-1 text-sm text-ink-svag">
              Förslagen nedan är läsning, inte automatik. Regler skrivs för hand
              i relevance.ts.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 font-mono text-sm tabular-nums text-ink-mild">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-hav" />
            {ohanterade} ohanterade
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8">
        {digests.length === 0 ? (
          <div className={`${CARD} px-8 py-16 text-center`}>
            <p className="text-base font-semibold text-ink">
              Inga rapporter ännu
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-ink-mild">
              Det betyder antingen att filtret gör sitt jobb eller att ingen
              hittat knappen. Bägge är värda att veta, och bara den ena är bra.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-5">
            {digests.map((digest) => (
              <li key={digest.domain} className={`${CARD} p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className={KICKER}>{digest.domain}</span>
                  <span className={BYLINE}>
                    Senast {formatNewsDate(digest.latestAt)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-mild">
                  <span className="font-mono tabular-nums text-ink">
                    {digest.total} rapporter
                  </span>
                  <span className="font-mono tabular-nums">
                    {digest.distinctUsers} konton
                  </span>
                  <span className="font-mono tabular-nums">
                    {digest.distinctSubjects} bolag
                  </span>
                  {digest.unreviewed > 0 ? (
                    <span className="font-mono tabular-nums text-hav">
                      {digest.unreviewed} ohanterade
                    </span>
                  ) : (
                    <span className="font-mono text-ink-svag">granskad</span>
                  )}
                </div>

                <ul className="mt-3 flex flex-wrap gap-2">
                  {digest.byReason.map((entry) => (
                    <li
                      key={entry.reason}
                      className="rounded-md bg-falt px-2.5 py-1 font-mono text-xs text-ink-mild shadow-[inset_0_0_0_1px_var(--linje-svag)]"
                    >
                      {REPORT_REASON_COPY[entry.reason].label} × {entry.count}
                    </li>
                  ))}
                </ul>

                <p className="mt-4 border-l-2 border-hav pl-3 text-sm leading-relaxed text-ink">
                  {digest.suggestion}
                </p>

                {digest.notes.length > 0 ? (
                  <div className="mt-4 border-t border-linje-svag pt-4">
                    <p className={KICKER}>Vad de skrev</p>
                    <ul className="mt-2 flex flex-col gap-2">
                      {/* Fem räcker. Fritexterna är till för att förstå ett
                          mönster, inte för att läsas som en tidning — och en
                          vy som kräver rullning för att nå nästa domän gör
                          att man slutar läsa den. */}
                      {digest.notes.slice(0, 5).map((note, index) => (
                        <li
                          key={`${note.createdAt.toISOString()}-${index}`}
                          className="text-sm leading-relaxed text-ink-mild"
                        >
                          <span className="text-ink">”{note.note}”</span>{" "}
                          <span className={BYLINE}>
                            — {note.companyName}, {formatNewsDate(note.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {digest.unreviewed > 0 ? (
                  <form
                    action={markDomainReviewed}
                    className="mt-5 border-t border-linje-svag pt-4"
                  >
                    <input type="hidden" name="doman" value={digest.domain} />
                    <SubmitButton pendingLabel="Markerar..." className={BTN_SECONDARY}>
                      Markera som granskad
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
