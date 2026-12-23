import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "anvandning",
  slug: "saljteam",
  titel: "Kundbevakning för säljteam och account managers",
  beskrivning:
    "Teamlicens för säljteam: 199 kr per plats och månad, 200 bolag per plats i en delad pott och en faktura. Så får hela teamet samma koll på kunderna.",
  kicker: "För säljchefen",
  h1: "Kundbevakning för säljteam: samma koll hos hela teamet",
  svar:
    "Teamlicensen i Kundnytt ger teamet morgonmejl om de bolag ni bevakar. Licensen kostar 199 kr per plats och månad för 3 till 50 platser, med 200 bolag per plats i en delad pott och en gemensam faktura. Kundnytt är ingen CRM, utan ett komplement som visar vad som hänt hos bolagen.",
  avsnitt: [
    {
      rubrik: "Varför ska hela säljteamet ha samma koll på kunderna?",
      stycken: [
        "I många team håller varje säljare koll på sina egna kunder på sitt eget sätt. Någon googlar, någon sätter upp bevakning och någon litar på att kunden hör av sig. Resultatet blir att en förändring hos en kund märks olika snabbt beroende på vem som har kontot.",
        "Som säljchef vill du att ingen ska bli överraskad av en nyhet om en kund. Om kunden köps upp, rekryterar kraftigt eller förlorar en upphandling ska det synas hos den som äger relationen samma morgon som det publiceras.",
      ],
    },
    {
      rubrik: "Hur fungerar teamlicensen?",
      punkter: [
        "199 kr per plats och månad.",
        "Från 3 upp till 50 platser.",
        "200 bolag per plats i en delad pott. Har teamet tio platser kan det bevaka 2 000 bolag tillsammans, oavsett hur de fördelas mellan personerna.",
        "En faktura för hela teamet. Faktura med 14 dagars betalningsvillkor finns.",
        "14 dagars provperiod utan kort, så att teamet kan se hur morgonmejlet fungerar innan ni bestämmer er.",
      ],
      stycken: [
        "Priserna för enskilda planer och de aktuella villkoren finns på [priser](/priser). Teamlicensen samlar hela teamets platser på en och samma faktura.",
      ],
    },
    {
      rubrik: "Hur kommer man igång med ett säljteam?",
      steg: [
        {
          rubrik: "Samla kundlistan",
          text: "Ta fram listan över de bolag teamet ansvarar för, till exempel ur ett Excel-ark eller en CSV-export från ert system.",
        },
        {
          rubrik: "Importera listan",
          text: "Bolag kan importeras från Excel eller CSV, upp till 500 åt gången. Behöver ni lägga in fler gör ni det i flera omgångar.",
        },
        {
          rubrik: "Bjud in teamet",
          text: "Teamlicensen räknas per plats, alltså en plats per kundansvarig som ska läsa morgonmejlet.",
        },
        {
          rubrik: "Lägg in mejlet i rutinen",
          text: "Gör morgonmejlet till en fast del av dagen. Ett sätt är att ta upp träffarna kort i veckomötet för att se vem som har något att agera på. Du [skapar ett konto här](/registrera) och provar utan kort.",
        },
      ],
    },
    {
      rubrik: "Vad ger Kundnytt säljteamet och vad ger det inte?",
      stycken: [
        "Varje morgon får de som bevakar bolag ett mejl med det som hänt sedan förra mejlet: nyheter i svensk lokal-, bransch- och rikspress, jobbannonser från Arbetsförmedlingens Platsbanken och upphandlingar från EU:s TED-databas. Dubbletter slås ihop, och filtret väljer hellre bort en osäker träff än skickar brus.",
        "Samtidigt finns tydliga gränser. Kundnytt är inget CRM och integreras inte med ett sådant. Tjänsten sparar inga kundanteckningar, ger inga kontaktuppgifter till personer och bevakar inte Bolagsverkets register eller sociala medier. Den berättar vad som hänt hos bolagen, och vad ni gör med det avgör ni i era egna rutiner.",
      ],
    },
    {
      rubrik: "Hur använder man det i veckoavstämningen?",
      punkter: [
        "Läs igenom veckans träffar tillsammans och låt var och en peka ut det som kräver uppföljning.",
        "Fördela signaler på bolag där ingen har kontakt idag, till den som är närmast.",
        "Notera större förändringar, som ägarbyten, så att teamet kan prata ihop sig om hur kunden ska hanteras.",
        "Följ upp i nästa möte vad som blev av de signaler ni pratade om.",
      ],
    },
  ],
  faq: [
    {
      fraga: "Vad kostar Kundnytt för ett säljteam?",
      svar: "Teamlicensen kostar 199 kr per plats och månad, för 3 till 50 platser. Varje plats ger 200 bolag i en delad pott och hela teamet får en faktura.",
    },
    {
      fraga: "Är Kundnytt ett CRM?",
      svar: "Nej. Kundnytt har ingen CRM-integration och sparar inga kundanteckningar. Det är en bevakning som mejlar vad som hänt hos bolagen, och den används vid sidan av det system ni redan har.",
    },
    {
      fraga: "Hur importerar vi vår kundlista?",
      svar: "Du kan importera bolag från Excel eller CSV, upp till 500 per import. Är listan större delar du upp den i flera omgångar.",
    },
    {
      fraga: "Kan teamet få faktura i stället för kortbetalning?",
      svar: "Ja, för teamlicensen finns faktura med 14 dagars betalningsvillkor.",
    },
    {
      fraga: "Kan vi prova innan vi köper?",
      svar: "Ja, du kan prova i 14 dagar utan kort, med upp till 200 bolag, och öppet köp gäller i 14 dagar.",
    },
  ],
  relaterat: [
    "/anvandning/infor-kundmote",
    "/anvandning/infor-kallsamtal",
    "/guide/bevaka-kunder-i-nyheterna",
    "/jamfor/upsales",
    "/for/industrileverantorer",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "kundbevakning för säljteam",
    "verktyg för account managers",
    "KAM-verktyg",
    "teamlicens kundbevakning",
    "säljchef kundbevakning",
    "bevaka kunder säljteam",
    "verktyg för kundansvariga",
    "gemensam kundbevakning team",
  ],
};
