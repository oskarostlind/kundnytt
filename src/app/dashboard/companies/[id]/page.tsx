import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanySearch } from "@/app/dashboard/_components/CompanySearch";
import { CompanyFacts } from "@/app/dashboard/companies/_components/CompanyFacts";
import { CompanyHiring } from "@/app/dashboard/companies/_components/CompanyHiring";
import { CompanyLogo } from "@/app/dashboard/companies/_components/CompanyLogo";
import { CompanyMatchModeSelect } from "@/app/dashboard/companies/_components/CompanyMatchModeSelect";
import { CompanyNewsList } from "@/app/dashboard/companies/_components/CompanyNewsList";
import { CompanyNewsSearchButton } from "@/app/dashboard/companies/_components/CompanyNewsSearchButton";
import { CompanyProcurements } from "@/app/dashboard/companies/_components/CompanyProcurements";
import { CompanySensitivitySelect } from "@/app/dashboard/companies/_components/CompanySensitivitySelect";
import { EnrichNowButton } from "@/app/dashboard/companies/_components/EnrichNowButton";
import { OrgNumberPicker } from "@/app/dashboard/companies/_components/OrgNumberPicker";
import { SubmitButton } from "@/components/SubmitButton";
import { NewsItemStatus } from "@/generated/prisma/enums";
import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { auth } from "@/lib/auth";
import { deleteCompany } from "@/lib/companies/actions";
import { buildCompanyStatus, splitByAge } from "@/lib/companies/companyFacts";
import { chooseMatchModeAndSearch } from "@/lib/companies/matchModeActions";
import {
  getCompanyNames,
  getCompanyProfileView,
  getCompanyWithNewsItems,
} from "@/lib/companies/queries";
import { groupDuplicateNews } from "@/lib/news/groupDuplicates";
import { formatOrgNumber, normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import {
  COMPANY_NEWS_RECENT_DAYS,
  COMPANY_PROCUREMENT_RECENT_DAYS,
  isActiveJobAd,
} from "@/lib/signals/definitions";
import { formatNewsDate } from "@/lib/utils/formatDate";
import { formatRelativeSv } from "@/lib/utils/relativeTime";
import {
  ALERT_NOTICE,
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BYLINE,
  KICKER,
} from "@/components/ui";

/**
 * "Leta nyheter nu" och svaret på volymfrågan söker igenom bolaget —
 * serverfunktionerna ärver sidans tidsgräns.
 */
export const maxDuration = 120;

interface CompanyDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tillagt?: string; stort?: string }>;
}

/** Fler aktiva annonser än så här flyttar "Rekryterar nu" till huvudspalten. */
const MAX_HIRING_IN_SIDE = 3;

/** Sektionsrubrik med antalet som tyst siffra — samma form överallt på sidan. */
function Sektionsrubrik({
  id,
  antal,
  children,
}: {
  id: string;
  antal?: number;
  children: React.ReactNode;
}) {
  return (
    <h2
      id={id}
      className="flex items-baseline gap-2 border-b border-linje pb-3 text-lg font-semibold tracking-tight text-ink"
    >
      {children}
      {antal !== undefined ? (
        <span className="font-mono text-xs font-normal tabular-nums text-ink-svag">
          {antal}
        </span>
      ) : null}
    </h2>
  );
}

/** En ruta i "Läget just nu": etikett, värde, länk till sektionen. */
function Ruta({
  href,
  etikett,
  tom = false,
  not,
  children,
}: {
  href: string | null;
  etikett: string;
  /** Liten rad under värdet, t.ex. vilket tidsfönster siffran gäller. */
  not?: string;
  /** "Inget …" — ett besked, inte en siffra; tystare än ett värde. */
  tom?: boolean;
  children: React.ReactNode;
}) {
  const innehall = (
    <>
      <span className={KICKER}>{etikett}</span>
      <span
        className={`mt-1.5 block text-[15px] leading-snug ${
          tom ? "text-ink-mild" : "font-semibold text-ink"
        }`}
      >
        {children}
      </span>
      {not ? <span className="mt-0.5 block text-xs text-ink-svag">{not}</span> : null}
    </>
  );
  const klass = "block h-full rounded-xl bg-ark px-4 py-3.5 shadow-kort";

  return href ? (
    <a href={href} className={`${klass} transition-colors hover:bg-hav-hinna`}>
      {innehall}
    </a>
  ) : (
    <div className={klass}>{innehall}</div>
  );
}

function Utfallbar({
  rubrik,
  children,
}: {
  rubrik: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group">
      <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-2 text-sm font-medium text-ink-mild transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
        {rubrik}
        <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      {children}
    </details>
  );
}

/**
 * Bolagssidan — briefingen inför samtalet.
 *
 *  - Sidhuvud med logotyp eller initial, faktaraden och webbplatsen.
 *  - "Läget just nu": några rutor med siffror, var och en dold utan data.
 *  - Huvudspalten: Senaste nytt (senaste året), Upphandlingar (senaste
 *    halvåret, äldre bakom en utfällning), Rekryterar nu när den är lång,
 *    sedan hopfällt Äldre nyheter och osäkra träffar.
 *  - Sidospalten (minst 20rem): Kort om bolaget, Slå upp bolaget och
 *    inställningarna.
 *
 * Ingen AI-sammanfattning — uttryckligen bortvald. Allt på sidan är data vi
 * redan har.
 *
 * Säkert kontra osäkert avgörs med `deriveConfident`, samma funktion som
 * morgonmejlet och Start använder. Rapporterade artiklar (REJECTED) visas
 * inte: rapporten lovar att "dölja artikeln för dig".
 */
export default async function CompanyDetailPage({
  params,
  searchParams,
}: CompanyDetailPageProps) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const { id } = await params;
  const { tillagt, stort } = await searchParams;
  const [company, profileView, companyNames] = await Promise.all([
    getCompanyWithNewsItems(id, userId),
    getCompanyProfileView(id, userId),
    getCompanyNames(userId),
  ]);

  if (!company || !profileView) {
    notFound();
  }

  const now = new Date();
  const synliga = company.newsItems
    .filter((item) => item.status !== NewsItemStatus.REJECTED)
    .map((item) => ({ ...item, companyId: company.id, companyName: company.name }));
  const sakra = synliga.filter((item) => deriveConfident(item, company.name));
  const osakra = groupDuplicateNews(
    synliga.filter((item) => !deriveConfident(item, company.name)),
  );
  const nyheter = splitByAge(sakra, now, COMPANY_NEWS_RECENT_DAYS);
  const senaste = groupDuplicateNews(nyheter.recent);
  const aldre = groupDuplicateNews(nyheter.older);
  const upphandlingar = splitByAge(
    profileView.procurementNotices,
    now,
    COMPANY_PROCUREMENT_RECENT_DAYS,
  );

  const profile = profileView.profile;
  const orgNumber = normalizeOrgNumber(profile?.orgNumber);
  const kommun = profile?.municipality ?? null;
  const verksamhet = profile?.sniText ?? null;
  const website = profile?.website ?? null;
  // Härledd ur domänen och inte ur lagrade logoUrl: proxyn behöver domänen,
  // och rader berikade före proxyn bär externa adresser som CSP blockerar.
  const logoSrc = website ? `/api/logo?d=${encodeURIComponent(website)}` : null;
  const nyttBolag = tillagt === "1";
  const fragaOmBredd = nyttBolag && stort === "1";

  const status = buildCompanyStatus({
    recentNews: nyheter.recent,
    jobAds: company.jobAds,
    recentProcurements: upphandlingar.recent,
    employeeSizeClass: profile?.employeeSizeClass,
    now,
  });
  const aktivaAnnonser = company.jobAds.filter((ad) => isActiveJobAd(ad, now));
  const rekryteringIHuvudspalt = aktivaAnnonser.length > MAX_HIRING_IN_SIDE;
  const harUpphandlingar = profileView.procurementNotices.length > 0;

  const procurementSummary = status.procurement
    ? [
        status.procurement.won > 0 ? `${status.procurement.won} vunna` : null,
        status.procurement.lost > 0 ? `${status.procurement.lost} förlorade` : null,
        status.procurement.other > 0 ? `${status.procurement.other} övriga` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const hiring = <CompanyHiring jobAds={company.jobAds} now={now} />;

  return (
    <>
      <header className="border-b border-linje-svag">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
          {/* Tillbaka till vänster, sökrutan till höger — byta bolag ska
              inte kosta en rundresa via listan. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/dashboard/companies"
              className="inline-flex min-h-10 items-center text-sm text-ink-mild transition-colors hover:text-ink"
            >
              ← Mina bolag
            </Link>
            <CompanySearch companies={companyNames} size="liten" currentId={company.id} />
          </div>

          <div className="mt-5 flex items-start gap-4">
            {/* Logotypen via vår proxy, eller initialen — en ärligare
                platshållare än en gissad bild. */}
            <CompanyLogo src={logoSrc} companyName={company.name} />
            <div className="min-w-0 flex-1">
              <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight text-ink sm:text-[2.125rem]">
                {company.name}
              </h1>
              {kommun || verksamhet || orgNumber || website ? (
                <p className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px] text-ink-mild">
                  {kommun ? <span>{kommun}</span> : null}
                  {verksamhet ? <span>{verksamhet}</span> : null}
                  {orgNumber ? (
                    <span className="font-mono text-[13px] tabular-nums text-ink-svag">
                      {formatOrgNumber(orgNumber)}
                    </span>
                  ) : null}
                  {website ? (
                    <a
                      href={`https://${website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-hav underline decoration-hav/30 underline-offset-4 transition-colors hover:decoration-hav"
                    >
                      {website}
                      <span className="sr-only"> (öppnas i ny flik)</span>
                    </a>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>

          {/* Läget just nu: bara siffror, var och en dold utan data.
              "Senaste nyhet" visas alltid — "Inget senaste året" är också
              ett besked inför ett samtal. */}
          <section aria-label="Läget just nu" className="mt-6">
            <h2 className={`${KICKER} mb-2.5`}>Läget just nu</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Ruta
                href={status.latestNews ? "#senaste-nytt" : null}
                etikett="Senaste nyhet"
                tom={!status.latestNews}
              >
                {status.latestNews ? formatRelativeSv(status.latestNews, now) : "Inget senaste året"}
              </Ruta>
              {company.jobAds.length > 0 ? (
                <Ruta href="#rekryterar" etikett="Rekryterar" tom={status.activeJobAds === 0}>
                  {status.activeJobAds > 0
                    ? `${status.activeJobAds} ${status.activeJobAds === 1 ? "aktiv annons" : "aktiva annonser"}`
                    : "Inga aktiva annonser"}
                </Ruta>
              ) : null}
              {harUpphandlingar ? (
                <Ruta
                  href="#upphandlingar"
                  etikett="Upphandlingar"
                  not="senaste halvåret"
                  tom={procurementSummary === null}
                >
                  {procurementSummary ?? "Inga"}
                </Ruta>
              ) : null}
              {status.employees ? (
                <Ruta href={null} etikett="Anställda">
                  {status.employees}
                </Ruta>
              ) : null}
            </div>
          </section>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {nyttBolag ? (
          fragaOmBredd ? (
            // Volymkontrollen: ett stort bolag söks inte förrän användaren
            // valt bredd, så att första omgången nyheter redan följer valet.
            <form
              action={chooseMatchModeAndSearch.bind(null, company.id)}
              className={`mb-8 flex flex-col gap-3 ${ALERT_NOTICE}`}
            >
              <p className="text-ink">
                <strong className="font-semibold">«{company.name}»</strong> bevakas nu.
                Det här är ett stort bolag med många nyheter. Vill du ha allt eller
                bara affärshändelser?
              </p>
              <p className="text-sm text-ink-mild">
                Affärshändelser är förvärv, ledningsbyten, större avtal, varsel och
                liknande — produkt- och kampanjnyheter filtreras bort. Du kan ändra
                det när du vill under inställningarna.
              </p>
              <div className="flex flex-wrap gap-2">
                <SubmitButton
                  name="matchMode"
                  value="SKARPT"
                  pendingLabel="Letar nyheter …"
                  className={BTN_PRIMARY}
                >
                  Bara affärshändelser
                </SubmitButton>
                <SubmitButton
                  name="matchMode"
                  value="BRED"
                  pendingLabel="Letar nyheter …"
                  className={BTN_SECONDARY}
                >
                  Allt som nämner bolaget
                </SubmitButton>
              </div>
            </form>
          ) : (
            <p role="status" className={`mb-8 ${ALERT_NOTICE}`}>
              «{company.name}» bevakas nu.
              {senaste.length === 0 ? " Inget nytt just nu — vi letar varje natt." : ""}
            </p>
          )
        ) : null}

        <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-10">
            <section aria-labelledby="senaste-nytt">
              <Sektionsrubrik id="senaste-nytt" antal={senaste.length}>
                Senaste nytt
              </Sektionsrubrik>
              {senaste.length === 0 ? (
                <p className="py-4 text-[15px] text-ink-mild">
                  Inget nytt om «{company.name}» det senaste året.
                </p>
              ) : (
                <CompanyNewsList groups={senaste} />
              )}
            </section>

            {harUpphandlingar ? (
              <section aria-labelledby="upphandlingar">
                <Sektionsrubrik id="upphandlingar" antal={profileView.procurementNotices.length}>
                  Upphandlingar
                </Sektionsrubrik>
                <CompanyProcurements recent={upphandlingar.recent} older={upphandlingar.older} />
              </section>
            ) : null}

            {rekryteringIHuvudspalt ? hiring : null}

            {aldre.length > 0 || osakra.length > 0 ? (
              <div className="flex flex-col gap-2 border-t border-linje-svag pt-3">
                {/* Äldre än ett år: kvar för den som vill läsa historiken,
                    men aldrig presenterat som "senaste". */}
                {aldre.length > 0 ? (
                  <Utfallbar rubrik={`Äldre nyheter (${aldre.length})`}>
                    <div className="opacity-90">
                      <CompanyNewsList groups={aldre} />
                    </div>
                  </Utfallbar>
                ) : null}
                {osakra.length > 0 ? (
                  <Utfallbar rubrik={`Visa osäkra träffar (${osakra.length})`}>
                    <p className="mt-2 text-sm leading-relaxed text-ink-svag">
                      Artiklar som hittades på bolagets namn men inte nämner det i
                      rubrik eller ingress. De mejlas inte.
                    </p>
                    <div className="opacity-80">
                      <CompanyNewsList groups={osakra} />
                    </div>
                  </Utfallbar>
                ) : null}
              </div>
            ) : null}
          </div>

          <aside className="flex min-w-0 flex-col gap-9">
            {rekryteringIHuvudspalt ? null : hiring}
            <CompanyFacts view={profileView} companyName={company.name} />

            <details className="group border-t border-linje pt-3">
              <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-2 text-sm font-medium text-ink-mild transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
                Inställningar för bevakningen
                <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-180">
                  ▾
                </span>
              </summary>

              <div className="mt-3 flex flex-col gap-5">
                <p className={BYLINE}>Tillagt {formatNewsDate(profileView.createdAt)}</p>

                <div className="flex flex-col gap-2">
                  <h3 className={KICKER}>Filter och bredd</h3>
                  <CompanySensitivitySelect
                    companyId={company.id}
                    value={profileView.sensitivity}
                    accountDefault={profileView.accountDefault}
                  />
                  <CompanyMatchModeSelect companyId={company.id} value={profileView.matchMode} />
                </div>

                <div className="flex flex-col gap-2">
                  <h3 className={KICKER}>Bolag och org.nr</h3>
                  <p className="text-sm text-ink-mild">
                    {orgNumber
                      ? `Org.nr ${formatOrgNumber(orgNumber)}.`
                      : "Org.nr är inte känt ännu — det hittas automatiskt när bolaget annonserar på Platsbanken, eller välj det här."}
                  </p>
                  <OrgNumberPicker
                    companyId={company.id}
                    companyName={company.name}
                    currentOrgNumber={orgNumber}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <h3 className={KICKER}>Uppdatera nu</h3>
                  <p className="text-sm text-ink-mild">Görs automatiskt varje natt.</p>
                  <CompanyNewsSearchButton companyId={company.id} companyName={company.name} />
                  <EnrichNowButton companyId={company.id} />
                </div>

                <form
                  action={deleteCompany.bind(null, company.id)}
                  className="flex flex-col gap-2 border-t border-linje-svag pt-4"
                >
                  <SubmitButton pendingLabel="Tar bort..." className={`${BTN_DANGER} w-full`}>
                    Ta bort bolaget
                  </SubmitButton>
                  <p className="text-xs text-ink-svag">
                    När du tar bort ett bolag raderas även dess sparade nyheter och källor.
                  </p>
                </form>
              </div>
            </details>
          </aside>
        </div>
      </main>
    </>
  );
}
