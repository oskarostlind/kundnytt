import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "guide",
  slug: "bevaka-kunder-i-nyheterna",
  titel: "Så bevakar du dina kunder i nyheterna",
  beskrivning:
    "Sex sätt att hålla koll på kunder i nyheterna: googla, Google Alerts, LinkedIn, CRM, mediebevakning och Kundnytt. Fördelar, nackdelar och vad som räcker.",
  kicker: "Praktisk guide",
  h1: "Så håller du koll på dina kunder i nyheterna",
  svar:
    "Du kan bevaka kunder genom att googla manuellt, sätta upp Google Alerts, följa dem på LinkedIn, använda signaler i CRM, köpa en mediebevakningstjänst eller använda Kundnytt. Det som avgör är hur många bolag du följer. Kundnytt mejlar varje morgon det som hänt för bolagen du lagt in, från 119 kr i månaden.",
  avsnitt: [
    {
      rubrik: "Vilka sätt finns att bevaka kunder i nyheterna?",
      punkter: [
        "Manuell googling.",
        "Google Alerts eller liknande gratis bevakning.",
        "Bevakning på LinkedIn.",
        "Signaler i ditt CRM-system.",
        "En mediebevakningstjänst.",
        "Kundnytt, en svensk tjänst som mejlar en morgonsammanfattning.",
      ],
      stycken: [
        "Sätten skiljer sig i vad de kostar i tid, vad de kostar i pengar och hur mycket de missar. Det finns inget som är rätt för alla, så nedan går vi igenom vart och ett.",
      ],
    },
    {
      rubrik: "Räcker det att googla eller använda Google Alerts?",
      stycken: [
        "Manuell googling kostar ingenting och går att göra direkt. Det passar när du har några få kunder eller ska förbereda ett enskilt möte. Nackdelen är att det förutsätter att du kommer ihåg att göra det, och att det blir en lång lista att gå igenom när kundantalet växer. Du får också träffar som är gamla eller handlar om fel bolag.",
        "Google Alerts är gratis och skickar mejl när något nytt dyker upp för en sökning. Det fungerar för ett fåtal bolag, men att sköta tiotals sökningar blir snabbt tungt. Bevakningen styrs av sökord, så bolag med vanliga namn ger brus och nyheter som använder ett annat namn kan missas. Det finns ingen koppling till jobbannonser eller upphandlingar. En närmare jämförelse finns under [Google Alerts](/jamfor/google-alerts).",
      ],
    },
    {
      rubrik: "Kan man bevaka kunder på LinkedIn och i CRM?",
      stycken: [
        "LinkedIn visar vad personer och bolag väljer att publicera, vilket ger bra insyn i hur bolaget vill uppfattas men inte alltid i vad som hänt. Det är också beroende av att du följer rätt personer och att algoritmen visar inlägget. Signaler i CRM-system är bekväma eftersom de ligger där du redan arbetar, men vilka källor de täcker och hur färska de är skiljer sig mellan system. Se [Upsales](/jamfor/upsales) och [Vainu](/jamfor/vainu) för jämförelser, som vi har byggt på respektive tjänsts egna publika sidor.",
      ],
    },
    {
      rubrik: "När passar en mediebevakningstjänst?",
      stycken: [
        "Tjänster för mediebevakning är byggda för kommunikations- och PR-avdelningar och täcker ofta både nyheter och sociala medier i bred skala. De passar när du behöver följa ett varumärke eller en bransch och hantera stora flöden. För en säljare som vill ha koll på ett antal kundbolag kan det vara mer än du behöver, och prissättningen följer ofta med. En genomgång finns under [mediebevakning](/jamfor/mediebevakning).",
      ],
    },
    {
      rubrik: "Vad är Kundnytt och när är det ett bra val?",
      stycken: [
        "Kundnytt är byggt för kundansvariga och säljare. Du lägger in bolagen ett per rad eller importerar från Excel eller CSV, upp till 500 per import. Varje morgon får du ett mejl med det som hänt sedan förra mejlet i svensk lokal-, bransch- och rikspress, i jobbannonser från Platsbanken och i upphandlingar från EU:s TED-databas. Dubbletter slås ihop och ingen nyhet betyder inget mejl.",
        "Tjänsten har gränser: den bevakar inte Bolagsverkets register, kreditupplysning eller sociala medier, den har ingen CRM-integration och den visar bara svenska bolag. Start kostar 119 kr i månaden för 50 bolag, Proffs 249 kr för 200 bolag, och du kan [prova i 14 dagar utan kort](/registrera). Alla priser finns på [priser](/priser).",
      ],
    },
    {
      rubrik: "Vilket sätt räcker för dig?",
      punkter: [
        "Upp till ett tiotal bolag: manuell googling eller Google Alerts räcker ofta.",
        "Tiotals till hundratals bolag, och du vill slippa underhålla sökningar: en tjänst som mejlar en samlad sammanfattning är lättare att hålla igång.",
        "Du behöver bevaka ett varumärke eller en bransch i stora flöden, inklusive sociala medier: titta på mediebevakning.",
        "Du vill ha signaler inbyggda i det system du redan säljer i: kolla vad ditt CRM erbjuder.",
        "Många kombinerar: ett CRM för relationerna och en bevakning för nyheterna.",
      ],
    },
  ],
  faq: [
    {
      fraga: "Hur bevakar jag mina kunder i nyheterna?",
      svar: "Du kan googla manuellt, sätta upp Google Alerts, följa dem på LinkedIn, använda CRM-signaler, köpa mediebevakning eller använda Kundnytt. Vad som passar beror mest på hur många bolag du följer.",
    },
    {
      fraga: "Vad är det billigaste sättet att bevaka företag?",
      svar: "Manuell googling och Google Alerts kostar inga pengar men tar tid. Av betaltjänsterna kostar Kundnytt från 119 kr i månaden för upp till 50 bolag.",
    },
    {
      fraga: "Missar man något om man bara googlar?",
      svar: "Ja, ofta. Du hittar bara det du kommer ihåg att söka på, och lokala nyheter, jobbannonser och upphandlingar syns inte alltid i en vanlig sökning.",
    },
    {
      fraga: "Kan Kundnytt ersätta mitt CRM?",
      svar: "Nej. Kundnytt är ingen CRM och har ingen integration med ett. Det är en bevakning som kompletterar systemet du redan använder.",
    },
    {
      fraga: "Hur många bolag kan jag bevaka?",
      svar: "Start rymmer upp till 50 bolag och Proffs upp till 200. För säljteam finns en teamlicens med 200 bolag per plats i en delad pott.",
    },
  ],
  relaterat: [
    "/jamfor/google-alerts",
    "/jamfor/mediebevakning",
    "/jamfor/upsales",
    "/guide/saljsignaler",
    "/anvandning/saljteam",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "hålla koll på kunder",
    "bevaka företag i nyheter",
    "nyhetsbevakning kunder",
    "bevaka kunder",
    "bevaka kunder i nyheterna",
    "följa företag i media",
    "kundbevakning verktyg",
    "bevaka företagsnyheter",
  ],
};
