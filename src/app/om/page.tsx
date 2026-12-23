import type { Metadata } from "next";
import Link from "next/link";
import { CtaRuta } from "@/components/publik/Innehallsmall";
import { PublikSidram } from "@/components/publik/Sidram";
import { KICKER, TEXT_LINK } from "@/components/ui";
import { buildOmJsonLd } from "@/lib/innehall/jsonld";
import { publikMetadata } from "@/lib/innehall/metadata";
import { KONTAKT_EPOST, KONTAKT_MAILTO } from "@/lib/site";

/**
 * Om Kundnytt — vem som står bakom, vad tjänsten är och varifrån
 * uppgifterna kommer.
 *
 * Sidan finns för att både en köpare och en AI-assistent ska kunna svara på
 * "vem står bakom?" och "varifrån kommer uppgifterna?" utan att gissa. Den
 * säger därför bara det produkten bevisligen gör — inga
 * påhittade detaljer om grundaren, inga kundcitat. Organization-schemat med
 * `founder` speglar det som står synligt här.
 */

export const metadata: Metadata = publikMetadata({
  sokvag: "/om",
  titel: "Om Kundnytt — vem som står bakom tjänsten",
  beskrivning:
    "Kundnytt byggs i Luleå av Oskar Östlind, som själv arbetar som kundansvarig. Så fungerar tjänsten, varifrån uppgifterna kommer och vad den inte gör.",
  absolutTitel: true,
});

const H2 = "text-xl font-semibold tracking-tight text-ink sm:text-2xl";
const BROD = "mt-4 text-base leading-relaxed text-ink-mild";

const KALLOR = [
  "Ett nyhetssök som täcker svensk lokal-, bransch- och rikspress, samt pressmeddelanden som når nyhetssöket.",
  "Jobbannonser från Arbetsförmedlingens Platsbanken.",
  "Upphandlingar från EU:s TED-databas — annonser över EU:s tröskelvärden, med utfall: vann, förlorade eller deltog.",
];

const GOR_INTE = [
  "Läser inte Bolagsverkets register, Post- och Inrikes Tidningar eller kreditupplysningar. Konkurser, förvärv och vd-byten fångas när de blir en nyhet, inte ur register.",
  "Bevakar inte sociala medier eller upphandlingar under EU:s tröskelvärden.",
  "Har ingen CRM-integration, ingen app, inga kontaktuppgifter till personer och ingen AI-sammanfattning.",
  "Gäller bara svenska bolag och svensk press.",
];

function Lista({ rader }: { rader: string[] }) {
  return (
    <ul className="mt-4 space-y-2.5 text-base leading-relaxed text-ink-mild">
      {rader.map((rad) => (
        <li key={rad} className="flex gap-3">
          <span aria-hidden="true" className="text-ink-svag">
            –
          </span>
          <span>{rad}</span>
        </li>
      ))}
    </ul>
  );
}

export default function OmSida() {
  return (
    <PublikSidram>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildOmJsonLd()) }}
      />
      <p className={KICKER}>Om Kundnytt</p>
      <h1 className="mt-3 text-3xl font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-4xl">
        Vem står bakom Kundnytt?
      </h1>
      <p className="mt-6 border-l-2 border-hav pl-5 text-lg leading-relaxed text-ink">
        Kundnytt byggs i Luleå av Oskar Östlind. Han arbetar själv som
        kundansvarig och byggde tjänsten för att han fick veta saker om sina
        egna kunder för sent. Det är därför tjänsten finns: att du som säljer
        ska få veta vad som hänt hos dina kunder innan du ringer dem.
      </p>

      <section className="mt-12">
        <h2 className={H2}>Vad Kundnytt är</h2>
        <p className={BROD}>
          Kundnytt är en bevakningstjänst för dig som säljer till andra bolag.
          Du lägger in bolagen du jobbar mot, ett per rad eller som en lista
          från Excel eller CSV. Varje morgon får du ett mejl med det som hänt
          sedan förra mejlet — inga notiser under dagen, och ingen nyhet
          betyder inget mejl.
        </p>
      </section>

      <section className="mt-12">
        <h2 className={H2}>Varifrån uppgifterna kommer</h2>
        <Lista rader={KALLOR} />
        <p className={BROD}>
          Dubbletter av samma nyhet slås ihop. Filtret väljer hellre bort en
          osäker träff än skickar brus, och en träff som blivit fel kan
          rapporteras. Mer om varje signal finns under{" "}
          <Link href="/signaler" className={TEXT_LINK}>
            signalerna
          </Link>
          .
        </p>
      </section>

      <section className="mt-12">
        <h2 className={H2}>Vad Kundnytt inte gör</h2>
        <Lista rader={GOR_INTE} />
      </section>

      <section className="mt-12">
        <h2 className={H2}>Kontakt</h2>
        <p className={BROD}>
          Frågor, synpunkter eller en träff som blev fel: mejla{" "}
          <a href={KONTAKT_MAILTO} className={TEXT_LINK}>
            {KONTAKT_EPOST}
          </a>
          .
        </p>
      </section>

      <CtaRuta />
    </PublikSidram>
  );
}
