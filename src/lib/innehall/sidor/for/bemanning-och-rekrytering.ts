import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "for",
  slug: "bemanning-och-rekrytering",
  titel: "Leads för bemanningsföretag: vilka bolag rekryterar?",
  beskrivning:
    "Se vilka av dina kunder och prospekts som annonserar jobb, expanderar eller vunnit upphandlingar. Bevakning för bemanning från 119 kr i månaden.",
  kicker: "För bemanning",
  h1: "Leads för bemanningsföretag: se vilka bolag som rekryterar",
  svar: "Kundnytt mejlar dig varje morgon när bolag du bevakar annonserar jobb i Platsbanken, expanderar, får nya ordrar eller vinner upphandlingar. För ett bemanningsföretag är det personalbehov som syns innan någon ringt. Du bevakar dina kunder och prospekts, och får bara med det som hänt sedan förra mejlet.",
  avsnitt: [
    {
      rubrik: "Hur hittar bemanningsföretag bolag som behöver personal?",
      stycken: [
        "Det vanliga är att vänta på att kunden ringer, eller att ringa runt i en lista. Båda ger samtal vid fel tidpunkt: antingen har kunden redan hittat någon, eller så finns inget behov just nu.",
        "Ett bolag som annonserar efter personal visar sitt behov öppet. Kundnytt gör den signalen till en rad i ett mejl: vilket bolag, vilket yrke och vilken ort. Du ser vilka bolag i din bevakning som söker folk nu, och kan ringa medan behovet är färskt.",
      ],
    },
    {
      rubrik: "Vilka signaler väger tyngst för bemanning och rekrytering?",
      punkter: [
        "**Jobbannonser:** kärnsignalen. Yrke, ort och antal annonser visar vad bolaget bygger upp. Annonsen räknas som aktiv till sista ansökningsdag.",
        "**Samma tjänst annonseras om:** bolaget har svårt att hitta rätt person, och kan vara öppet för hjälp utifrån.",
        "**Nyheter om expansion:** en ny anläggning, ett nytt kontor eller en omorganisation betyder ofta att fler ska anställas.",
        "**Nya ordrar:** pressmeddelanden och lokalpress om stora ordrar säger att bolaget behöver mer kapacitet än vad det har.",
        "**Vunna upphandlingar:** ett bolag som vunnit ett offentligt kontrakt ska leverera, ofta med personal de inte har ännu. Kundnytt visar om bolaget vann, förlorade eller deltog, i upphandlingar över EU:s tröskelvärden.",
        "**Varsel och konkurser:** tecken på motsatsen. Då finns kanske tillgänglig personal att matcha mot andra kunder.",
      ],
    },
    {
      rubrik: "Hur ser en vecka med Kundnytt ut för en rekryterare?",
      steg: [
        {
          rubrik: "Måndag: läs morgonmejlet",
          text: "Du ser vilka bolag som annonserat nya jobb eller figurerat i nyheterna under helgen. Det tar några minuter, och när inget hänt är mejlet kort.",
        },
        {
          rubrik: "Tisdag till torsdag: ring dem som söker",
          text: "Öppna bolagssidan för ett bolag med flera annonser och se yrken, orter och senaste nytt. Ring med frågan: hur går rekryteringen till montörer, behöver ni förstärkning under tiden?",
        },
        {
          rubrik: "Fredag: lägg in nya bolag",
          text: "Lägg till de bolag du pratat med eller vill komma åt. Du kan skriva ett bolag per rad eller importera från Excel eller CSV, upp till 500 per import.",
        },
      ],
    },
    {
      rubrik: "Vad kostar det för en rekryterare och för ett team?",
      stycken: [
        "Du provar först i 14 dagar utan kort, med upp till 200 bolag. Därefter kostar Start 119 kr i månaden för upp till 50 bolag, och Proffs 249 kr i månaden för upp till 200 bolag.",
        "Är ni flera på byrån kostar Team 199 kr per plats och månad, från tre till 50 platser. Platserna delar på en pott med 200 bolag per plats, och ni får en faktura med 14 dagars betalningsvillkor. Se hela [prislistan](/priser) eller [skapa ett konto](/registrera). Tre platser blir 597 kr i månaden.",
      ],
    },
    {
      rubrik: "Vad ger Kundnytt inte bemanningsföretag?",
      stycken: [
        "Kundnytt hittar inte nya bolag åt dig. Du lägger själv in de bolag du vill bevaka, och bevakningen gäller bara svenska bolag och svensk press. Kundnytt ger inte heller kontaktuppgifter till personer, och har ingen CRM-integration.",
        "Tjänsten läser Platsbanken. Rekryteringar som sker utan annons eller i andra kanaler syns inte. Om du vill veta mer om hur jobbannonser används som signal finns en egen sida om [rekrytering som signal](/signaler/rekrytering).",
      ],
    },
  ],
  faq: [
    {
      fraga: "Hur vet jag vilka bolag som rekryterar just nu?",
      svar: "Kundnytt läser Arbetsförmedlingens Platsbanken och visar vilka av dina bevakade bolag som har aktiva annonser, med yrke och ort. Du får det i morgonmejlet och på bolagssidan.",
    },
    {
      fraga: "Kan jag bevaka bolag jag inte har som kunder än?",
      svar: "Ja. Du lägger in vilka bolag du vill, oavsett om de är kunder eller prospekts, ett per rad eller via import från Excel eller CSV.",
    },
    {
      fraga: "Hjälper Kundnytt mig att hitta vunna upphandlingar?",
      svar: "För de bolag du bevakar, ja. Kundnytt visar om bolaget vann, förlorade eller deltog i en upphandling i EU:s TED-databas, alltså över tröskelvärdena.",
    },
    {
      fraga: "Vad kostar det för ett helt team?",
      svar: "Team kostar 199 kr per plats och månad, med minst tre och högst 50 platser. Ni delar på 200 bolag per plats och får en faktura.",
    },
  ],
  relaterat: [
    "/signaler/rekrytering",
    "/signaler/upphandling",
    "/anvandning/saljteam",
    "/guide/saljsignaler",
    "/anvandning/infor-kallsamtal",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "leads bemanningsföretag",
    "vilka företag rekryterar",
    "jobbannonser som leads",
    "leads för rekryteringsföretag",
    "hitta kunder bemanning",
    "bolag som rekryterar bemanning",
    "bevaka kunders jobbannonser",
  ],
};
