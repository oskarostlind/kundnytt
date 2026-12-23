import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "for",
  slug: "forsakringsmaklare",
  titel: "Bevaka företagskunder för försäkringsförmedlare",
  beskrivning:
    "Se förändringar hos företagskunder som ändrar försäkringsbehovet: ny verksamhet, ny anläggning, förvärv, expansion och skador som det skrivs om.",
  kicker: "För försäkringsförmedlare",
  h1: "Bevaka företagskunder: förändringar hos kund som påverkar försäkringen",
  svar: "Kundnytt mejlar dig varje morgon när dina företagskunder dyker upp i svensk press, jobbannonser eller upphandlingar: ny verksamhet, ny anläggning, förvärv, expansion och skador som det skrivs om. Det är sådant som ändrar ett bolags försäkringsbehov, och som du vill veta före förnyelsemötet. Kundnytt är nyhetsbevakning, inte rådgivning.",
  avsnitt: [
    {
      rubrik: "Varför ska en försäkringsförmedlare bevaka sina företagskunder?",
      stycken: [
        "Ett företags försäkringsbehov följer verksamheten. När verksamheten förändras, till exempel genom en ny anläggning, ett förvärv eller fler anställda, ändras också vad som behöver täckas. Det syns sällan i ett förnyelsemöte om ingen berättat.",
        "Förmedlaren som hör av sig när förändringen sker är den som blir rådfrågad. Den som hör av sig vid förnyelsen frågar ofta bara om siffrorna stämmer. Kundnytt hjälper dig att veta när något hänt.",
      ],
    },
    {
      rubrik: "Vilka förändringar hos kunden ändrar försäkringsbehovet?",
      punkter: [
        "**Ny verksamhet eller ny produkt:** kan innebära nya risker som befintliga försäkringar inte är gjorda för.",
        "**Ny anläggning eller utbyggnad:** nya byggnader, maskiner och lager, och ofta flytt av verksamhet under ombyggnad.",
        "**Förvärv och ägarbyte:** ändrar vad som ska försäkras, av vem och under vilket ägarbolag. Läs om [förvärvssignalen](/signaler/forvarv).",
        "**Expansion och rekrytering:** många nya anställda eller en ny ort kan betyda nya behov kring personal och egendom. Jobbannonser från Platsbanken visar yrke och ort.",
        "**Skador som det skrivs om:** en brand, ett vattenläckage eller en olycka som lokaltidningen rapporterar om. Då kan kunden behöva stöd, och du vill inte höra det sist.",
        "**Varsel och nedläggning:** minskad verksamhet kan betyda minskat behov av vissa försäkringar.",
      ],
    },
    {
      rubrik: "Hur ser en vecka med Kundnytt ut för en förmedlare?",
      steg: [
        {
          rubrik: "Morgonmejlet: se vilka kunder som synts",
          text: "En kort lista med det som skrivits om dina kundbolag sedan förra mejlet. Händer inget, kommer inget brus.",
        },
        {
          rubrik: "Före förnyelsemötet: öppna bolagssidan",
          text: "Se senaste nytt, rekrytering och upphandlingar för kunden. Börja med en fråga: ”Jag såg att ni startat en ny linje, har ni gått igenom vad den kräver av försäkringen?”",
        },
        {
          rubrik: "När något hänt: ring snabbt",
          text: "Hör av dig efter en ny anläggning, ett förvärv eller en skada som tidningen rapporterat. Fråga, lyssna och boka tid för en genomgång.",
        },
      ],
    },
    {
      rubrik: "Hur fångar Kundnytt det här, och vad fångas inte?",
      stycken: [
        "Kundnytt söker i svensk lokal-, bransch- och rikspress och i pressmeddelanden som når nyhetssöket. Skador, nya anläggningar och förvärv fångas när de blir en nyhet. Kundnytt läser inte register, och inte sociala medier, så en förändring som ingen skrivit om syns inte.",
        "Kundnytt ger heller inga råd om vad en kund behöver för försäkring eller vad som gäller för dig som förmedlare. Tjänsten visar vad som hänt, och bedömningen gör du.",
      ],
    },
    {
      rubrik: "Vad kostar det för en förmedlare och för ett team?",
      stycken: [
        "Du provar i 14 dagar utan kort, med upp till 200 bolag. Därefter kostar Start 119 kr i månaden för upp till 50 bolag och Proffs 249 kr i månaden för upp till 200 bolag.",
        "För en förmedlarbyrå med flera kundansvariga kostar Team 199 kr per plats och månad, från tre till 50 platser, med en delad pott om 200 bolag per plats och en faktura med 14 dagars betalningsvillkor. Se [priserna](/priser) eller [skapa ett konto](/registrera). Du kan importera kundlistan från Excel eller CSV, upp till 500 bolag per import.",
      ],
    },
  ],
  faq: [
    {
      fraga: "Får jag veta om en kund haft en brand eller skada?",
      svar: "Om en tidning skriver om den, ja. Kundnytt fångar skador som blir en nyhet i lokal-, bransch- eller rikspress. Skador som ingen rapporterat syns inte.",
    },
    {
      fraga: "Ger Kundnytt råd om vilken försäkring kunden behöver?",
      svar: "Nej. Kundnytt visar vad som hänt hos kundbolaget. Bedömningen av vad det betyder för kundens försäkringar gör du.",
    },
    {
      fraga: "Kan jag se när en kund startar ny verksamhet?",
      svar: "Ja, när det blir en nyhet eller ett pressmeddelande som når nyhetssöket, eller när bolaget annonserar efter personal i Platsbanken.",
    },
    {
      fraga: "Finns det en integration med vårt affärssystem?",
      svar: "Nej. Kundnytt har ingen CRM-integration. Du lägger in bolag ett per rad eller importerar från Excel eller CSV.",
    },
  ],
  relaterat: [
    "/signaler/forvarv",
    "/signaler/rekrytering",
    "/anvandning/infor-kundmote",
    "/for/industrileverantorer",
    "/guide/triggerhandelser",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "bevaka företagskunder försäkringsförmedlare",
    "förändringar hos kund försäkring",
    "försäkringsmäklare kundbevakning",
    "försäkringsbehov företagskund förändring",
    "bevaka kunder försäkringsmäklare",
    "triggerhändelser försäkring företag",
    "förnyelsemöte förberedelse företagskund",
  ],
};
