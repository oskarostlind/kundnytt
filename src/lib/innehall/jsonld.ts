import { SITE_URL } from "@/lib/site";
import {
  ORGANISATION_ID,
  WEBBPLATS_ID,
  faqNod,
  organisationNod,
} from "@/lib/structuredData";
import { SEKTIONER, hubbSokvag, sokvag } from "@/lib/innehall";
import type { Innehallssida, Sektion } from "@/lib/innehall/typer";
import { renText } from "@/lib/innehall/text";

/**
 * Strukturerad data för innehållssidorna, hubbarna och Om-sidan.
 *
 * Ett `@graph` per sida, och allt pekar på samma Organization via
 * `ORGANISATION_ID`. Texterna kommer ur samma objekt som sidan renderas
 * från, tvättade med `renText` — schemat kan alltså inte påstå något sidan
 * inte säger.
 */

const KONTEXT = "https://schema.org";

function absolut(sokvag: string): string {
  return sokvag === "/" ? `${SITE_URL}/` : `${SITE_URL}${sokvag}`;
}

/** Kundnytt › Sektion (› Sida). */
function brodsmulor(sektion: Sektion, sida?: Innehallssida) {
  const leden = [
    { namn: "Kundnytt", url: absolut("/") },
    { namn: SEKTIONER[sektion].namn, url: absolut(hubbSokvag(sektion)) },
    ...(sida ? [{ namn: sida.h1, url: absolut(sokvag(sida)) }] : []),
  ];
  const sista = leden[leden.length - 1].url;
  return {
    "@type": "BreadcrumbList",
    "@id": `${sista}#brodsmulor`,
    itemListElement: leden.map((led, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: led.namn,
      item: led.url,
    })),
  };
}

export function buildSidaJsonLd(sida: Innehallssida) {
  const url = absolut(sokvag(sida));
  return {
    "@context": KONTEXT,
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#artikel`,
        headline: sida.h1,
        description: sida.beskrivning,
        // Ingen separat publiceringshistorik finns — sidan skrevs och
        // uppdaterades samma dag tills något annat sägs.
        datePublished: sida.uppdaterad,
        dateModified: sida.uppdaterad,
        inLanguage: "sv-SE",
        author: { "@id": ORGANISATION_ID },
        publisher: { "@id": ORGANISATION_ID },
        mainEntityOfPage: url,
        isPartOf: { "@id": WEBBPLATS_ID },
        abstract: renText(sida.svar),
      },
      brodsmulor(sida.sektion, sida),
      faqNod(sida.faq, url),
    ],
  };
}

export function buildHubbJsonLd(sektion: Sektion, sidor: Innehallssida[]) {
  const url = absolut(hubbSokvag(sektion));
  return {
    "@context": KONTEXT,
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#sida`,
        url,
        name: SEKTIONER[sektion].h1,
        description: SEKTIONER[sektion].beskrivning,
        inLanguage: "sv-SE",
        isPartOf: { "@id": WEBBPLATS_ID },
        publisher: { "@id": ORGANISATION_ID },
        breadcrumb: { "@id": `${url}#brodsmulor` },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: sidor.map((sida, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: absolut(sokvag(sida)),
            name: sida.h1,
          })),
        },
      },
      brodsmulor(sektion),
    ],
  };
}

export function buildOmJsonLd() {
  const url = absolut("/om");
  return {
    "@context": KONTEXT,
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": `${url}#sida`,
        url,
        name: "Om Kundnytt",
        inLanguage: "sv-SE",
        isPartOf: { "@id": WEBBPLATS_ID },
        about: { "@id": ORGANISATION_ID },
        mainEntity: { "@id": ORGANISATION_ID },
      },
      organisationNod({ medGrundare: true }),
    ],
  };
}
