import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "signaler",
  slug: "rekrytering",
  titel: "Vilka företag rekryterar? Jobbannonser som signal",
  beskrivning:
    "Se vilka av dina kunder och prospekts som rekryterar just nu. Kundnytt läser Platsbanken och visar yrke och ort, så du ser vad bolaget bygger upp.",
  kicker: "Signal: rekrytering",
  h1: "Vilka företag rekryterar? Jobbannonser som expansionssignal",
  svar: "Kundnytt läser jobbannonser från Arbetsförmedlingens Platsbanken och visar vilka av dina bevakade bolag som rekryterar nu, med yrke och ort. Annonsen räknas som aktiv till sista ansökningsdag. Yrket och orten säger vad bolaget bygger upp, och det kan vara en tidig signal om expansion eller nya uppdrag.",
  avsnitt: [
    {
      rubrik: "Varför är en jobbannons en säljsignal?",
      stycken: [
        "Ett bolag som annonserar efter folk har fattat ett beslut och avsatt pengar. Det är en av få signaler som visar vad bolaget faktiskt gör, inte vad det säger att det ska göra.",
        "För dig som säljer är det intressant av två skäl. Dels växer eller förändras bolaget, och med det följer inköp av sådant som nya medarbetare behöver. Dels visar annonsen var i organisationen det händer, så att du vet vem du ska försöka nå.",
      ],
    },
    {
      rubrik: "Vad säger yrke och ort om bolaget?",
      punkter: [
        "**Flera annonser för samma yrke:** bolaget bygger kapacitet, till exempel fler montörer eller fler säljare.",
        "**Ny ort:** en annons på en plats där bolaget inte funnits tidigare kan betyda en ny anläggning eller ett nytt kontor.",
        "**Chefs- och specialistroller:** bolaget byter eller förstärker ledning, ekonomi eller IT, vilket ofta följs av nya leverantörsval.",
        "**Många olika yrken på en gång:** en bred uppbyggnad, till exempel inför en ny verksamhet eller ett vunnet kontrakt.",
        "**Samma tjänst annonseras om och om igen:** bolaget har svårt att hitta rätt person, vilket kan vara en öppning för dig som erbjuder bemanning eller rekrytering.",
      ],
    },
    {
      rubrik: "Hur visar Kundnytt vilka bolag som rekryterar nu?",
      stycken: [
        "Kundnytt hämtar jobbannonser från Arbetsförmedlingens Platsbanken och kopplar dem till de bolag du bevakar. Yrke, ort och arbetsgivare sparas som egna uppgifter, och du ser dem på bolagssidan under rekrytering och i morgonmejlet när en ny annons dyker upp.",
        "En annons räknas som aktiv till sista ansökningsdag. Saknas sista ansökningsdag räknas den som aktiv i sex veckor efter publiceringen, eftersom en annons från i vintras inte är ett bolag som rekryterar nu.",
      ],
    },
    {
      rubrik: "Hur använder du det i en säljvecka?",
      steg: [
        {
          rubrik: "Läs raden i morgonmejlet",
          text: "Se vilket yrke och vilken ort det gäller. Fem annonser för lagerpersonal i samma stad säger något annat än en enstaka ekonomichef.",
        },
        {
          rubrik: "Koppla till det du säljer",
          text: "Fråga dig vad en växande eller omorganiserad verksamhet behöver. Ett verkstadsbolag i Hälsingland som annonserar efter CNC-operatörer behöver kanske verktyg, skyddsutrustning och utbildning.",
        },
        {
          rubrik: "Ring innan annonsen stängt",
          text: "Medan rekryteringen pågår är behovet färskt. Börja i det du sett: ”Jag såg att ni söker operatörer, hur ser uppstarten ut?”",
        },
      ],
    },
    {
      rubrik: "Vad fångas inte av jobbannonsbevakningen?",
      stycken: [
        "Kundnytt läser annonser i Platsbanken. Tjänster som tillsätts internt, via nätverk eller i rekryterares egna kanaler syns inte, och inte heller annonser som bara ligger på bolagets egen webbplats eller i sociala medier.",
        "En annons säger också bara att bolaget söker, inte att det lyckas eller varför. Behandla den som en anledning att höra av dig och ställa en fråga.",
        "Du kan prova Kundnytt i 14 dagar utan kort. Därefter kostar Start 119 kr i månaden för upp till 50 bolag och Proffs 249 kr i månaden för upp till 200 bolag. Är ni flera kollegor kostar Team 199 kr per plats och månad. Se [priserna](/priser) eller [skapa ett konto](/registrera). Är du själv verksam inom bemanning hittar du mer under [leads för bemanningsföretag](/for/bemanning-och-rekrytering).",
      ],
    },
  ],
  faq: [
    {
      fraga: "Var hämtar Kundnytt jobbannonserna?",
      svar: "Från Arbetsförmedlingens Platsbanken. Annonser som bara finns på bolagets egen webbplats eller i sociala medier fångas inte.",
    },
    {
      fraga: "Hur länge räknas ett bolag som rekryterar nu?",
      svar: "Till sista ansökningsdag. Saknar annonsen sista ansökningsdag räknas den som aktiv i sex veckor efter att den publicerats.",
    },
    {
      fraga: "Kan jag se vilka yrken bolaget rekryterar till?",
      svar: "Ja. Kundnytt visar yrke, ort och arbetsgivare för varje annons, på bolagssidan och i morgonmejlet.",
    },
    {
      fraga: "Får jag kontaktuppgifter till den som rekryterar?",
      svar: "Nej. Kundnytt visar annonsen, men inga kontaktuppgifter till personer. Du får själv hitta rätt kontakt i bolaget.",
    },
  ],
  relaterat: [
    "/for/bemanning-och-rekrytering",
    "/signaler/upphandling",
    "/guide/saljsignaler",
    "/guide/triggerhandelser",
    "/anvandning/infor-kallsamtal",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "vilka företag rekryterar",
    "jobbannonser expansionssignal",
    "företag som anställer",
    "rekryterar nu bolag",
    "jobbannonser som säljsignal",
    "Platsbanken bevaka bolag",
    "se vilka kunder som rekryterar",
  ],
};
