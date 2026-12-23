import type { Metadata } from "next";
import Link from "next/link";
import { CtaRuta } from "@/components/publik/Innehallsmall";
import { PublikSidram } from "@/components/publik/Sidram";
import { BYLINE, CARD, KICKER, TEXT_LINK } from "@/components/ui";
import { publikMetadata } from "@/lib/innehall/metadata";
import {
  JOBB_DAGAR,
  lasPublikStatistik,
  NYHETER_DAGAR,
  type PublikStatistik,
} from "@/lib/publikStatistik/hamta";
import {
  andel,
  isoDag,
  K_MIN_BOLAG,
  K_MIN_HANDELSER,
  kallaNamn,
  klararK,
  langtDatum,
  procent,
  redovisaGrupper,
  RIKSMEDIA,
  arRiksmedium,
  tal,
} from "@/lib/publikStatistik/klassning";
import { JOB_AD_FALLBACK_DAYS } from "@/lib/signals/definitions";
import { SITE_URL } from "@/lib/site";
import { ORGANISATION_ID, organisationNod } from "@/lib/structuredData";
import { BROD, H2, Nyckeltal, Stapel, Stapeltabell, type Stapelrad } from "./delar";

/**
 * /statistik — aggregerad originaldata ur Kundnytts egen databas, skriven för
 * att kunna citeras ("enligt Kundnytts statistik …").
 *
 * **Varför `force-dynamic`.** Sidan renderas vid varje besök, men datan
 * kommer ur `unstable_cache` och räknas om högst en gång per dygn — se
 * motiveringen i `lib/publikStatistik/hamta.ts`. Kort: med ISR hade bygget
 * (som i sandlådan saknar databas) frusit tomtillståndet i ett dygn, och ett
 * fel hade fällt bygget. Nu rör bygget aldrig databasen, och ett fel cachas
 * inte.
 *
 * **Integritet.** Bara aggregat. Inga bolagsnamn, rubriker eller länkar till
 * artiklar; medier nämns vid namn. Varje rad och varje tal bygger på minst
 * tio bolag och tjugo händelser (k-regeln i `klassning.ts`), annars slås det
 * ihop till Övriga eller visas inte. Län är finaste geografin.
 */

export const dynamic = "force-dynamic";

const SOKVAG = "/statistik";
const URL_SIDA = `${SITE_URL}${SOKVAG}`;

export const metadata: Metadata = publikMetadata({
  sokvag: SOKVAG,
  titel: "Statistik: företagsnyheter i lokalpress och riksmedia",
  beskrivning:
    "Hur stor del av nyheterna om bolag kommer från andra källor än riksmedia? Kundnytts egen statistik över nyhetskällor, rekrytering och upphandlingar.",
});

const UTFALL_NAMN: Record<string, string> = {
  WON: "Vann",
  LOST: "Förlorade",
  OKANT: "Utfall okänt eller inte klassat",
};

const RIKS_LISTA = RIKSMEDIA.map((m) => `${m.namn} (${m.doman})`).join(", ");

// --- härledda tal ---------------------------------------------------------

function harled(s: PublikStatistik) {
  const n = s.nyheter;
  const kanda = n.riks + n.ovriga;
  const bolagUtanRiks = n.bolagMedKandKalla - n.bolagMedRiks;

  // Uppdelningen visas bara när riksmediegruppen själv klarar k-regeln —
  // annars hade "övriga" avslöjat den lilla gruppen genom subtraktion.
  const visaKallor =
    klararK({ handelser: kanda, bolag: n.bolagMedKandKalla }) &&
    klararK({ handelser: n.riks, bolag: n.bolagMedRiks });

  const topp = redovisaGrupper(s.topplista);
  const toppTotal = s.topplista.reduce((sum, r) => sum + r.handelser, 0);
  const visning = new Map(s.topplista.map((r) => [r.nyckel, r.visning]));

  const lan = redovisaGrupper(s.jobb.lan);
  const lanTotal = s.jobb.lan.reduce((sum, r) => sum + r.handelser, 0);

  const utfall = redovisaGrupper(s.upphandling.utfall);

  return {
    kanda,
    bolagUtanRiks,
    visaKallor,
    andelOvriga: andel(n.ovriga, kanda),
    andelRiks: andel(n.riks, kanda),
    andelBolagUtanRiks: andel(bolagUtanRiks, n.bolagMedKandKalla),
    topp,
    toppTotal,
    visning,
    lan,
    lanTotal,
    utfall,
    visaJobb: klararK({ handelser: s.jobb.aktivaAnnonser, bolag: s.jobb.bolagMedAktivAnnons }),
    visaTraff30: s.bolagMedTraff30 >= K_MIN_BOLAG,
    visaTraff90: s.bolagMedTraff90 >= K_MIN_BOLAG,
    visaUpphandling: klararK({ handelser: s.upphandling.rader, bolag: s.upphandling.bolag }),
  };
}

// --- strukturerad data ----------------------------------------------------

function brodsmulorJsonLd() {
  return {
    "@type": "BreadcrumbList",
    "@id": `${URL_SIDA}#brodsmulor`,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Kundnytt", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Statistik", item: URL_SIDA },
    ],
  };
}

function datasetJsonLd(s: PublikStatistik, h: ReturnType<typeof harled>) {
  const variabler: { name: string; value?: number; unitText?: string }[] = [
    { name: "Antal bevakade bolag", value: s.bevakadeBolag },
    { name: `Antal säkra nyhetsträffar senaste ${NYHETER_DAGAR} dagarna`, value: s.nyheter.traffar },
  ];
  if (h.visaKallor && h.andelOvriga !== null) {
    variabler.push({
      name: "Andel nyhetsträffar från andra källor än rikstäckande medier",
      value: Math.round(h.andelOvriga * 1000) / 10,
      unitText: "procent",
    });
  }
  variabler.push(
    { name: "Mest förekommande nyhetsmedier (12 månader)" },
    { name: "Andel bevakade bolag med minst en aktiv jobbannons" },
    { name: "Jobbannonser per län" },
    { name: "Upphandlingsutfall i TED: vann, förlorade, okänt" },
  );

  return {
    "@type": "Dataset",
    "@id": `${URL_SIDA}#dataset`,
    name: "Kundnytts statistik över företagsnyheter, rekrytering och upphandlingar",
    description:
      "Aggregerad statistik ur Kundnytts bevakning av svenska bolag: hur stor del av nyhetsträffarna som kommer från rikstäckande medier respektive andra källor, vilka medier som oftast skriver om de bevakade bolagen, hur många av bolagen som rekryterar och hur deras offentliga upphandlingar utföll. Talen gäller bolagen som bevakas i Kundnytt, inte svenskt näringsliv i stort.",
    url: URL_SIDA,
    inLanguage: "sv-SE",
    isAccessibleForFree: true,
    creator: { "@id": ORGANISATION_ID },
    publisher: { "@id": ORGANISATION_ID },
    spatialCoverage: { "@type": "Place", name: "Sverige" },
    temporalCoverage: `${isoDag(s.perioder.topplistaFran)}/${isoDag(s.perioder.till)}`,
    dateModified: s.beraknadAt,
    variableMeasured: variabler.map((v) => ({ "@type": "PropertyValue", ...v })),
  };
}

function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

// --- sidan ----------------------------------------------------------------

export default async function StatistikSida() {
  const s = await lasPublikStatistik();
  const h = s ? harled(s) : null;

  const graf = [
    organisationNod(),
    brodsmulorJsonLd(),
    ...(s && h ? [datasetJsonLd(s, h)] : []),
  ];

  return (
    <PublikSidram>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": graf }} />

      <nav aria-label="Brödsmulor" className="text-xs text-ink-svag">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          <li className="flex items-center gap-1.5">
            <Link href="/" className="underline-offset-4 transition-colors hover:text-ink hover:underline">
              Kundnytt
            </Link>
            <span aria-hidden="true">›</span>
          </li>
          <li>
            <span aria-current="page" className="text-ink-mild">
              Statistik
            </span>
          </li>
        </ol>
      </nav>

      <header className="mt-8">
        <p className={KICKER}>Statistik</p>
        <h1 className="mt-3 text-3xl font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-4xl">
          Var skrivs nyheterna om bolagen?
        </h1>
        {s && h ? (
          <>
            <p className="mt-6 border-l-2 border-hav pl-5 text-lg leading-relaxed text-ink">
              {h.visaKallor ? (
                <>
                  Under de senaste {NYHETER_DAGAR} dagarna kom{" "}
                  <span className="tabular-nums">{procent(h.andelOvriga)}</span> av
                  nyhetsträffarna om de {tal(s.bevakadeBolag)} bolag som bevakas i
                  Kundnytt från andra källor än de åtta rikstäckande medierna —
                  bland annat lokal- och regionalpress, branschpress,
                  pressmeddelanden och finanssajter. Riksmedia stod för{" "}
                  <span className="tabular-nums">{procent(h.andelRiks)}</span>.
                </>
              ) : (
                <>
                  Här redovisar Kundnytt aggregerad statistik över de{" "}
                  {tal(s.bevakadeBolag)} bolag som bevakas i tjänsten: varifrån
                  nyheterna om dem kommer, hur många som rekryterar och hur
                  deras upphandlingar utföll.
                </>
              )}{" "}
              Talen gäller de bevakade bolagen, inte svenskt näringsliv i stort.
            </p>
            <p className={`mt-4 ${BYLINE}`}>
              Uppdaterad <time dateTime={s.beraknadAt}>{langtDatum(s.beraknadAt)}</time>
              {" · "}räknas om varje dygn
            </p>
          </>
        ) : (
          <p className="mt-6 text-lg leading-relaxed text-ink-mild">
            Aggregerad statistik ur Kundnytts bevakning av svenska bolag:
            varifrån nyheterna om dem kommer, hur många som rekryterar och hur
            deras upphandlingar utföll.
          </p>
        )}
      </header>

      {s && h ? <Innehall s={s} h={h} /> : <Tomtillstand />}

      <SaHarViRaknat />

      <section className="mt-12">
        <h2 className={H2}>Citera statistiken</h2>
        <p className={BROD}>
          Siffrorna får citeras fritt med länk till{" "}
          <Link href={SOKVAG} className={TEXT_LINK}>
            kundnytt.se/statistik
          </Link>
          . Ange gärna datumet de uppdaterades, eftersom de räknas om varje dygn.
        </p>
      </section>

      <section className="mt-12">
        <h2 className={H2}>Läs mer</h2>
        <p className={BROD}>
          Vad en jobbannons säger om ett bolag står i{" "}
          <Link href="/signaler/rekrytering" className={TEXT_LINK}>
            rekrytering som signal
          </Link>
          , och hur upphandlingarnas utfall läses i{" "}
          <Link href="/signaler/upphandling" className={TEXT_LINK}>
            upphandling som signal
          </Link>
          . Hur nyheter, annonser och upphandlingar blir skäl att höra av sig
          till en kund går{" "}
          <Link href="/guide/saljsignaler" className={TEXT_LINK}>
            guiden om säljsignaler
          </Link>{" "}
          igenom.
        </p>
      </section>

      <CtaRuta rubrik="Bevaka dina egna kunder i lokal- och branschpressen" />
    </PublikSidram>
  );
}

function Tomtillstand() {
  return (
    <section className={`mt-10 ${CARD} px-8 py-16 text-center`}>
      <h2 className="text-base font-semibold text-ink">Statistiken kan inte visas just nu</h2>
      <p className="mt-2 text-sm text-ink-mild">
        Siffrorna hämtas ur vår databas, som inte svarade. Försök igen om en stund.
      </p>
    </section>
  );
}

function Innehall({ s, h }: { s: PublikStatistik; h: ReturnType<typeof harled> }) {
  const datum = langtDatum(s.beraknadAt);

  const kallrader: Stapelrad[] = [
    { namn: "Andra källor", varde: s.nyheter.ovriga, andel: h.andelOvriga },
    { namn: "Rikstäckande medier (8 st.)", varde: s.nyheter.riks, andel: h.andelRiks },
  ];

  const topprader: Stapelrad[] = [
    ...h.topp.synliga.map((r) => {
      const nyckel = r.grupp ?? "";
      return {
        namn: kallaNamn(nyckel, h.visning.get(nyckel) ?? null),
        varde: r.handelser,
        andel: andel(r.handelser, h.toppTotal),
        bolag: r.bolag,
        markering: arRiksmedium(nyckel) ? "riksmedia" : undefined,
      };
    }),
    ...(h.topp.ovriga
      ? [
          {
            namn: "Övriga källor",
            varde: h.topp.ovriga.handelser,
            andel: andel(h.topp.ovriga.handelser, h.toppTotal),
            tyst: true,
          },
        ]
      : []),
  ];

  const lanrader: Stapelrad[] = [
    ...h.lan.synliga.map((r) => ({
      namn: r.grupp ?? "",
      varde: r.handelser,
      andel: andel(r.handelser, h.lanTotal),
      bolag: r.bolag,
    })),
    ...(h.lan.ovriga
      ? [
          {
            namn: "Övriga län och annonser utan län",
            varde: h.lan.ovriga.handelser,
            andel: andel(h.lan.ovriga.handelser, h.lanTotal),
            tyst: true,
          },
        ]
      : []),
  ];

  const utfallTotal = s.upphandling.rader;
  const utfallAntal = (kod: string) =>
    h.utfall.synliga.find((r) => r.grupp === kod)?.handelser ?? null;
  const utfallrader: Stapelrad[] = [
    ...h.utfall.synliga.map((r) => ({
      namn: UTFALL_NAMN[r.grupp ?? ""] ?? r.grupp ?? "",
      varde: r.handelser,
      andel: andel(r.handelser, utfallTotal),
      bolag: r.bolag,
    })),
    ...(h.utfall.ovriga
      ? [
          {
            namn: "Övriga",
            varde: h.utfall.ovriga.handelser,
            andel: andel(h.utfall.ovriga.handelser, utfallTotal),
            tyst: true,
          },
        ]
      : []),
  ];
  const vann = utfallAntal("WON");
  const forlorade = utfallAntal("LOST");
  const okant = utfallAntal("OKANT");

  return (
    <>
      <section className="mt-12" aria-labelledby="nyckeltal">
        <h2 id="nyckeltal" className={H2}>
          Nyckeltal
        </h2>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <Nyckeltal varde={tal(s.bevakadeBolag)} etikett="Bevakade bolag">
            Den {datum} bevakades {tal(s.bevakadeBolag)} bolag i Kundnytt.
          </Nyckeltal>
          <Nyckeltal varde={tal(s.nyheter.traffar)} etikett={`Nyhetsträffar, ${NYHETER_DAGAR} dagar`}>
            Under de senaste {NYHETER_DAGAR} dagarna hittade Kundnytt{" "}
            {tal(s.nyheter.traffar)} säkra nyhetsträffar om de bevakade bolagen,
            från {tal(s.nyheter.kallor)} olika källor.
          </Nyckeltal>
          {h.visaKallor ? (
            <Nyckeltal varde={procent(h.andelOvriga)} etikett="Från andra källor än riksmedia">
              Under de senaste {NYHETER_DAGAR} dagarna kom {tal(s.nyheter.ovriga)} av{" "}
              {tal(h.kanda)} nyhetsträffar ({procent(h.andelOvriga)}) från andra
              källor än de åtta rikstäckande medierna.
            </Nyckeltal>
          ) : null}
          {h.visaKallor && klararK({ handelser: h.kanda, bolag: h.bolagUtanRiks }) ? (
            <Nyckeltal varde={procent(h.andelBolagUtanRiks)} etikett="Bolag som inte syntes i riksmedia">
              Av de {tal(s.nyheter.bolagMedKandKalla)} bevakade bolag som hade minst
              en nyhetsträff under de senaste {NYHETER_DAGAR} dagarna förekom{" "}
              {tal(h.bolagUtanRiks)} ({procent(h.andelBolagUtanRiks)}) inte i något
              av de åtta riksmedierna.
            </Nyckeltal>
          ) : null}
          {h.visaTraff30 ? (
            <Nyckeltal
              varde={procent(andel(s.bolagMedTraff30, s.bevakadeBolag))}
              etikett="Bolag med en nyhet, 30 dagar"
            >
              {tal(s.bolagMedTraff30)} av {tal(s.bevakadeBolag)} bevakade bolag (
              {procent(andel(s.bolagMedTraff30, s.bevakadeBolag))}) hade minst en
              säker nyhetsträff under de senaste 30 dagarna
              {h.visaTraff90 ? (
                <>
                  ; under de senaste 90 dagarna var det {tal(s.bolagMedTraff90)} (
                  {procent(andel(s.bolagMedTraff90, s.bevakadeBolag))})
                </>
              ) : null}
              .
            </Nyckeltal>
          ) : null}
          {h.visaJobb ? (
            <Nyckeltal
              varde={procent(andel(s.jobb.bolagMedAktivAnnons, s.bevakadeBolag))}
              etikett="Bolag som rekryterar"
            >
              Den {datum} hade {tal(s.jobb.bolagMedAktivAnnons)} av{" "}
              {tal(s.bevakadeBolag)} bevakade bolag (
              {procent(andel(s.jobb.bolagMedAktivAnnons, s.bevakadeBolag))}) minst
              en aktiv jobbannons på Platsbanken, sammanlagt{" "}
              {tal(s.jobb.aktivaAnnonser)} annonser.
            </Nyckeltal>
          ) : null}
        </dl>
      </section>

      {h.visaKallor ? (
        <section className="mt-12">
          <h2 className={H2}>Riksmedia och andra källor</h2>
          <p className={BROD}>
            Av de {tal(h.kanda)} nyhetsträffar under de senaste {NYHETER_DAGAR}{" "}
            dagarna där källan gick att avgöra kom {tal(s.nyheter.riks)} (
            {procent(h.andelRiks)}) från de åtta rikstäckande medierna och{" "}
            {tal(s.nyheter.ovriga)} ({procent(h.andelOvriga)}) från andra
            källor. För ytterligare {tal(s.nyheter.okandKalla)} träffar gick
            källan inte att avgöra; de ingår inte i andelarna.
          </p>
          <div className="mt-6" aria-hidden="true">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-falt">
              <span className="block h-full bg-hav" style={{ width: `${(h.andelOvriga ?? 0) * 100}%` }} />
            </div>
            <div className={`mt-2 flex justify-between ${BYLINE}`}>
              <span>Andra källor {procent(h.andelOvriga)}</span>
              <span>Riksmedia {procent(h.andelRiks)}</span>
            </div>
          </div>
          <Stapeltabell
            rubrik={`Nyhetsträffar per källtyp, senaste ${NYHETER_DAGAR} dagarna`}
            kolumnNamn="Källtyp"
            kolumnVarde="Träffar"
            rader={kallrader}
            formatera={tal}
            formateraAndel={procent}
          />
        </section>
      ) : null}

      {topprader.length > 0 ? (
        <section className="mt-12">
          <h2 className={H2}>Medierna som oftast skrev om de bevakade bolagen</h2>
          <p className={BROD}>
            De {h.topp.synliga.length} källor som stod för flest säkra
            nyhetsträffar om bevakade bolag de senaste tolv månaderna. En källa
            kommer med på listan först när den skrivit om minst {K_MIN_BOLAG}{" "}
            olika bolag och har minst {K_MIN_HANDELSER} träffar; alla andra
            källor står samlade som Övriga. Andelen är räknad på alla{" "}
            {tal(h.toppTotal)} träffar med känd källa under perioden.
          </p>
          <Stapeltabell
            rubrik="Nyhetsträffar per källa, senaste tolv månaderna"
            kolumnNamn="Källa"
            kolumnVarde="Träffar"
            rader={topprader}
            visaBolag
            formatera={tal}
            formateraAndel={procent}
          />
          <p className="mt-3 text-xs leading-relaxed text-ink-svag">
            &rdquo;Bolag&rdquo; är antalet olika bevakade bolag källan skrev om.
            Mynewsdesk och Cision News är pressmeddelandetjänster: där
            publicerar bolagen själva.
          </p>
        </section>
      ) : null}

      <section className="mt-12">
        <h2 className={H2}>Rekrytering</h2>
        {h.visaJobb ? (
          <div className="mt-6">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-sm font-medium text-ink">Bevakade bolag med aktiv jobbannons</p>
              <p className="font-mono text-sm tabular-nums text-ink">
                {procent(andel(s.jobb.bolagMedAktivAnnons, s.bevakadeBolag))}
              </p>
            </div>
            <div className="mt-2">
              <Stapel andel={andel(s.jobb.bolagMedAktivAnnons, s.bevakadeBolag) ?? 0} />
            </div>
          </div>
        ) : null}
        {lanrader.length > 0 ? (
          <>
            <p className={BROD}>
              Jobbannonser från bevakade bolag som publicerats på Platsbanken de
              senaste {JOBB_DAGAR} dagarna, per län — {tal(h.lanTotal)} annonser
              sammanlagt. Län med färre än {K_MIN_BOLAG} annonserande bolag eller{" "}
              {K_MIN_HANDELSER} annonser ingår i Övriga.
            </p>
            <Stapeltabell
              rubrik={`Jobbannonser per län, senaste ${JOBB_DAGAR} dagarna`}
              kolumnNamn="Län"
              kolumnVarde="Annonser"
              rader={lanrader}
              visaBolag
              formatera={tal}
              formateraAndel={procent}
            />
          </>
        ) : (
          <p className={BROD}>Underlaget är för litet för att redovisas per län.</p>
        )}
      </section>

      {h.visaUpphandling ? (
        <section className="mt-12">
          <h2 className={H2}>Upphandlingar</h2>
          <p className={BROD}>
            Under de senaste tolv månaderna förekom bevakade bolag{" "}
            {tal(s.upphandling.rader)} gånger i {tal(s.upphandling.notiser)}{" "}
            upphandlingsnotiser i EU:s TED-databas
            {vann !== null && forlorade !== null ? (
              <>
                : {tal(vann)} gånger som vinnare och {tal(forlorade)} gånger som
                anbudsgivare som inte vann
                {okant !== null ? <>; för {tal(okant)} var utfallet okänt eller ännu inte klassat</> : null}
              </>
            ) : null}
            .
          </p>
          <Stapeltabell
            rubrik="Upphandlingsutfall för bevakade bolag, senaste tolv månaderna"
            kolumnNamn="Utfall"
            kolumnVarde="Gånger"
            rader={utfallrader}
            visaBolag
            formatera={tal}
            formateraAndel={procent}
          />
        </section>
      ) : null}
    </>
  );
}

function SaHarViRaknat() {
  return (
    <section className="mt-12">
      <h2 className={H2}>Så har vi räknat</h2>
      <ul className="mt-4 space-y-3 text-base leading-relaxed text-ink-mild">
        <li>
          <strong className="font-semibold text-ink">Urval.</strong> Alla bolag som
          minst en användare bevakar i Kundnytt. Urvalet bestäms av vilka bolag
          användarna lagt in, så talen beskriver de bevakade bolagen — inte
          svenskt näringsliv i stort.
        </li>
        <li>
          <strong className="font-semibold text-ink">Nyhetsträff.</strong>{" "}
          En
          artikel som Kundnytts filter bedömt namnger ett bevakat bolag (en
          &rdquo;säker&rdquo; träff). Osäkra träffar räknas inte. En artikel som
          nämner två bevakade bolag räknas en gång per bolag. Perioden avgörs av
          artikelns publiceringsdatum.
        </li>
        <li>
          <strong className="font-semibold text-ink">Källa.</strong> Domänen när
          artikeln har en direktlänk, annars publicistens namn som nyhetssöket
          anger. Samma publicist under namn och domän räknas som en källa.
          Träffar där källan inte går att avgöra ingår inte i andelarna.
        </li>
        <li>
          <strong className="font-semibold text-ink">Riksmedia</strong> är åtta
          redaktioner: {RIKS_LISTA}. Allt annat är &rdquo;andra källor&rdquo;:
          lokal- och regionalpress, branschpress, pressmeddelandetjänster,
          finanssajter och utländska medier. Stora regionaltidningar och
          rikstäckande finans- och branschmedier räknas alltså inte som
          riksmedia. Vi delar inte upp andra källor vidare, eftersom det kräver
          en klassning av varje källa som vi inte gjort.
        </li>
        <li>
          <strong className="font-semibold text-ink">Perioder.</strong> Nyhetsandelarna
          gäller de senaste {NYHETER_DAGAR} dagarna, topplistan och upphandlingarna
          de senaste tolv månaderna. Kundnytt samlar in löpande sedan augusti
          2026; äldre artiklar kom med när bolagen lades in, så tiden före dess
          är sämre täckt.
        </li>
        <li>
          <strong className="font-semibold text-ink">Jobbannonser</strong> kommer
          från Arbetsförmedlingens Platsbanken. En annons är aktiv till sista
          ansökningsdag, eller i {JOB_AD_FALLBACK_DAYS} dagar efter publicering när den saknar sådan.
        </li>
        <li>
          <strong className="font-semibold text-ink">Upphandlingar</strong> kommer
          från EU:s TED-databas och gäller bara annonser över EU:s tröskelvärden.
          Varje kombination av notis och bolag räknas en gång. Utfallet läses ur
          notisen; äldre notiser är inte alla klassade än.
        </li>
        <li>
          <strong className="font-semibold text-ink">Integritet.</strong> Sidan
          visar bara summor. Ingen rad bygger på färre än {K_MIN_BOLAG} bolag
          eller {K_MIN_HANDELSER} händelser — mindre grupper slås ihop till
          Övriga eller visas inte. Län är den finaste geografiska nivån.
        </li>
      </ul>
    </section>
  );
}
