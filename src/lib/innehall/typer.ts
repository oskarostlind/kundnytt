/**
 * Kontraktet för de publika innehållssidorna (SEO/GEO).
 *
 * En sida = ett objekt av typen `Innehallssida` i `sidor/<sektion>/<slug>.ts`.
 * Mallen i `components/publik/Innehallsmall.tsx` renderar alla sidor likadant,
 * och samma objekt ger metadata, JSON-LD, sitemap och llms.txt — texten finns
 * alltså på ett ställe och kan inte glida isär mellan markup och schema.
 *
 * Alla textfält (`svar`, `stycken`, `punkter`, `steg.text`, `faq.svar`,
 * tabellceller) får använda `**fet**` och `[länktext](/sökväg)` — samma
 * minimarkering som `CmsText` redan tolkar. Inget annat tolkas.
 *
 * Ren datamodul: inga importer utom typer, ingen IO.
 */

export type Sektion = "anvandning" | "for" | "signaler" | "jamfor" | "guide";

export interface Avsnitt {
  /** Blir en H2. Skriv den som frågan eller påståendet en läsare söker på. */
  rubrik: string;
  stycken?: string[];
  punkter?: string[];
  /** Numrerad arbetsgång. Blir också HowTo-lik lista i markupen. */
  steg?: { rubrik: string; text: string }[];
}

export interface Fraga {
  fraga: string;
  /** Fristående svar, 1–3 meningar, begripligt utan resten av sidan. */
  svar: string;
}

/** Bara för `jamfor`-sidor. Varje påstående om den andra tjänsten ska gå att
    belägga i `kallor` (tjänstens egna publika sidor), kontrollerat `kontrollerad`. */
export interface Jamforelse {
  /** T.ex. "Google Alerts". */
  annan: string;
  rader: { aspekt: string; kundnytt: string; annan: string }[];
  kallor: { namn: string; url: string }[];
  /** ISO-datum då uppgifterna om den andra tjänsten kontrollerades. */
  kontrollerad: string;
  /** När den andra tjänsten är ett bättre val — ärligt, 2–4 punkter. */
  valjAnnanNar: string[];
  valjKundnyttNar: string[];
}

export interface Innehallssida {
  sektion: Sektion;
  /** Bara a–z, 0–9 och bindestreck. Adressen blir `/<sektion>/<slug>`. */
  slug: string;
  /** <title>, högst 55 tecken, utan varumärke (mallen lägger till "— Kundnytt"). */
  titel: string;
  /** Meta description, 120–155 tecken. */
  beskrivning: string;
  /** Vinjetten ovanför rubriken, 2–4 ord. */
  kicker: string;
  h1: string;
  /**
   * Direkt svar på sidans fråga, 40–70 ord. Står först på sidan och är det
   * en AI-assistent ska kunna citera ordagrant: fristående, konkret, med
   * "Kundnytt" som subjekt minst en gång.
   */
  svar: string;
  avsnitt: Avsnitt[];
  /** 3–6 frågor. Blir FAQPage-schema. */
  faq: Fraga[];
  jamforelse?: Jamforelse;
  /** 3–5 interna sökvägar till närliggande sidor, t.ex. "/signaler/konkurs". */
  relaterat: string[];
  /** ISO-datum, visas som "Uppdaterad …" och blir dateModified. */
  uppdaterad: string;
  /** Sökfraserna sidan är skriven för. Renderas inte — dokumentation. */
  sokfraser: string[];
}

export const SEKTIONER: Record<
  Sektion,
  { namn: string; h1: string; beskrivning: string }
> = {
  anvandning: {
    namn: "Användning",
    h1: "Så används Kundnytt",
    beskrivning:
      "Tre vardagslägen där en färsk nyhet om kunden gör skillnad: före kallsamtalet, före kundmötet och i säljteamets veckoavstämning.",
  },
  for: {
    namn: "Branscher",
    h1: "Kundnytt för din bransch",
    beskrivning:
      "Så använder bemanningsföretag, banker och revisionsbyråer, industrileverantörer och försäkringsmäklare bevakningen av sina kundbolag.",
  },
  signaler: {
    namn: "Signaler",
    h1: "Signalerna Kundnytt bevakar",
    beskrivning:
      "Konkurser, upphandlingar, rekryteringar och förvärv — vad varje signal betyder för dig som säljer till bolaget, och hur Kundnytt hittar den.",
  },
  jamfor: {
    namn: "Jämför",
    h1: "Kundnytt jämfört med andra sätt att bevaka kunder",
    beskrivning:
      "Sakliga jämförelser mellan Kundnytt och Google Alerts, Vainu, Upsales och de stora mediebevakningstjänsterna — och när de andra är ett bättre val.",
  },
  guide: {
    namn: "Guider",
    h1: "Guider om säljsignaler och kundbevakning",
    beskrivning:
      "Vad säljsignaler och triggerhändelser är, och hur man håller koll på sina kunder i nyheterna utan att lägga en timme om dagen på det.",
  },
};

/** Alla sidor, i den ordning de ska stå i hubbar, sitemap och llms.txt. */
export const SIDPLAN: Record<Sektion, string[]> = {
  anvandning: ["infor-kallsamtal", "infor-kundmote", "saljteam"],
  for: [
    "bemanning-och-rekrytering",
    "bank-och-revision",
    "industrileverantorer",
    "forsakringsmaklare",
  ],
  signaler: ["konkurs", "upphandling", "rekrytering", "forvarv"],
  jamfor: ["google-alerts", "vainu", "upsales", "mediebevakning"],
  guide: ["saljsignaler", "triggerhandelser", "bevaka-kunder-i-nyheterna"],
};
