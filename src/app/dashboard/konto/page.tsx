import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import {
  deleteAccountAction,
  exportAccountData,
  requestEmailChangeAction,
  setMorningEmailAction,
} from "@/lib/account/actions";
import { isAdminEmail } from "@/lib/admin/adminEmails";
import { isCompActive } from "@/lib/admin/compPremium";
import { auth, getRequiredUserId } from "@/lib/auth";
import { openPortalAction } from "@/lib/billing/actions";
import {
  isActiveSubscription,
  isTrialActive,
  PLANS,
  TRIAL_BOLAG,
} from "@/lib/billing/plans";
import { getMutedSources } from "@/lib/news/mutedSources";
import { unmuteSource } from "@/lib/news/reportActions";
import { prisma } from "@/lib/prisma";
import { formatNewsDate } from "@/lib/utils/formatDate";
import {
  ALERT_ERROR,
  ALERT_NOTICE,
  BYLINE,
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CARD,
  INPUT,
  KICKER,
  TEXT_LINK,
} from "@/components/ui";
import { DataExportButton } from "./_components/DataExportButton";
import {
  PREVIEW_TEAM_NAME,
  previewTrialEndsAt,
  resolveAdminPreview,
} from "@/lib/admin/preview";

export const dynamic = "force-dynamic";

interface KontoPageProps {
  searchParams: Promise<{
    fel?: string;
    mejl?: string;
    adressbyte?: string;
    till?: string;
    betalning?: string;
  }>;
}

const FELMEDDELANDEN: Record<string, string> = {
  bekraftelse: 'Du måste skriva RADERA i rutan för att bekräfta.',
  misslyckades: "Kontot kunde inte raderas. Försök igen.",
  mejlinstallning: "Inställningen kunde inte sparas. Försök igen.",
};

/**
 * Fel som hör till adressbytet, skilda från de ovan så att de kan visas vid
 * sitt eget formulär. Ett meddelande om en felstavad adress intill
 * radera-knappen läser sig som något långt värre än det är.
 */
/**
 * Nästa periodslut i granska-som-läget: en månad bort, som för en nyss
 * tecknad plan. Bara på låtsas, men datumet i texten ska se verkligt ut.
 *
 * Ligger utanför komponenten för att hålla rendern ren: Date.now() i render
 * flaggas av react-hooks/purity. Det här är en serverkomponent som renderar
 * en gång per förfrågan, så ett per-anrop-datum är rätt — samma mönster som
 * previewTrialEndsAt i @/lib/admin/preview.
 */
function previewPeriodEnd(): Date {
  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
}

const ADRESSBYTESFEL: Record<string, string> = {
  format: "Det där ser inte ut som en mejladress vi kan skicka till.",
  samma: "Det är adressen du redan har.",
  tagen: "Adressen används redan av ett annat konto.",
  hemlighet:
    "Tjänsten saknar den nyckel som behövs för att signera bekräftelselänken. Hör av dig så rättar vi det.",
  adress:
    "Tjänsten vet inte vilken publik adress den har, så länken kan inte byggas. Hör av dig så rättar vi det.",
  utskick:
    "Bekräftelsemejlet kunde inte skickas. Kontrollera adressen och försök igen.",
  fel: "Något gick fel. Försök igen.",
};

export default async function KontoPage({ searchParams }: KontoPageProps) {
  const { fel, mejl, adressbyte, till, betalning } = await searchParams;
  const adressbytesfel = fel?.startsWith("adressbyte-")
    ? fel.slice("adressbyte-".length)
    : null;
  const session = await auth();
  const data = await exportAccountData();

  const userId = await getRequiredUserId();
  const tystadeKallor = await getMutedSources(userId);
  const kontoFranDb = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      morningEmailOptOutAt: true,
      plan: true,
      subscriptionStatus: true,
      currentPeriodEnd: true,
      stripeCustomerId: true,
      campaign: true,
      trialEndsAt: true,
      compPlan: true,
      compUntil: true,
      teamId: true,
      team: { select: { name: true } },
    },
  });

  // "Granska som": admin ser prenumerationsavsnittet som den valda planen.
  // Bara de fält avsnittet läser skrivs över — mejl, export och radering
  // förblir kontots egna.
  const granskaSom = await resolveAdminPreview(kontoFranDb?.email);
  const konto = granskaSom
    ? kontoFranDb && {
        ...kontoFranDb,
        plan:
          granskaSom === "start"
            ? ("START" as const)
            : granskaSom === "proffs"
              ? ("PROFFS" as const)
              : null,
        subscriptionStatus:
          granskaSom === "start" || granskaSom === "proffs" ? "active" : null,
        currentPeriodEnd:
          granskaSom === "start" || granskaSom === "proffs"
            ? previewPeriodEnd()
            : null,
        stripeCustomerId: null,
        campaign: null,
        trialEndsAt: previewTrialEndsAt(granskaSom),
        // Kompet hör till det verkliga kontot, inte till den plan som
        // granskas. Nollas här av samma skäl som Stripe-fälten ovan.
        compPlan: null,
        compUntil: null,
        teamId:
          granskaSom === "team" || granskaSom === "team-pausad"
            ? "granskning"
            : null,
        team:
          granskaSom === "team" || granskaSom === "team-pausad"
            ? { name: PREVIEW_TEAM_NAME }
            : null,
      }
    : kontoFranDb;
  const morgonmejlPa = konto?.morningEmailOptOutAt == null;
  // Tjänstens eget konto bevakar utan prenumeration (se portfolioLimit.ts).
  // Utan en egen gren föll det till "Du har ingen prenumeration … behöver
  // du en plan" — osant för ett konto som bevakar hundratals bolag. I
  // granska-som-läget visas planens text, som för alla andra.
  const arAdmin = granskaSom === null && isAdminEmail(kontoFranDb?.email);
  const harKomp = isCompActive(konto?.compPlan, konto?.compUntil);

  const antalBolag = data.bolag.length;
  const antalNyheter = data.bolag.reduce(
    (sum, bolag) => sum + bolag.nyheter.length,
    0,
  );
  const antalAnnonser = data.bolag.reduce(
    (sum, bolag) => sum + bolag.jobbannonser.length,
    0,
  );

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      {/* Sidhuvudet ligger direkt på papperet — hårlinjen under avslutar det. */}
      <header className="border-b border-linje-svag pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Konto och data
        </h1>
        <p className="mt-1 text-sm text-ink-mild">
          Inloggad som {session?.user?.email ?? "okänd adress"}.
        </p>
      </header>

      <section className={`mt-8 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Det här lagrar vi om dig
        </h2>
        {/* En kolumn på telefon. Tre 100-pixelskort bredvid varandra på en
            375-skärm bryter siffrorna mitt itu. */}
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          {[
            ["Bolag", antalBolag],
            ["Sparade nyheter", antalNyheter],
            ["Jobbannonser", antalAnnonser],
          ].map(([etikett, antal]) => (
            <div key={etikett} className="rounded-lg bg-falt p-4">
              <dt className={KICKER}>{etikett}</dt>
              <dd className="mt-1.5 text-2xl font-semibold tabular-nums text-ink">
                {antal}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm leading-relaxed text-ink-mild">
          Utöver detta lagras din mejladress och dina inloggningssessioner.
          Listan över dina bolag kan vara affärskänslig — den visar vilka
          bolag du följer — så vi delar den inte med någon.
        </p>
        <DataExportButton />
      </section>

      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Prenumeration
        </h2>

        {betalning === "klar" && (
          <p role="status" className={`mt-4 ${ALERT_NOTICE}`}>
            Tack! Betalningen är genomförd. Det kan dröja någon minut innan
            planen syns här — ladda om sidan om den inte dykt upp.
          </p>
        )}

        {fel === "redan-prenumerant" && (
          <p role="alert" className={`mt-4 ${ALERT_ERROR}`}>
            Du har redan en aktiv prenumeration. Planbyte och uppsägning gör du
            i kundportalen nedan.
          </p>
        )}

        {konto?.teamId ? (
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            Du ingår i teamet{" "}
            <strong className="font-semibold text-ink">
              {konto.team?.name}
            </strong>{" "}
            och bevakar med teamets gemensamma prenumeration. Platser, pott
            och betalning hanteras på{" "}
            <Link href="/dashboard/team" className={TEXT_LINK}>
              teamsidan
            </Link>
            .
          </p>
        ) : null}

        {/* I ett team är den personliga prenumerationen vilande — trial- och
            planblocken nedan skulle bara säga emot teamnotisen ovan.

            Gratis premium prövas före planblocket: ett kompat konto kan ha en
            gammal, avslutad prenumeration liggande kvar i `plan`, och då hade
            planblocket sagt "din Start-prenumeration är avslutad" till någon
            vars bevakning fungerar alldeles utmärkt. */}
        {konto?.teamId ? null : arAdmin ? (
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            Det här är tjänstens{" "}
            <strong className="font-semibold text-ink">adminkonto</strong>.
            Bevakningen ingår utan prenumeration och utan tak per konto — du
            har {antalBolag} bolag. Använd «granska som» i adminlisten för
            att se sidan som en kund.
          </p>
        ) : harKomp ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              Du har{" "}
              <strong className="font-semibold text-ink">
                gratis premium
              </strong>{" "}
              på nivån {PLANS[konto!.compPlan!].namn} — upp till{" "}
              {PLANS[konto!.compPlan!].bolag} bolag, utan kort och utan
              kostnad.{" "}
              {konto!.compUntil ? (
                <>
                  Den gäller till och med{" "}
                  {new Intl.DateTimeFormat("sv-SE", {
                    dateStyle: "long",
                  }).format(konto!.compUntil)}
                  . Därefter pausas bevakningen tills du valt en plan —
                  ingenting raderas.
                </>
              ) : (
                <>Den gäller tills vidare, utan slutdatum.</>
              )}
            </p>
          </>
        ) : konto?.plan && konto.subscriptionStatus ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              {isActiveSubscription(konto.subscriptionStatus) ? (
                <>
                  Du har planen{" "}
                  <strong className="font-semibold text-ink">
                    {PLANS[konto.plan].namn}
                  </strong>{" "}
                  — upp till {PLANS[konto.plan].bolag} bolag för{" "}
                  {PLANS[konto.plan].prisSek} kr/mån.
                  {konto.subscriptionStatus === "past_due" &&
                    " Den senaste betalningen misslyckades — uppdatera kortet i kundportalen så fortsätter allt som vanligt."}
                  {konto.currentPeriodEnd &&
                    ` Nästa period börjar ${new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" }).format(konto.currentPeriodEnd)}.`}
                  {konto.campaign && " Kampanjpris aktivt."}
                </>
              ) : (
                <>
                  Din {PLANS[konto.plan].namn}-prenumeration är avslutad.
                  Bolagen finns kvar men bevakningen pausas tills du tecknar
                  en ny plan.
                </>
              )}
            </p>
            {konto.stripeCustomerId ? (
              <form action={openPortalAction} className="mt-4">
                <SubmitButton
                  pendingLabel="Öppnar portalen..."
                  className={`${BTN_SECONDARY} w-full sm:w-auto`}
                >
                  Hantera i kundportalen
                </SubmitButton>
              </form>
            ) : null}
            {!isActiveSubscription(konto.subscriptionStatus) && (
              <p className="mt-3 text-sm">
                <Link href="/priser" className={TEXT_LINK}>
                  Teckna en ny plan
                </Link>
              </p>
            )}
          </>
        ) : isTrialActive(konto?.trialEndsAt) ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              Du använder den{" "}
              <strong className="font-semibold text-ink">
                gratis provperioden
              </strong>{" "}
              — upp till {TRIAL_BOLAG} bolag, utan kort. Den gäller till och
              med{" "}
              {new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" }).format(
                konto!.trialEndsAt!,
              )}
              . Därefter pausas bevakningen tills du valt en plan — ingenting
              raderas.
            </p>
            <p className="mt-4">
              <Link href="/priser" className={`${BTN_PRIMARY} px-6`}>
                Se priser och välj plan
              </Link>
            </p>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              {konto?.trialEndsAt ? (
                <>
                  Din gratis provperiod är slut och bevakningen är pausad —
                  bolagen finns kvar. Välj en plan så återupptas den: från{" "}
                  {PLANS.START.prisSek} kr/mån med 14 dagars öppet köp.
                </>
              ) : (
                <>
                  Du har ingen prenumeration. Kontot fungerar, men för att
                  bevaka bolag behöver du en plan — från {PLANS.START.prisSek}{" "}
                  kr/mån med 14 dagars öppet köp.
                </>
              )}
            </p>
            <p className="mt-4">
              <Link href="/priser" className={`${BTN_PRIMARY} px-6`}>
                Se priser och välj plan
              </Link>
            </p>
          </>
        )}
      </section>

      {/* Team bor i kontomenyn och här — inte som egen flik. De flesta
          använder det aldrig, och den som gör det letar efter det bland
          kontots inställningar. */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">Team</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mild">
          {konto?.teamId
            ? `Du ingår i teamet ${konto.team?.name ?? ""}.`
            : "Bjud in kollegor och dela på en gemensam prenumeration — var och en har sina egna bolag och sitt eget morgonmejl."}
        </p>
        <p className="mt-3 text-sm">
          <Link href="/dashboard/team" className={TEXT_LINK}>
            Öppna teamsidan
          </Link>
        </p>
      </section>

      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Mejladress
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mild">
          Adressen är också din inloggning — det är hit inloggningslänken går.
          Därför byts den i två steg: vi skickar en bekräftelse till den nya
          adressen, och kontot flyttas först när du klickat i det mejlet. Fram
          till dess fungerar din nuvarande adress som vanligt.
        </p>

        {adressbyte === "skickat" && (
          <p role="status" className={`mt-4 ${ALERT_NOTICE}`}>
            Bekräftelse skickad till {till ?? "den nya adressen"}. Länken är
            giltig i en timme. Kolla skräpposten om den inte dykt upp.
          </p>
        )}

        {adressbytesfel && (
          <p role="alert" className={`mt-4 ${ALERT_ERROR}`}>
            {ADRESSBYTESFEL[adressbytesfel] ?? ADRESSBYTESFEL.fel}
          </p>
        )}

        <form
          action={requestEmailChangeAction}
          className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="epost" className="text-sm font-medium text-ink">
              Ny mejladress
            </label>
            <input
              id="epost"
              name="epost"
              type="email"
              required
              autoComplete="email"
              placeholder="fornamn@foretaget.se"
              className={`${INPUT} sm:w-72`}
            />
          </div>
          <SubmitButton
            pendingLabel="Skickar..."
            className={`${BTN_PRIMARY} w-full sm:w-auto`}
          >
            Skicka bekräftelse
          </SubmitButton>
        </form>
      </section>

      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          Morgonmejlet
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mild">
          {morgonmejlPa
            ? "Du får ett mejl på morgonen när något nytt hittats om dina bolag. Uteblir mejlet betyder det att natten var tyst."
            : "Du får inga morgonmejl. Vi letar nyheter som vanligt, och de syns på Start och på varje bolags sida."}
        </p>

        {/* Kvitto och fel hör hemma vid den knapp de gäller. Den delade
            felrutan längre ner tillhör raderingen, och ett meddelande om
            mejlinställningar bland raderingens fel läser sig som något värre
            än det är. */}
        {mejl && (
          <p role="status" className={`mt-4 ${ALERT_NOTICE}`}>
            {mejl === "pa"
              ? "Morgonmejlet är påslaget igen."
              : "Morgonmejlet är avstängt."}
          </p>
        )}

        {fel === "mejlinstallning" && (
          <p role="alert" className={`mt-4 ${ALERT_ERROR}`}>
            {FELMEDDELANDEN.mejlinstallning}
          </p>
        )}

        <form action={setMorningEmailAction} className="mt-4">
          <input type="hidden" name="aktivera" value={morgonmejlPa ? "0" : "1"} />
          <SubmitButton
            pendingLabel="Sparar..."
            className={`${BTN_SECONDARY} w-full sm:w-auto`}
          >
            {morgonmejlPa ? "Stäng av morgonmejlet" : "Slå på morgonmejlet"}
          </SubmitButton>
        </form>
      </section>

      {/* Visas bara när den har något att visa. Ett tomt kort som förklarar
          en funktion användaren aldrig använt är ren utfyllnad — erbjudandet
          att tysta en källa hör hemma i rapportpanelen, där det uppstår. */}
      {tystadeKallor.length > 0 && (
        <section className={`mt-6 ${CARD} p-6`}>
          <h2 className="text-lg font-semibold tracking-tight text-ink">
            Dolda källor
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            Nyheter härifrån visas inte på Start och mejlas inte till dig.
            Bolagens historik påverkas inte — där ligger allt kvar.
          </p>

          <ul className="mt-4 flex flex-col divide-y divide-linje-svag">
            {tystadeKallor.map((kalla) => (
              <li
                key={kalla.domain}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium text-ink">
                    {kalla.domain}
                  </p>
                  {/* Datumet är hela poängen med listan: frågan någon
                      ställer är "sedan när ser jag inte det här", inte
                      "vilka har jag dolt". */}
                  <p className={`mt-0.5 ${BYLINE}`}>
                    Dold sedan {formatNewsDate(kalla.createdAt)}
                  </p>
                </div>
                <form action={unmuteSource}>
                  <input type="hidden" name="doman" value={kalla.domain} />
                  <SubmitButton
                    pendingLabel="Visar igen..."
                    className={BTN_SECONDARY}
                  >
                    Visa igen
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Farozonen är ett kort som de andra — rost i rubriken och på knappen
          räcker som varning; ingen röd låda runt hela sektionen. */}
      <section className={`mt-6 ${CARD} p-6`}>
        <h2 className="text-lg font-semibold tracking-tight text-rost">
          Radera kontot
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mild">
          Allt raderas direkt och permanent: {antalBolag} bolag,{" "}
          {antalNyheter} sparade nyheter, {antalAnnonser} jobbannonser och din
          mejladress. Det går inte att ångra, och vi har ingen säkerhetskopia
          att återställa från.
        </p>

        {fel && fel !== "mejlinstallning" && FELMEDDELANDEN[fel] && (
          <p role="alert" className={`mt-4 ${ALERT_ERROR}`}>
            {FELMEDDELANDEN[fel]}
          </p>
        )}

        <form action={deleteAccountAction} className="mt-5 flex flex-col gap-3">
          <label htmlFor="bekraftelse" className="text-sm font-medium text-ink">
            Skriv RADERA för att bekräfta
          </label>
          <input
            id="bekraftelse"
            name="bekraftelse"
            type="text"
            autoComplete="off"
            required
            className={`${INPUT} sm:w-48`}
          />
          {/* Raderingen kaskaderar genom hela schemat och kan ta ett par
              sekunder. Utan besked ser det ut som att bekräftelsen inte tog,
              och ett andra klick på just den här knappen är inget att bjuda
              på. */}
          <SubmitButton
            pendingLabel="Raderar..."
            className={`${BTN_DANGER} w-full sm:w-fit`}
          >
            Radera kontot permanent
          </SubmitButton>
        </form>
      </section>

      <p className="mt-8 text-sm">
        <Link
          href="/dashboard"
          className="text-ink-svag underline underline-offset-4 transition-colors hover:text-ink"
        >
          Tillbaka till Start
        </Link>
        <span className="mx-2 text-ink-blek">·</span>
        <Link
          href="/integritetspolicy"
          className="text-ink-svag underline underline-offset-4 transition-colors hover:text-ink"
        >
          Integritetspolicy
        </Link>
      </p>
    </main>
  );
}
