import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { CmsText } from "@/components/CmsText";
import { VanligaFragor } from "@/components/publik/Innehallsmall";
import { PublikFot, PublikHuvud } from "@/components/publik/Sidram";
import { FAQ_PRISER } from "@/lib/innehall/faq";
import { OG_BILD } from "@/lib/innehall/metadata";
import { cmsText, hamtaInnehall } from "@/lib/cms/content";
import { medCmsSeo } from "@/lib/cms/metadata";
import { rader } from "@/lib/cms/text";
import { SubmitButton } from "@/components/SubmitButton";
import { auth } from "@/lib/auth";
import { startCheckoutAction } from "@/lib/billing/actions";
import {
  PLANS,
  TEAM_FAKTURA_DAGAR,
  TEAM_MAX_PLATSER,
  TEAM_MIN_PLATSER,
  TEAM_PLATS_PRIS_SEK,
  TRIAL_DAGAR,
} from "@/lib/billing/plans";
import {
  startTeamCheckoutAction,
  startTeamInvoiceAction,
} from "@/lib/team/actions";
import {
  ALERT_ERROR,
  ALERT_NOTICE,
  BTN_PRIMARY,
  CARD,
  INPUT,
  KICKER,
} from "@/components/ui";
import { momsetikett } from "@/lib/legal/saljare";
import { SITE_URL } from "@/lib/site";
import { faqNod } from "@/lib/structuredData";

export const dynamic = "force-dynamic";

/**
 * Titeln bär priset med flit. Prissidan är den enda undersida någon söker
 * efter vid namn ("kundnytt pris"), och ett sökresultat som svarar på frågan
 * redan i titeln får klicket framför ett som bara upprepar sidnamnet.
 *
 * Siffrorna hämtas ur `PLANS` av samma skäl som resten av sidan gör det: en
 * hårdkodad prisuppgift i metadatan hade överlevt en prisändring och lovat
 * Google något checkouten inte tar betalt.
 */
const metadata: Metadata = {
  title: `Priser — från ${PLANS.START.prisSek} kr i månaden`,
  description: `Bevaka dina kundbolag i svensk lokal- och branschpress från ${PLANS.START.prisSek} kr/mån. ${TRIAL_DAGAR} dagars fri provperiod utan kort, och 14 dagars öppet köp.`,
  alternates: { canonical: "/priser" },
  openGraph: {
    title: `Priser — från ${PLANS.START.prisSek} kr i månaden`,
    description: `${TRIAL_DAGAR} dagars fri provperiod utan kort. Därefter från ${PLANS.START.prisSek} kr/mån.`,
    url: "/priser",
    type: "website",
    locale: "sv_SE",
    // Uttryckligen: en sida som sätter `openGraph` ersätter layoutens helt,
    // och rotens opengraph-image fylls inte i på undersidor (se
    // `lib/innehall/metadata.ts`).
    images: [OG_BILD],
  },
};

/** SEO-fälten i sitecms vinner när de är ifyllda, annars gäller `metadata`. */
export function generateMetadata(
  _props: unknown,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return medCmsSeo("priser", parent, metadata);
}

/**
 * Prissidan.
 *
 * Talen kommer från `lib/billing/plans.ts` och skrivs inte in här — sidan ska
 * inte kunna visa ett annat pris än det checkouten tar betalt.
 *
 * Kampanjkoden är ett fritextfält och inte en förkryssad rabatt: koden delas
 * ut av oss, och giltigheten avgörs server-side i `startCheckoutAction`. En
 * felaktig kod stoppar checkouten med besked — den tysta varianten vore att
 * debitera fullpris åt någon som trodde sig ha rabatt.
 *
 * Brödtexterna redigeras i sitecms (sidan "Priser"). Siffrorna i dem skrivs
 * som platshållare och fylls i från `plans.ts` — se `lib/cms/schema.ts`.
 * Plankortens namn, priser, bolagsgränser och knappar ligger kvar i koden.
 */

interface PriserPageProps {
  searchParams: Promise<{ fel?: string; avbruten?: string }>;
}

const FELMEDDELANDEN: Record<string, string> = {
  plan: "Något gick fel med planvalet. Försök igen.",
  kod: "Kampanjkoden stämmer inte. Kontrollera stavningen eller lämna fältet tomt.",
  "kampanj-slut":
    "Kampanjen är fulltecknad — de 50 platserna är tagna. Ordinarie pris gäller.",
  stripe:
    "Betalningen kan inte startas just nu. Hör av dig så hjälper vi dig igång.",
  adress:
    "Tjänsten vet inte vilken publik adress den har, så kassan kan inte öppnas. Hör av dig så rättar vi det.",
  platser: `Ange ett antal platser mellan ${TEAM_MIN_PLATSER} och ${TEAM_MAX_PLATSER}.`,
  teamnamn: "Ge teamet ett namn — det står på fakturan och i inbjudningarna.",
  "redan-i-team":
    "Du är redan med i ett team. Lämna det först om du vill starta ett eget.",
};


export default async function PriserPage({ searchParams }: PriserPageProps) {
  const { fel, avbruten } = await searchParams;
  const [session, innehall] = await Promise.all([auth(), hamtaInnehall()]);
  const inloggad = Boolean(session?.user);
  const t = (nyckel: string) => cmsText(innehall, "priser", nyckel);
  const ingar = rader(t("ingar"));

  const felmeddelande = fel ? (FELMEDDELANDEN[fel] ?? null) : null;

  return (
    <div className="flex min-h-full flex-col bg-papper">
      {/* Samma sidhuvud som startsidan: ordmärket hem, sektionsmenyn, och
          vägen vidare beroende på om besökaren är inloggad. Ingen "Prova
          gratis" i huvudet — plankorten bär sidans primära handling. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            ...faqNod(FAQ_PRISER, `${SITE_URL}/priser`),
          }),
        }}
      />
      <PublikHuvud inloggad={inloggad} provaKnapp={false} />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14">
        <p className={KICKER}>Kundnytt</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink">
          {t("intro.rubrik")}
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-mild">
          <CmsText text={t("intro.text")} />
        </p>

        {felmeddelande ? (
          <p role="alert" className={`mt-6 ${ALERT_ERROR}`}>
            {felmeddelande}
          </p>
        ) : null}

        {avbruten ? (
          <p role="status" className={`mt-6 ${ALERT_NOTICE}`}>
            Betalningen avbröts — inget har dragits. Välj en plan när du är
            redo.
          </p>
        ) : null}

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          {[PLANS.START, PLANS.PROFFS].map((plan) => (
            <div key={plan.id} className={`${CARD} flex flex-col p-6`}>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                {plan.namn}
              </h2>
              <p className="mt-2 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight text-ink tabular-nums">
                  {plan.prisSek}
                </span>
                <span className="text-sm text-ink-svag">kr/mån</span>
              </p>
              {/*
                Momsetiketten intill priset, inte bara i villkoren.
                Prisinformationslagen kräver att priset mot konsument visas som
                slutpris — och "119 kr" utan besked lämnar frågan öppen, vilket
                är precis vad lagen vill undvika.
              */}
              <p className="text-xs text-ink-svag">{momsetikett()}</p>
              <p className="mt-1 text-sm text-ink-mild">
                Upp till <strong>{plan.bolag} bolag</strong> under bevakning.
              </p>

              <ul className="mt-5 flex-1 space-y-2 border-t border-linje-svag pt-5 text-sm leading-relaxed text-ink-mild">
                {ingar.map((rad) => (
                  <li key={rad} className="flex gap-2">
                    <span aria-hidden className="text-ink-svag">
                      –
                    </span>
                    {rad}
                  </li>
                ))}
              </ul>

              {inloggad ? (
                <form action={startCheckoutAction} className="mt-6 space-y-3">
                  <input type="hidden" name="plan" value={plan.id} />
                  {/* Egen etikett per plan: fältet finns en gång per kort och
                      ett id får bara finnas en gång per sida. */}
                  <div>
                    <label
                      htmlFor={`kampanjkod-${plan.id}`}
                      className="block text-sm font-medium text-ink"
                    >
                      Kampanjkod (frivilligt)
                    </label>
                    <input
                      type="text"
                      id={`kampanjkod-${plan.id}`}
                      name="kampanjkod"
                      autoComplete="off"
                      className={`mt-2 ${INPUT}`}
                    />
                  </div>
                  <SubmitButton
                    pendingLabel="Öppnar kassan …"
                    className={`${BTN_PRIMARY} w-full`}
                  >
                    Välj {plan.namn}
                  </SubmitButton>
                </form>
              ) : (
                <Link
                  href="/registrera"
                  className={`mt-6 ${BTN_PRIMARY} w-full`}
                >
                  Skapa konto — prova gratis i {TRIAL_DAGAR} dagar
                </Link>
              )}
            </div>
          ))}
        </div>

        {/* Team: ett kort i full bredd under de enskilda planerna. Priset är
            per plats; potten är gemensam och först till kvarn. */}
        <div className={`mt-6 ${CARD} p-6`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-ink">
              Team
            </h2>
            <p className="flex items-baseline gap-1">
              <span className="text-4xl font-semibold tracking-tight text-ink tabular-nums">
                {TEAM_PLATS_PRIS_SEK}
              </span>
              <span className="text-sm text-ink-svag">kr/plats/mån</span>
            </p>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-mild">
            <CmsText text={t("team.text")} />
          </p>

          {inloggad ? (
            <div className="mt-5 grid gap-6 border-t border-linje-svag pt-5 sm:grid-cols-2">
              {/* Två formulär med samma fält: name-attributen är desamma, så
                  serverfunktionerna delar validering. id:na är däremot unika
                  per variant — de pekas ut av etiketterna och får inte
                  kollidera mellan formulären. */}
              {[
                {
                  action: startTeamCheckoutAction,
                  rubrik: "Betala med kort",
                  knapp: "Till kassan",
                  faktura: false,
                  variantId: "kort",
                },
                {
                  action: startTeamInvoiceAction,
                  rubrik: `Betala mot faktura (${TEAM_FAKTURA_DAGAR} dagar)`,
                  knapp: "Skicka fakturan",
                  faktura: true,
                  variantId: "faktura",
                },
              ].map((variant) => (
                <form
                  key={variant.rubrik}
                  action={variant.action}
                  className="flex flex-col gap-3"
                >
                  <p className="text-sm font-medium text-ink">
                    {variant.rubrik}
                  </p>
                  <div>
                    <label
                      htmlFor={`teamnamn-${variant.variantId}`}
                      className="block text-sm font-medium text-ink"
                    >
                      Teamets namn
                    </label>
                    <input
                      type="text"
                      id={`teamnamn-${variant.variantId}`}
                      name="teamName"
                      required
                      placeholder="T.ex. företagsnamnet"
                      className={`mt-2 ${INPUT}`}
                    />
                  </div>
                  {/* flex-wrap och w-full/sm:flex-1: på en smal skärm ska
                      fakturamejlet ta en egen rad i stället för att klämmas
                      ihop bredvid platsantalet. */}
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label
                        htmlFor={`platser-${variant.variantId}`}
                        className="block text-sm font-medium text-ink"
                      >
                        Platser
                      </label>
                      <div className="mt-2 w-24">
                        <input
                          type="number"
                          id={`platser-${variant.variantId}`}
                          name="seats"
                          min={TEAM_MIN_PLATSER}
                          max={TEAM_MAX_PLATSER}
                          defaultValue={5}
                          className={INPUT}
                        />
                      </div>
                    </div>
                    {variant.faktura ? (
                      <div className="w-full min-w-0 sm:flex-1">
                        <label
                          htmlFor="fakturamejl"
                          className="block text-sm font-medium text-ink"
                        >
                          Fakturamejl (frivilligt)
                        </label>
                        <input
                          type="email"
                          id="fakturamejl"
                          name="billingEmail"
                          className={`mt-2 ${INPUT}`}
                        />
                      </div>
                    ) : null}
                  </div>
                  <SubmitButton
                    pendingLabel={
                      variant.faktura ? "Skapar fakturan …" : "Öppnar kassan …"
                    }
                    className={`${BTN_PRIMARY} w-full`}
                  >
                    {variant.knapp}
                  </SubmitButton>
                </form>
              ))}
            </div>
          ) : (
            <Link href="/registrera" className={`mt-5 ${BTN_PRIMARY}`}>
              Skapa konto för att starta ett team
            </Link>
          )}
        </div>

        <div className="mt-10 space-y-3 border-t border-linje-svag pt-8 text-sm leading-relaxed text-ink-mild">
          {(["villkor.oppet-kop", "villkor.kampanj", "villkor.betalning"] as const).map(
            (nyckel) => (
              <p key={nyckel}>
                <CmsText text={t(nyckel)} />
              </p>
            ),
          )}
        </div>

        <VanligaFragor faq={FAQ_PRISER} />
      </main>

      <PublikFot />
    </div>
  );
}
