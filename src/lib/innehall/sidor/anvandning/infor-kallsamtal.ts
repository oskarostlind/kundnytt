import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "anvandning",
  slug: "infor-kallsamtal",
  titel: "Research inför kallsamtal på fem minuter",
  beskrivning:
    "Så gör du research inför ett kallsamtal och öppnar med en färsk nyhet om bolaget. Arbetsgång, öppningsfraser och bolagssidan du slår upp före samtalet.",
  kicker: "Inför kallsamtal",
  h1: "Research inför kallsamtal: öppna med en färsk nyhet",
  svar:
    "Bra research inför ett kallsamtal handlar om en enda sak: något som hänt hos bolaget den senaste tiden som du kan öppna med. Med Kundnytt lägger du in bolagen i förväg, får ett mejl varje morgon och slår upp bolagssidan precis innan du ringer. Då slipper du googla och kan börja med bolagets egen nyhet.",
  avsnitt: [
    {
      rubrik: "Varför ska ett kallsamtal öppna med en nyhet?",
      stycken: [
        "Den som svarar får tio sekunder på sig att avgöra om samtalet är värt att fortsätta. En öppning som \"Jag ringer från ett bolag som säljer...\" ger ingen anledning att stanna. En öppning som utgår från något som just hänt hos bolaget visar att du faktiskt har tittat, och att samtalet handlar om dem och inte om dig.",
        "Det behöver inte vara stora nyheter. En rekrytering, ett vunnet uppdrag eller en ny anläggning räcker, så länge det är färskt och går att koppla till något du kan hjälpa till med. Poängen är att ge motparten en anledning att svara på just den frågan just nu.",
      ],
    },
    {
      rubrik: "Hur förbereder man ett kallsamtal på fem minuter?",
      stycken: [
        "Arbetsgången nedan är byggd för att rymmas mellan två samtal. Den förutsätter att bolagen redan ligger i din bevakning, så att du inte börjar från noll varje gång.",
      ],
      steg: [
        {
          rubrik: "Lägg in bolagen i förväg",
          text: "Skriv in bolagen du tänker ringa, ett per rad, eller importera listan från Excel eller CSV. Det går att importera upp till 500 bolag åt gången. Gör det gärna dagen innan, så att det finns något att läsa när du sätter dig.",
        },
        {
          rubrik: "Läs morgonmejlet först",
          text: "Mejlet från [Kundnytt](/registrera) kommer en gång per morgon och innehåller det som hänt sedan förra mejlet. Ingen nyhet betyder inget brus. Börja med de bolag som har en träff, för där finns din öppning.",
        },
        {
          rubrik: "Slå upp bolagssidan precis före samtalet",
          text: "Bolagssidan samlar senaste nytt, rekrytering och upphandlingar för ett bolag på ett ställe. Det tar en halv minut att läsa och ersätter flera googlingar.",
        },
        {
          rubrik: "Välj en signal och en fråga",
          text: "Ta den träff som ligger närmast det du säljer. Formulera en enda öppningsmening och en fråga som går att svara på. Låt resten av träffarna vara.",
        },
        {
          rubrik: "Ring och skriv ner svaret",
          text: "Notera vad personen sa om nyheten. Det är din ingång nästa gång du hör av dig, och det blir ett bättre underlag än något du kunde ha läst i förväg.",
        },
      ],
    },
    {
      rubrik: "Vilka öppningsfraser fungerar för olika signaler?",
      stycken: [
        "Bolagen nedan är påhittade. Fraserna är utkast att göra till dina egna, så att de låter som du.",
      ],
      punkter: [
        "Rekryterar: \"Jag såg att Nordfjord Mekaniska AB söker två CNC-operatörer. Växer ni i produktionen just nu, eller är det ersättare?\"",
        "Vunnit upphandling: \"Grattis till tilldelningen i upphandlingen av vårdcentralens städtjänster. Hur ser ni på att ta över driften i vår?\"",
        "Förvärv: \"Jag läste att Södra Dalarnas Elinstallation har köpts av en större grupp. Brukar ni se över leverantörerna när ägaren byts?\"",
        "Ny anläggning: \"Det stod i lokaltidningen att ni öppnar ett nytt lager i Hälsingland. Är det klart att flytta in, eller är ni fortfarande i planeringsfasen?\"",
      ],
    },
    {
      rubrik: "Vad är bolagssidan och varför slår man upp den före samtalet?",
      stycken: [
        "Bolagssidan i Kundnytt visar det senaste som hänt för ett enskilt bolag: nyheter i svensk lokal-, bransch- och rikspress, jobbannonser från Arbetsförmedlingens Platsbanken och upphandlingar från EU:s TED-databas, med utfallet vunnit, förlorade eller deltog. Allt ligger i tidsordning på samma sida.",
        "Det är den du öppnar när telefonen redan ringer ut. Du ser på en blick om bolaget rekryterar, om det hänt något i pressen och om det finns en upphandling att nämna. Fler detaljer än så behöver du sällan.",
      ],
    },
    {
      rubrik: "Vad hittar Kundnytt inte inför ett kallsamtal?",
      punkter: [
        "Kundnytt bevakar inte Bolagsverkets register eller kreditupplysning. Händelser som konkurser och förvärv syns när de blir en nyhet, inte ur register.",
        "Upphandlingar under EU:s tröskelvärden ingår inte, och inte heller sociala medier.",
        "Du får inga kontaktuppgifter till personer. Vem du ska ringa får du ta reda på på annat håll.",
        "Om ett bolag inte har skrivits om den senaste tiden får du ingen träff. Då är det ärligare att ringa med en vanlig öppning än att tvinga fram en.",
      ],
      stycken: [
        "Under [priser](/priser) ser du vad en bevakning kostar. Du kan prova i 14 dagar utan kort, med upp till 200 bolag.",
      ],
    },
  ],
  faq: [
    {
      fraga: "Hur lång tid tar research inför ett kallsamtal?",
      svar: "Med bolagen redan inlagda i Kundnytt tar det ungefär fem minuter: läs morgonmejlet, slå upp bolagssidan, välj en signal och formulera en öppningsmening.",
    },
    {
      fraga: "Vad ska man säga om bolaget inte har någon nyhet?",
      svar: "Då finns ingen färsk anledning att utgå från, och en vanlig öppning med en tydlig fråga är bättre än en påhittad koppling. Kundnytt skickar hellre ingenting än brus.",
    },
    {
      fraga: "Kan jag importera min ringlista till Kundnytt?",
      svar: "Ja, bolag kan läggas in ett per rad eller importeras från Excel eller CSV, upp till 500 per import.",
    },
    {
      fraga: "Vad kostar det att bevaka bolagen jag ska ringa?",
      svar: "Start kostar 119 kr i månaden för upp till 50 bolag och Proffs 249 kr i månaden för upp till 200 bolag. Du kan prova i 14 dagar utan kort.",
    },
  ],
  relaterat: [
    "/anvandning/infor-kundmote",
    "/guide/saljsignaler",
    "/signaler/rekrytering",
    "/guide/triggerhandelser",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "research inför kallsamtal",
    "öppningsfras kallsamtal",
    "förbereda kalla samtal",
    "kallsamtal research",
    "förbereda kallsamtal",
    "vad säger man i ett kallsamtal",
    "nyhet som öppning kallsamtal",
  ],
};
