/**
 * Vilka texter på de publika sidorna som går att ändra i sitecms.
 *
 * Filen är den enda sanningen om fälten och deras standardtexter. Den läses
 * på två ställen:
 *
 *  1. `sitecms.config.ts` i projektroten, som `sitecms-next sync` skickar till
 *     sitecms före varje bygge. Nya fält skapas där med texten nedan som
 *     startvärde; befintliga värden skrivs aldrig över.
 *  2. `lib/cms/content.ts`, som faller tillbaka på samma text när ett fält är
 *     tomt eller sitecms inte svarar. Sidan ser då ut exakt som innan CMS:et
 *     kopplades in — ett nere CMS får aldrig bli en trasig startsida.
 *
 * Inga importer här, och inget annat än typannoteringar: CLI:t läser filen
 * med Nodes inbyggda typstrippning, utan Next och utan `@/`-alias.
 *
 * ## Platshållare och markering
 *
 * Priser och gränser bor i `lib/billing/plans.ts` och skrivs aldrig in som
 * siffror i CMS:et — en text i panelen får inte kunna lova ett annat pris än
 * kassan tar betalt. I stället skrivs `{startPris}`, `{trialDagar}` osv., och
 * fylls i från koden vid rendering (se `PLATSHALLARE` i `content.ts`).
 *
 * `**fet**` och `[länktext](/sökväg)` fungerar i alla textfält. Mer än så
 * tolkas inte — texten renderas som React-noder, aldrig som HTML.
 */

export type CmsBlockType = "text" | "richtext" | "image";

export interface CmsFalt {
  key: string;
  type?: CmsBlockType;
  label?: string;
  help?: string;
  default?: string;
}

export interface CmsSida {
  slug: string;
  title: string;
  description?: string;
  blocks: CmsFalt[];
}

const PLATSHALLAR_HJALP =
  "Siffror skrivs som platshållare, t.ex. {trialDagar} eller {startPris} — de fylls i automatiskt från prislistan. **fet** och [länk](/priser) fungerar.";

export const CMS_SIDOR: CmsSida[] = [
  {
    slug: "home",
    title: "Startsida",
    description: "kundnytt.se — det en besökare möter först.",
    blocks: [
      {
        key: "hero.kicker",
        label: "Överrubrik",
        default: "Omvärldsbevakning för kundansvariga",
      },
      {
        key: "hero.rubrik",
        label: "Huvudrubrik",
        default: "Få veta när det händer något hos dina kunder",
      },
      {
        key: "hero.ingress",
        label: "Ingress",
        default:
          "Lägg in bolagen du jobbar mot. Varje morgon kommer ett mejl om de dykt upp i svensk nyhetsmedia — förvärv, konkurser, expansioner, ägarbyten.",
      },
      {
        key: "hero.provperiod",
        label: "Rad om provperiod och pris",
        help: PLATSHALLAR_HJALP,
        default:
          "Nya konton provar gratis i {trialDagar} dagar — hela tjänsten, inget kort behövs, och provperioden startar direkt när kontot skapas. Därefter kostar bevakningen från {startPris} kr i månaden, med 14 dagars öppet köp.",
      },
      {
        key: "exempel.bolag",
        label: "Exempelklipp: bolagsnamn",
        help: "Pressklippet till höger i hjälten (syns bara på stor skärm). Ett påhittat exempel — använd aldrig en riktig kund.",
        default: "Nordfjord Mekaniska AB",
      },
      {
        key: "exempel.rubrik",
        label: "Exempelklipp: rubrik",
        default:
          "Nordfjord Mekaniska förvärvar konkurrent — dubblar kapaciteten i Hudiksvall",
      },
      {
        key: "exempel.text",
        label: "Exempelklipp: text",
        default:
          "Verkstadsbolaget tar över Exempelby Svets & Smide och söker samtidigt tolv nya montörer till anläggningen…",
      },
      {
        key: "exempel.kalla",
        label: "Exempelklipp: källrad",
        default: "Hudiksvalls Tidning · i morse 06:12",
      },
      {
        key: "punkt1.rubrik",
        label: "Punkt 1: rubrik",
        default: "Lokalpressen, inte bara riksmedia",
      },
      {
        key: "punkt1.text",
        label: "Punkt 1: text",
        default:
          "De stora nyhetstjänsterna indexerar Dagens industri och SVT. Det är Ljusdals-Posten och Metal Supply som först skriver om att din kund köpt upp en konkurrent.",
      },
      {
        key: "punkt2.rubrik",
        label: "Punkt 2: rubrik",
        default: "Ett mejl på morgonen",
      },
      {
        key: "punkt2.text",
        label: "Punkt 2: text",
        default:
          "Inga notiser under dagen, ingen instrumentpanel att komma ihåg att öppna. Bara det som hänt sedan igår, i inkorgen.",
      },
      {
        key: "punkt3.rubrik",
        label: "Punkt 3: rubrik",
        default: "Jobbannonser räknas som nyheter",
      },
      {
        key: "punkt3.text",
        label: "Punkt 3: text",
        default:
          "Ett bolag som rekryterar tio personer till en ny ort har expanderat, även om ingen tidning skrivit om det än.",
      },
    ],
  },
  {
    slug: "priser",
    title: "Priser",
    description:
      "kundnytt.se/priser — själva priserna kommer från prislistan i koden och ändras inte här.",
    blocks: [
      { key: "intro.rubrik", label: "Rubrik", default: "Priser" },
      {
        key: "intro.text",
        label: "Ingress",
        help: PLATSHALLAR_HJALP,
        default:
          "Nya konton börjar med **{trialDagar} dagar gratis** — hela tjänsten, upp till {trialBolag} bolag, inget kort behövs. Provperioden startar direkt när du skapar kontot. Därefter väljer du efter hur många bolag du vill bevaka: båda planerna innehåller allt, skillnaden är storleken på portföljen.",
      },
      {
        key: "ingar",
        label: "Det som ingår i alla planer",
        help: "En rad per punkt.",
        default: [
          "Ett mejl varje morgon med det som hänt",
          "Lokalpress och branschmedia, inte bara riksnyheter",
          "Jobbannonser som expansionssignal",
          "Importera hela kundlistan från Excel",
          "Avsluta när du vill — ingen bindningstid",
        ].join("\n"),
      },
      {
        key: "team.text",
        label: "Team: beskrivning",
        help: PLATSHALLAR_HJALP,
        default:
          "En faktura, en ägare, minst {teamMinPlatser} platser. Varje medlem har sin egen bolagslista, och varje plats bidrar med {teamBolagPerPlats} bolag till en gemensam pott. Betala med kort eller mot faktura med {teamFakturaDagar} dagars villkor.",
      },
      {
        key: "villkor.oppet-kop",
        label: "Villkor: öppet köp",
        help: PLATSHALLAR_HJALP,
        default:
          "**Öppet köp i 14 dagar.** Ångrar du dig inom två veckor får du pengarna tillbaka, utan frågor. Därefter månadsvis förnyelse som du avslutar när du vill — prenumerationen gäller då till periodens slut.",
      },
      {
        key: "villkor.kampanj",
        label: "Villkor: kampanjkod",
        help: PLATSHALLAR_HJALP,
        default:
          "Har du en kampanjkod anger du den innan du går till kassan. Kampanjpriset gäller i {kampanjManader} månader, därefter ordinarie pris. I kassan kan du välja att handla som företag och ange organisationsnummer.",
      },
      {
        key: "villkor.betalning",
        label: "Villkor: betalning",
        help: PLATSHALLAR_HJALP,
        default:
          "Betalningen hanteras av Stripe. Kortuppgifter når aldrig våra servrar. Villkoren i sin helhet finns på [villkorssidan](/villkor).",
      },
    ],
  },
  {
    slug: "nyheter",
    title: "Nyheter",
    description:
      "kundnytt.se/nyheter — listan över inlägg. Själva inläggen skrivs under Inlägg.",
    blocks: [
      { key: "rubrik", label: "Rubrik", default: "Nyheter" },
      {
        key: "ingress",
        label: "Ingress",
        default: "Vad som är nytt i Kundnytt — och hur andra kundansvariga använder det.",
      },
      {
        key: "tomt",
        label: "Text när inga inlägg finns",
        default: "Inga inlägg ännu.",
      },
    ],
  },
];
