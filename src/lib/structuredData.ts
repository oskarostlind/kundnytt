import { PLANS, TRIAL_DAGAR } from "@/lib/billing/plans";
import { renText } from "@/lib/innehall/text";
import type { Fraga } from "@/lib/innehall/typer";
import { KONTAKT_EPOST, SITE_URL, SOCIALA_PROFILER } from "@/lib/site";

/**
 * Strukturerad data för startsidan.
 *
 * Schema.org-markup är hur Google får veta att den här sidan beskriver en
 * mjukvarutjänst med ett pris, i stället för att gissa ur brödtexten. Det ger
 * ingen ranking i sig, men det är förutsättningen för att prisintervallet ska
 * kunna visas i sökresultatet — och ett resultat med pris i får klicket från
 * ett som inte har det.
 *
 * Vad som medvetet **inte** står här: `aggregateRating` och `review`. Tjänsten
 * har inga recensioner, och påhittade stjärnor är den vanligaste orsaken till
 * en manuell åtgärd från Google — en straffskala som börjar med att all
 * rich-markup tas bort och slutar med avindexering. Fälten läggs till den dag
 * det finns riktiga omdömen att peka på.
 *
 * Priserna läses ur `PLANS` av samma skäl som prissidan gör det: markup som
 * lovar ett annat pris än checkouten tar är både en Google-överträdelse och
 * ett konsumenträttsligt problem.
 */

/**
 * Organisationens id. Varje sida som nämner Kundnytt som författare,
 * utgivare eller leverantör pekar hit i stället för att beskriva
 * organisationen på nytt — då är det en organisation i Googles graf, inte
 * tjugo som råkar heta likadant.
 */
export const ORGANISATION_ID = `${SITE_URL}/#organisation`;

/** Webbplatsens id, för `isPartOf` på undersidorna. */
export const WEBBPLATS_ID = `${SITE_URL}/#webbplats`;

/**
 * Organization-noden. `sameAs` sätts bara när det finns profiler att peka
 * på (se `SOCIALA_PROFILER`). `founder` tas med på Om-sidan, där den står
 * synligt i texten — schema ska spegla sidan, inte berätta mer än den.
 */
export function organisationNod({ medGrundare = false } = {}) {
  return {
    "@type": "Organization",
    "@id": ORGANISATION_ID,
    name: "Kundnytt",
    url: SITE_URL,
    email: KONTAKT_EPOST,
    description:
      "Bevakningstjänst som mejlar kundansvariga när bolagen de följer dyker upp i svensk lokal- och branschpress.",
    areaServed: {
      "@type": "Country",
      name: "Sverige",
    },
    ...(SOCIALA_PROFILER.length > 0 ? { sameAs: SOCIALA_PROFILER } : {}),
    ...(medGrundare
      ? {
          founder: {
            "@type": "Person",
            name: "Oskar Östlind",
            address: {
              "@type": "PostalAddress",
              addressLocality: "Luleå",
              addressCountry: "SE",
            },
          },
        }
      : {}),
  };
}

/**
 * FAQPage ur synliga frågor och svar. Texten tvättas från minimarkeringen
 * med samma tolkare som sidan renderar med, så schemat och sidan säger
 * ordagrant samma sak — Google kräver att FAQ-markup motsvarar synligt
 * innehåll.
 */
export function faqNod(faq: Fraga[], url: string) {
  return {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: "sv-SE",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: renText(f.fraga),
      acceptedAnswer: { "@type": "Answer", text: renText(f.svar) },
    })),
  };
}

/**
 * Korta, belagda fakta om produkten. Står här och inte i
 * en CMS-text: listan är ett påstående om produkten, och den ändras när
 * produkten gör det.
 */
const FUNKTIONER = [
  "Ett mejl varje morgon med det som hänt sedan förra mejlet",
  "Nyhetssök i svensk lokal-, bransch- och rikspress",
  "Jobbannonser från Arbetsförmedlingens Platsbanken",
  "Upphandlingar från EU:s TED-databas med utfall",
  "Import av bolagslistan från Excel eller CSV",
  "Dubbletter av samma nyhet slås ihop",
  "Bolagssida med senaste nytt, rekrytering och upphandlingar",
];

export function buildStartsidaJsonLd({ faq }: { faq?: Fraga[] } = {}) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      organisationNod(),
      {
        "@type": "WebSite",
        "@id": WEBBPLATS_ID,
        url: SITE_URL,
        name: "Kundnytt",
        inLanguage: "sv-SE",
        publisher: { "@id": ORGANISATION_ID },
      },
      {
        "@type": "SoftwareApplication",
        name: "Kundnytt",
        url: SITE_URL,
        // BusinessApplication + WebApplication: tjänsten är en webbapp som
        // säljs till företag, och Google använder kategorin för att avgöra
        // vilka fält som är relevanta.
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "WebApplication",
        operatingSystem: "Webbläsare",
        inLanguage: "sv-SE",
        provider: { "@id": ORGANISATION_ID },
        featureList: FUNKTIONER,
        description: `Lägg in bolagen du jobbar mot och få ett mejl varje morgon när de dyker upp i svensk nyhetsmedia — förvärv, konkurser, expansioner och ägarbyten. ${TRIAL_DAGAR} dagars fri provperiod utan kort.`,
        offers: {
          "@type": "AggregateOffer",
          priceCurrency: "SEK",
          lowPrice: PLANS.START.prisSek,
          highPrice: PLANS.PROFFS.prisSek,
          offerCount: 2,
          offers: [
            {
              "@type": "Offer",
              name: PLANS.START.namn,
              price: PLANS.START.prisSek,
              priceCurrency: "SEK",
              url: `${SITE_URL}/priser`,
            },
            {
              "@type": "Offer",
              name: PLANS.PROFFS.namn,
              price: PLANS.PROFFS.prisSek,
              priceCurrency: "SEK",
              url: `${SITE_URL}/priser`,
            },
          ],
        },
      },
      ...(faq && faq.length > 0 ? [faqNod(faq, `${SITE_URL}/`)] : []),
    ],
  };
}
