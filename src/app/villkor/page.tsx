import type { Metadata } from "next";
import Link from "next/link";
import {
  KAMPANJ_MANADER,
  KAMPANJ_MAX_TOTALT,
  PLANS,
  TEAM_BOLAG_PER_PLATS,
  TEAM_FAKTURA_DAGAR,
  TEAM_MIN_PLATSER,
  TEAM_PLATS_PRIS_SEK,
  TRIAL_BOLAG,
  TRIAL_DAGAR,
} from "@/lib/billing/plans";
import {
  momsbesked,
  SALJARE,
  saljarradenEllerNull,
} from "@/lib/legal/saljare";
import { KONTAKT_EPOST, KONTAKT_MAILTO } from "@/lib/site";

// Varumärket står inte i titeln: `title.template` i rotlayouten lägger på
// "— Kundnytt" åt alla undersidor, och den här raden gav därför
// "Allmänna villkor — Kundnytt — Kundnytt" i fliken och i sökresultatet.
export const metadata: Metadata = {
  title: "Allmänna villkor",
  description:
    "Avtalsvillkoren för Kundnytt: abonnemang, öppet köp, uppsägning och ansvar.",
  alternates: { canonical: "/villkor" },
};

/**
 * Allmänna villkor. Tillkom med betalningen — en gratistjänst behöver husregler,
 * en betaltjänst behöver ett avtal.
 *
 * Samma princip som integritetspolicyn: sidan beskriver vad tjänsten faktiskt
 * gör. Priserna och kampanjvillkoren läses ur `lib/billing/plans.ts` så att
 * villkoren inte kan visa andra tal än de kassan tar betalt.
 *
 * Ångerrätten är medvetet generösare än lagens minimum: distansavtalslagen ger
 * konsumenter 14 dagar, vi ger **alla** kunder 14 dagars öppet köp med full
 * återbetalning. Det är enklare att lova en sak till alla än att hålla isär
 * konsument och näringsidkare i två regelverk — och en kund som fick pengarna
 * tillbaka utan bråk berättar det för fler än en som förlorade en paragraftvist.
 */

const UPPDATERAD = "12 augusti 2026";

function Avsnitt({
  rubrik,
  children,
}: {
  rubrik: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-medium text-ink">
        {rubrik}
      </h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-ink-mild">
        {children}
      </div>
    </section>
  );
}

export default function VillkorPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-2xl font-semibold text-ink">
        Allmänna villkor
      </h1>
      <p className="mt-2 text-sm text-ink-svag">
        Senast uppdaterade {UPPDATERAD}.
      </p>

      <Avsnitt rubrik="Tjänsten och vem som säljer den">
        <p>
          Kundnytt bevakar de bolag du väljer och skickar ett mejl på morgonen
          när något hänt: nyhetsartiklar från svensk press och branschmedia,
          och jobbannonser som tyder på expansion.
        </p>
        <p>
          {/*
            Säljaruppgifterna kommer ur `lib/legal/saljare.ts` och skrivs inte
            in här. E-handelslagen § 8 kräver namn, organisationsnummer och
            geografisk adress, och kravet gäller den som *faktiskt* säljer —
            en uppgift som skrivits in för hand här och sedan ändrats i
            registret hade blivit fel utan att någon märkt det.
          */}
          Tjänsten tillhandahålls av{" "}
          <strong>{saljarradenEllerNull() ?? SALJARE.namn}</strong>{" "}
          (&quot;vi&quot;). Frågor, reklamationer och ärenden om ångerrätt går
          till{" "}
          <a className="underline underline-offset-4" href={KONTAKT_MAILTO}>
            {KONTAKT_EPOST}
          </a>
          .
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Konto och prenumeration">
        <p>
          Ett konto är gratis att skapa och börjar med en gratis provperiod
          (se nästa avsnitt). Efter provperioden krävs en prenumeration för
          att bevaka bolag: {PLANS.START.namn} ({PLANS.START.bolag} bolag,{" "}
          {PLANS.START.prisSek} kr/mån) eller {PLANS.PROFFS.namn} (
          {PLANS.PROFFS.bolag} bolag, {PLANS.PROFFS.prisSek} kr/mån).
          Prenumerationen löper månadsvis och förnyas automatiskt tills den
          sägs upp. Priserna anges i svenska kronor.
        </p>
        <p>
          <strong>Moms.</strong> {momsbesked()} Det pris du ser på prissidan är
          alltså det belopp som dras.
        </p>
        <p>
          Du kan handla som privatperson eller för ett företags räkning — valet
          görs i kassan, där företag även kan ange organisationsnummer för
          kvittot.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Gratis provperiod">
        <p>
          Nya konton får en gratis provperiod på{" "}
          <strong>{TRIAL_DAGAR} dagar</strong> som startar automatiskt när
          kontot skapas. Under provperioden ingår hela tjänsten med bevakning
          av upp till {TRIAL_BOLAG} bolag. Inget betalkort behövs, ingenting
          debiteras, och provperioden övergår aldrig automatiskt i en betald
          prenumeration.
        </p>
        <p>
          När provperioden löper ut pausas bevakningen och morgonmejlen tills
          du tecknar en prenumeration. Ditt konto, dina bolag och din historik
          finns kvar och återupptas när en plan valts. Provperioden gäller en
          gång per kund, och vi kan ändra eller avsluta erbjudandet om
          provperiod för nya konton utan att det påverkar redan startade
          provperioder.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Team">
        <p>
          Ett team är en gemensam prenumeration för flera användare:{" "}
          {TEAM_PLATS_PRIS_SEK} kr per plats och månad, minst{" "}
          {TEAM_MIN_PLATSER} platser. Varje plats ger {TEAM_BOLAG_PER_PLATS}{" "}
          bolag till en pott som teamets medlemmar delar på. Varje medlem har
          sin egen bolagslista och sitt eget konto; det som delas är
          betalningen och potten.
        </p>
        <p>
          Den som tecknar teamet är dess ägare och ansvarar för betalningen,
          platserna och medlemmarna. Ägaren kan bjuda in och ta bort
          medlemmar och överlåta ägarskapet till en annan medlem. När en
          medlem lämnar eller tas bort behåller personen sitt konto och sina
          bevakningar, men bevakningen pausas tills en egen prenumeration
          tecknas — ingenting raderas. Fler platser kan köpas när som helst
          och debiteras för återstoden av perioden; färre platser gäller från
          nästa förnyelse.
        </p>
        <p>
          Team kan betalas med kort eller mot faktura med{" "}
          {TEAM_FAKTURA_DAGAR} dagars betalningsvillkor. Vid utebliven
          betalning pausas bevakningen för teamets alla medlemmar tills
          betalningen är löst.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Betalning">
        <p>
          Betalningen hanteras av Stripe, som tar kortbetalningar åt oss.
          Kortuppgifter anges hos Stripe och når aldrig våra servrar. Kvitton
          skickas per mejl, och kort, kvitton och planbyten hanterar du själv i
          kundportalen som nås från kontosidan.
        </p>
        <p>
          Misslyckas en förnyelse försöker Stripe igen några gånger innan
          prenumerationen avslutas. Under tiden fortsätter bevakningen — den
          stängs inte samma morgon som ett kort går ut.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Öppet köp och ångerrätt">
        <p>
          Du har <strong>14 dagars öppet köp</strong> från första betalningen:
          ångrar du dig inom två veckor återbetalar vi hela beloppet, utan
          frågor. Det gäller alla kunder — privatpersoner och företag — och är
          mer än distansavtalslagens ångerrätt kräver. Mejla oss så ordnar vi
          återbetalningen inom några dagar.
        </p>
        <p>
          Genom att teckna prenumerationen samtycker du till att tjänsten
          börjar levereras direkt under ångerfristen.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Uppsägning">
        <p>
          Ingen bindningstid. Du säger upp när som helst i kundportalen, och
          prenumerationen gäller då till slutet av den betalda perioden. Redan
          betald månad återbetalas inte (utom inom öppet köpet ovan). Vid
          uppsägning behålls ditt konto och dina bevakningar, men bevakningen
          pausas tills en ny prenumeration tecknas.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Kampanjpriser">
        <p>
          Kampanjkoder ger det pris och den period som anges där koden delas
          ut. Den nuvarande kampanjen ger de {KAMPANJ_MAX_TOTALT} första
          kunderna rabatterat pris i {KAMPANJ_MANADER} månader, därefter
          ordinarie pris. En kod kan inte lösas in i efterhand eller kombineras
          med andra erbjudanden.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Prisändringar">
        <p>
          Ändrar vi priserna meddelas du per mejl minst 30 dagar innan
          ändringen påverkar din prenumeration. Vill du inte fortsätta till det
          nya priset säger du upp innan det träder i kraft.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Tjänstens innehåll och ansvar">
        <p>
          Mejlen sammanställer material från tredje part — tidningar,
          nyhetssajter och Arbetsförmedlingens platsbank — och länkar alltid
          till källan. Vi ansvarar inte för innehållet i länkade artiklar, och
          kan inte garantera att varje nyhet om varje bolag fångas: bevakningen
          bygger på de källor som är tillgängliga för oss.
        </p>
        <p>
          Tjänsten tillhandahålls i befintligt skick. Vårt sammanlagda ansvar
          gentemot dig är begränsat till vad du betalat för tjänsten de senaste
          tolv månaderna. Ingenting i de här villkoren inskränker rättigheter
          du har enligt tvingande konsumentlagstiftning.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Personuppgifter">
        <p>
          Hur vi hanterar dina uppgifter — och vad Stripe ser vid betalningen —
          beskrivs i{" "}
          <Link className="underline underline-offset-4" href="/integritetspolicy">
            integritetspolicyn
          </Link>
          .
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Ändringar i villkoren">
        <p>
          Ändras villkoren väsentligt meddelas du per mejl innan ändringen
          börjar gälla. Fortsatt användning efter det räknas som godkännande;
          vill du inte godkänna säger du upp prenumerationen.
        </p>
      </Avsnitt>

      {}
      <Avsnitt rubrik="Tvist och tillämplig lag">
        <p>
          Svensk lag gäller för avtalet.
        </p>
        <p>
          Är du <strong>konsument</strong> och vi inte kommer överens kan du
          vända dig till{" "}
          <a
            className="underline underline-offset-4"
            href="https://www.arn.se"
            target="_blank"
            rel="noreferrer"
          >
            Allmänna reklamationsnämnden (ARN)
          </a>
          , Box 174, 101 23 Stockholm. Vi följer ARN:s rekommendationer. Du kan
          också få kostnadsfri vägledning av{" "}
          <a
            className="underline underline-offset-4"
            href="https://www.hallakonsument.se"
            target="_blank"
            rel="noreferrer"
          >
            Hallå konsument
          </a>{" "}
          eller av konsumentvägledningen i din kommun.
        </p>
        <p>
          Tvist som inte löses på annat sätt prövas av svensk allmän domstol.
        </p>
      </Avsnitt>

      <p className="mt-10 text-sm text-ink-svag">
        <Link className="underline underline-offset-4" href="/">
          Tillbaka till startsidan
        </Link>
      </p>
    </main>
  );
}
