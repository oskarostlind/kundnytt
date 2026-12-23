import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "signaler",
  slug: "upphandling",
  titel: "Bevaka upphandlingar: vann kunden eller inte?",
  beskrivning:
    "Se om ett bolag vann, förlorade eller deltog i en offentlig upphandling, och hos vilken köpare. Kundnytt läser EU:s TED-databas över tröskelvärdena.",
  kicker: "Signal: upphandling",
  h1: "Bevaka upphandlingar: vem vann upphandlingen?",
  svar: "Kundnytt läser EU:s TED-databas och visar om ett bolag du bevakar vann, förlorade eller deltog i en offentlig upphandling, och hos vilken köpare. Det gäller annonser över EU:s tröskelvärden. Upphandlingar under tröskelvärdena finns inte med. Upphandlingar räknas som aktuella i 90 dagar.",
  avsnitt: [
    {
      rubrik: "Hur kan man se vem som vann en upphandling?",
      stycken: [
        "När en offentlig köpare, till exempel en region, en kommun eller ett statligt bolag, tilldelar ett kontrakt över EU:s tröskelvärden publiceras ett tilldelningsmeddelande i EU:s databas TED. Där står köparen, vad som upphandlats och vilka som fått kontraktet.",
        "Att läsa TED för hand är tidskrävande, och det är lätt att tolka fel. Kundnytt gör jobbet åt dig: du lägger in bolagen du bevakar, och när ett av dem förekommer i en tilldelning visas utfallet på bolagssidan och i morgonmejlet.",
      ],
    },
    {
      rubrik: "Vad betyder det att kunden vunnit en upphandling?",
      stycken: [
        "Ett bolag som vunnit en offentlig upphandling har ett kontrakt att leverera på. Det betyder oftast att något ska byggas upp eller köpas in, och det gör bolaget till en mer intressant kund för dig som säljer rätt sak.",
      ],
      punkter: [
        "**Kapacitet:** bolaget kan behöva fler anställda, maskiner, lokaler eller underleverantörer för att klara åtagandet.",
        "**Tidsram:** ett kontrakt har en startpunkt, och inköpen kommer ofta före den.",
        "**Samtalsöppning:** att du vet vad de vunnit och hos vem visar att du läst på. Det är en bättre öppning än en allmän presentation.",
        "**Underleverantörer:** ett bolag som vunnit ett stort uppdrag handlar ibland upp delar av det vidare.",
      ],
    },
    {
      rubrik: "Och när kunden förlorat en upphandling?",
      stycken: [
        "En förlorad upphandling är också en signal, bara en annan. Bolaget har lagt tid och pengar på ett anbud som inte gav något kontrakt, och kan behöva se över pris, upplägg eller leverantörer inför nästa omgång.",
        "Ett bolag som nyss förlorat en större affär kan också ha kapacitet över, vilket kan göra det mottagligt för samtal om kostnader. Läs signalen som en anledning att höra av dig, inte som ett facit. Du vet ännu inte varför de förlorade.",
        "Kundnytt skiljer på vann, förlorade och deltog. I TED-data står även anbudsgivare som inte fick någon del av kontraktet, så Kundnytt jämför bolaget mot dem som fick tilldelning. Går utfallet inte att avgöra visas bara köparen, aldrig ett påstående om att bolaget vann.",
      ],
    },
    {
      rubrik: "Hur använder du en upphandlingssignal?",
      steg: [
        {
          rubrik: "Öppna bolagssidan",
          text: "Där ser du köparen, vad som upphandlats, utfallet och datumet, tillsammans med senaste nytt och aktuella jobbannonser.",
        },
        {
          rubrik: "Avgör vad den betyder för din affär",
          text: "Behöver bolaget det du säljer för att leverera? Ett verkstadsbolag som vunnit ett underhållsavtal hos en region behöver kanske fler servicetekniker, verktyg och reservdelar.",
        },
        {
          rubrik: "Ring med kontraktet som anledning",
          text: "Nämn vad de vunnit, fråga hur uppstarten ser ut och vad som behöver vara på plats. Då pratar du om deras situation.",
        },
      ],
    },
    {
      rubrik: "Vad fångas inte i upphandlingsbevakningen?",
      stycken: [
        "Kundnytt bevakar upphandlingar i EU:s TED-databas, det vill säga annonser över EU:s tröskelvärden. Mindre upphandlingar under tröskelvärdena publiceras inte där och finns därför inte med. Kundnytt bevakar inte heller anbud som ingen publicerat.",
        "Upphandlingar visas i 90 dagar, längre än nyheter som visas i 14 dagar, eftersom en avgjord upphandling är säljbar kontext i månader. Du får en lista med utfall, inte ett upphandlingsverktyg för att hitta annonser att själv lämna anbud på.",
        "Vill du prova är det gratis i 14 dagar utan kort. Därefter kostar Start 119 kr och Proffs 249 kr i månaden, och Team 199 kr per plats och månad. Se [priserna](/priser) eller [skapa ett konto](/registrera).",
      ],
    },
  ],
  faq: [
    {
      fraga: "Vilka upphandlingar täcker Kundnytt?",
      svar: "Kundnytt läser annonser i EU:s TED-databas, alltså upphandlingar över EU:s tröskelvärden. Upphandlingar under tröskelvärdena finns inte med.",
    },
    {
      fraga: "Kan Kundnytt visa att ett bolag förlorade en upphandling?",
      svar: "Ja. När tilldelningen går att läsa ut visar Kundnytt om bolaget vann, förlorade eller deltog, och hos vilken köpare. Går utfallet inte att avgöra visas bara köparen.",
    },
    {
      fraga: "Hur länge visas en upphandling?",
      svar: "Upphandlingar räknas som aktuella i 90 dagar efter publiceringen. Bolagssidan visar äldre upphandlingar längre bakåt än morgonmejlet gör.",
    },
    {
      fraga: "Hjälper Kundnytt mig att hitta upphandlingar att lämna anbud på?",
      svar: "Nej. Kundnytt visar utfall för de bolag du bevakar, inte öppna annonser att svara på. Det är en bevakning av kunder och prospekts, inte ett anbudsverktyg.",
    },
  ],
  relaterat: [
    "/signaler/rekrytering",
    "/for/bemanning-och-rekrytering",
    "/guide/triggerhandelser",
    "/anvandning/infor-kundmote",
    "/for/industrileverantorer",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "vem vann upphandlingen",
    "bevaka upphandlingar kund",
    "tilldelningsbeslut bevakning",
    "vunnen upphandling säljsignal",
    "TED upphandling bevakning bolag",
    "förlorad upphandling kund",
    "vilka bolag vann upphandling",
  ],
};
