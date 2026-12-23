import type { Metadata } from "next";
import Link from "next/link";
import { BYLINE, TEXT_LINK } from "@/components/ui";
import { SALJARE, saljarradenEllerNull } from "@/lib/legal/saljare";
import { KONTAKT_EPOST, KONTAKT_MAILTO } from "@/lib/site";

// Utan varumärke i strängen — `title.template` i rotlayouten lägger på det, och
// "Integritetspolicy — Kundnytt — Kundnytt" var vad besökaren fick.
export const metadata: Metadata = {
  title: "Integritetspolicy",
  description:
    "Vilka personuppgifter Kundnytt behandlar, varför, hur länge de sparas och hur du får ut eller raderar dem.",
  alternates: { canonical: "/integritetspolicy" },
};

/**
 * Personuppgiftspolicy. Sista GDPR-kravet före öppen registrering.
 *
 * Skriven för att beskriva vad tjänsten **faktiskt** gör, inte för att täcka
 * varje tänkbar framtida behandling. En policy som lovar mindre än koden gör är
 * värdelös; en som lovar mer än koden gör är en lögn. Ändras behandlingen ska
 * den här sidan ändras i samma commit.
 *
 * Två saker är medvetet konkreta i stället för svepande: att bevakningslistan
 * kan vara affärskänslig, och att artiklarnas innehåll kommer från tredje part.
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
    <section className="mt-10 border-t border-linje-svag pt-8">
      <h2 className="text-lg font-semibold tracking-tight text-ink">
        {rubrik}
      </h2>
      {/* Betoningar (<strong>) lyfts en färgnivå — hierarki med vikt + färg. */}
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-mild [&_strong]:font-medium [&_strong]:text-ink">
        {children}
      </div>
    </section>
  );
}

export default function IntegritetspolicyPage() {
  return (
    <div className="min-h-full bg-papper">
      <main className="mx-auto max-w-2xl px-6 py-12 sm:py-16">
        {/* Tidningens flagga ovanför dokumentet, med vägen tillbaka bredvid. */}
        <div className="flex items-baseline justify-between gap-4">
          <Link
            href="/"
            className="text-lg font-semibold tracking-tight text-ink"
          >
            Kundnytt<span className="text-hav">.</span>
          </Link>
          <Link href="/" className={`${TEXT_LINK} text-sm`}>
            Tillbaka till startsidan
          </Link>
        </div>

        <h1 className="mt-10 text-2xl font-semibold tracking-tight text-ink">
          Integritetspolicy
        </h1>
        <p className={`mt-3 ${BYLINE}`}>Senast uppdaterad {UPPDATERAD}.</p>

      <Avsnitt rubrik="Vem som ansvarar">
        <p>
          Personuppgiftsansvarig är{" "}
          {saljarradenEllerNull() ?? SALJARE.namn}. Frågor om dina uppgifter,
          eller begäran om registerutdrag, går till{" "}
          <a
            className={TEXT_LINK}
            href={KONTAKT_MAILTO}
          >
            {KONTAKT_EPOST}
          </a>
          .
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Vad vi lagrar">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Din mejladress.</strong> Den är både ditt användarnamn och
            adressen bevakningarna skickas till.
          </li>
          <li>
            <strong>Namnen på de bolag du bevakar.</strong>
          </li>
          <li>
            <strong>Rubriker, ingresser och länkar</strong> till artiklar och
            jobbannonser som matchat dina bevakningar, samt om du markerat dem
            som intressanta eller ointressanta.
          </li>
          <li>
            <strong>Ditt lösenord, i hashad form.</strong> Vi lagrar aldrig
            lösenordet självt utan en scrypt-hash av det — en beräkning som
            inte går att vända. Vi kan därför inte se ditt lösenord, och kan
            inte skicka det till dig om du glömt det; du får sätta ett nytt.
          </li>
          <li>
            <strong>Inloggningssessioner</strong> och en tillfällig logg över
            inloggningsförsök och begärda mejl, som används för att förhindra
            missbruk.
          </li>
          <li>
            <strong>Prenumerationens status</strong> för den som betalar: vald
            plan, om den är aktiv och när perioden löper ut. Kortuppgifter
            hanteras av Stripe och når aldrig våra servrar.
          </li>
        </ul>
        <p>
          Vi samlar inte in besöksstatistik och använder inga spårningskakor.
          De enda kakor tjänsten sätter är nödvändiga för att den ska fungera:
          en för din inloggningssession, och — bara för tjänstens eget
          administratörskonto — en för granskningsläget. Sådana kakor kräver
          inget samtycke enligt lagen om elektronisk kommunikation, och därför
          finns här ingen kakruta att klicka bort.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Varför, och med vilken rättslig grund">
        <p>
          Uppgifterna behandlas för att kunna leverera tjänsten du bett om,
          alltså <strong>fullgörande av avtal</strong> enligt artikel 6.1 b i
          dataskyddsförordningen. Loggen över inloggningsförsök behandlas med
          stöd av <strong>berättigat intresse</strong> enligt artikel 6.1 f — att
          hindra lösenordsgissning, och att hindra att någon skickar oönskade
          mejl till andra genom att skriva in deras adress hos oss.
        </p>
        <p>
          Betalningsunderlaget sparas med stöd av en{" "}
          <strong>rättslig förpliktelse</strong> enligt artikel 6.1 c — se
          &quot;Hur länge&quot; nedan.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Din bevakningslista kan vara känslig">
        <p>
          Listan över bolag du följer säger något om vilka kunder eller
          affärsmöjligheter du arbetar med. Det är inte en personuppgift i
          lagens mening, men det kan vara affärskänsligt. Vi delar den inte med
          någon, säljer den inte, och använder den inte till något annat än att
          söka nyheter åt dig.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Vilka som får se uppgifterna">
        <p>Tjänsten körs hos ett fåtal underleverantörer:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Vercel</strong> — drift av applikationen.
          </li>
          <li>
            <strong>Neon</strong> — databasen där uppgifterna lagras.
          </li>
          <li>
            {/*
              Namngiven, inte omskriven. En underleverantör som bara beskrivs
              med sin funktion går inte att kontrollera för den registrerade,
              och artikel 13.1 e handlar om just kontrollerbarhet.
            */}
            <strong>Resend</strong> — skickar verifieringslänkar och
            morgonmejl, och behandlar därmed din mejladress och innehållet i
            mejlen.
          </li>
          <li>
            <strong>Stripe</strong> — hanterar betalningar för den som tecknar
            en prenumeration. Kortuppgifter anges direkt hos Stripe och når
            aldrig våra servrar; vi ser och lagrar endast prenumerationens
            status, plan och betalperiod. Stripe är självständigt
            personuppgiftsansvarig för själva betalningen, se{" "}
            <a
              className="underline underline-offset-4"
              href="https://stripe.com/privacy"
              target="_blank"
              rel="noreferrer"
            >
              Stripes integritetspolicy
            </a>
            .
          </li>
        </ul>
        <p>
          Vi lämnar inte ut uppgifter till någon annan, utom när lag kräver det.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Var uppgifterna finns">
        <p>
          Databasen och mejlutskicken ligger inom EU. Delar av driften kan ske
          hos leverantörer med verksamhet utanför EU/EES, och sker då med stöd av
          EU-kommissionens standardavtalsklausuler.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Hur länge">
        <p>
          Så länge du har ett konto. Raderar du kontot försvinner allt
          omedelbart och permanent — mejladress, bevakningar, sparade artiklar
          och jobbannonser. Vi har ingen säkerhetskopia att återställa från.
          Loggen över inloggningsförsök rensas löpande och sparas som längst en
          timme.
        </p>
        <p>
          {/*
            Undantaget måste stå här. Löftet "allt försvinner permanent" var
            osant för den som betalat: bokföringslagen 7 kap. 2 § kräver att
            räkenskapsinformation sparas i sju år, och en policy som lovar mer
            än lagen tillåter är ett löfte som måste brytas.
          */}
          <strong>Ett undantag:</strong> har du betalat för tjänsten måste
          underlaget för betalningen sparas i sju år enligt bokföringslagen.
          Det underlaget — belopp, datum, kundnummer och de uppgifter du
          lämnade i kassan — ligger hos Stripe och raderas inte när du raderar
          kontot. Det är en rättslig förpliktelse enligt artikel 6.1 c i
          dataskyddsförordningen, och den går inte att invända mot.
        </p>
      </Avsnitt>

      {}
      <Avsnitt rubrik="När du lägger in andras uppgifter">
        <p>
          Bolagen du bevakar är normalt juridiska personer, och deras namn är
          inte personuppgifter. Men en <strong>enskild firma</strong> bär ofta
          innehavarens namn, och lägger du in ett sådant bolag behandlar vi en
          personuppgift <em>för din räkning</em>. Då är du
          personuppgiftsansvarig och vi är ditt personuppgiftsbiträde.
        </p>
        <p>
          I den rollen behandlar vi uppgiften bara för att söka nyheter åt dig,
          bara så länge bevakningen finns kvar, och aldrig för egna ändamål.
          Behöver din organisation ett skriftligt personuppgiftsbiträdesavtal
          skickar vi ett på begäran — mejla adressen ovan.
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Dina rättigheter">
        <p>
          Du har rätt att få veta vad vi lagrar, få det rättat, få det raderat,
          och få ut det i ett maskinläsbart format. Två av dem gör du själv
          direkt i tjänsten, under <strong>Konto och data</strong>: ladda ner
          allt som JSON, eller radera kontot. Övriga begäranden hanteras via
          mejladressen ovan.
        </p>
        <p>
          Är du missnöjd med hur vi hanterar dina uppgifter kan du klaga hos{" "}
          <a
            className={TEXT_LINK}
            href="https://www.imy.se"
            target="_blank"
            rel="noreferrer"
          >
            Integritetsskyddsmyndigheten
          </a>
          .
        </p>
      </Avsnitt>

      <Avsnitt rubrik="Om innehållet i mejlen">
        <p>
          Nyhetsrubriker och länkar hämtas från offentliga nyhetsflöden, och
          jobbannonser från Arbetsförmedlingens öppna API. Vi ansvarar inte för
          riktigheten i det material tredje part publicerat, och länkarna leder
          till respektive publicists egen sajt.
        </p>
      </Avsnitt>

      <p className="mt-12 border-t border-linje-svag pt-8 text-sm">
        <Link href="/" className={TEXT_LINK}>
          Tillbaka till startsidan
        </Link>
      </p>
      </main>
    </div>
  );
}
