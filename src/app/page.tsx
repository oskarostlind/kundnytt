import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { CmsText } from "@/components/CmsText";
import { VanligaFragor } from "@/components/publik/Innehallsmall";
import { PublikFot, PublikHuvud } from "@/components/publik/Sidram";
import { auth } from "@/lib/auth";
import { cmsText, hamtaInlagg, hamtaInnehall } from "@/lib/cms/content";
import { medCmsSeo } from "@/lib/cms/metadata";
import {
  SEKTIONER,
  SEKTIONSORDNING,
  hubbSokvag,
} from "@/lib/innehall";
import { FAQ_START } from "@/lib/innehall/faq";
import { buildStartsidaJsonLd } from "@/lib/structuredData";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  BYLINE,
  CARD,
  KICKER,
} from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Startsidan.
 *
 * Var tidigare en utvecklarsida: ordet "MVP" i brödtexten, och två knappar som
 * båda ledde till inloggningsskyddade sidor utan att säga det. En besökare som
 * inte var inloggad möttes av en omdirigering utan förklaring.
 *
 * Knapparna anpassas nu efter om någon är inloggad. Texten beskriver vad
 * tjänsten gör för den som ska använda den, inte vad den är för den som byggt
 * den.
 *
 * Klipp-kortet i hjälten är ren dekor: ett exempel på hur en träff ser ut,
 * byggt med samma vinjett/källrad-språk som inkorgens riktiga kort, så att
 * sidan visar produkten i stället för att bara beskriva den.
 *
 * Texterna redigeras i sitecms (sidan "Startsida", slug `home`). Fälten och
 * standardtexterna står i `lib/cms/schema.ts`; svarar inte sitecms visas
 * standardtexterna, så sidan ser aldrig trasig ut.
 *
 * Under punkterna: vägarna in till innehållssidorna (en rad per hubb) och
 * vanliga frågor. Den copyn bor i kod (`lib/innehall`), inte i sitecms —
 * CMS-schemat synkas mot ett externt CMS i prebuild och ska inte växa för
 * text som följer prislistan.
 */

/** En rad per hubb — vad besökaren hittar där, inte vad sektionen heter. */
const HUBBTEXT: Record<keyof typeof SEKTIONER, string> = {
  anvandning:
    "Före kallsamtalet, före kundmötet och i säljteamets veckoavstämning.",
  for: "Bemanning, bank och revision, industrileverantörer och försäkringsmäklare.",
  signaler: "Konkurs, upphandling, rekrytering och förvärv — och hur de hittas.",
  jamfor: "Google Alerts, Vainu, Upsales och mediebevakning — och när de passar bättre.",
  guide: "Säljsignaler, triggerhändelser och kundbevakning utan en timme om dagen.",
};

export function generateMetadata(
  _props: unknown,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return medCmsSeo("home", parent);
}

export default async function Home() {
  const [session, innehall, inlagg] = await Promise.all([
    auth(),
    hamtaInnehall(),
    hamtaInlagg(),
  ]);
  const inloggad = Boolean(session?.user);
  const t = (nyckel: string) => cmsText(innehall, "home", nyckel);
  const punkter = [1, 2, 3].map((n) => ({
    rubrik: t(`punkt${n}.rubrik`),
    text: t(`punkt${n}.text`),
  }));

  return (
    <div className="flex min-h-full flex-col bg-papper">
      {/*
        Strukturerad data. `dangerouslySetInnerHTML` är det som krävs för att
        få rå JSON i en script-tagg — React escapar annars citattecknen och
        Google får ogiltig JSON. Innehållet är vårt eget och byggs av
        `JSON.stringify`, så det finns ingen väg in för främmande text.
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildStartsidaJsonLd({ faq: FAQ_START })),
        }}
      />
      {/* Priserna står i menyn — de är inte hemliga för utloggade, den som
          utvärderar tjänsten behöver se dem innan kontot skapas. Ingen
          "Prova gratis" i huvudet: hjälten har redan sidans primära knapp. */}
      <PublikHuvud inloggad={inloggad} provaKnapp={false} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6">
        <section className="grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1fr_minmax(0,380px)]">
          <div>
            <p className={KICKER}>{t("hero.kicker")}</p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-[-0.02em] text-ink sm:text-5xl">
              <CmsText text={t("hero.rubrik")} />
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-mild">
              <CmsText text={t("hero.ingress")} />
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {inloggad ? (
                <Link href="/dashboard" className={`${BTN_PRIMARY} px-6`}>
                  Öppna Kundnytt
                </Link>
              ) : (
                <>
                  <Link href="/registrera" className={`${BTN_PRIMARY} px-6`}>
                    Skapa konto
                  </Link>
                  <Link href="/login" className={`${BTN_SECONDARY} px-6`}>
                    Logga in
                  </Link>
                </>
              )}
            </div>

            <p className="mt-4 text-sm text-ink-svag">
              <CmsText text={t("hero.provperiod")} />
            </p>
          </div>

          {/* Pressklippet — exempel på en träff, i samma språk som inkorgen. */}
          <div aria-hidden="true" className="relative hidden lg:block">
            <div className="absolute -right-2 top-4 h-full w-full rotate-2 rounded-xl bg-ark shadow-kort" />
            <div className="relative rounded-xl bg-ark p-6 shadow-lyft">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-hav" />
                <span className={KICKER}>{t("exempel.bolag")}</span>
              </div>
              <p className="mt-3 text-lg font-semibold leading-snug tracking-tight text-ink">
                {t("exempel.rubrik")}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink-mild">
                {t("exempel.text")}
              </p>
              <p className={`mt-4 ${BYLINE}`}>
                {t("exempel.kalla")}
              </p>
            </div>
          </div>
        </section>

        <section className="border-t border-linje-svag py-14">
          <dl className="grid gap-10 sm:grid-cols-3">
            {punkter.map((punkt, i) => (
              <div key={i}>
                <dt className="text-base font-semibold tracking-tight text-ink">
                  {punkt.rubrik}
                </dt>
                <dd className="mt-2 text-sm leading-relaxed text-ink-mild">
                  <CmsText text={punkt.text} />
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          aria-labelledby="hitta-ratt"
          className="border-t border-linje-svag py-14"
        >
          <h2
            id="hitta-ratt"
            className="text-2xl font-semibold tracking-tight text-ink"
          >
            Hitta det som gäller dig
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SEKTIONSORDNING.map((sektion) => (
              <li key={sektion} className={`${CARD} relative p-5`}>
                <h3 className="text-base font-semibold tracking-tight text-ink">
                  <Link
                    href={hubbSokvag(sektion)}
                    className="after:absolute after:inset-0 after:rounded-xl hover:text-hav"
                  >
                    {SEKTIONER[sektion].namn}
                  </Link>
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-mild">
                  {HUBBTEXT[sektion]}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <div className="max-w-3xl pb-16">
          <VanligaFragor
            faq={FAQ_START}
            className="border-t border-linje-svag pt-14"
          />
        </div>
      </main>

      {/* Nyhetslänken visas först när det finns något att läsa — en tom
          nyhetssida i sidfoten är sämre än ingen. */}
      <PublikFot nyheter={inlagg.length > 0} />
    </div>
  );
}
