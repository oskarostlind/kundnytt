import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "jamfor",
  slug: "google-alerts",
  titel: "Alternativ till Google Alerts för att bevaka bolag",
  beskrivning:
    "Google Alerts är gratis och bevakar sökord. Kundnytt bevakar en lista bolag i svensk press, jobbannonser och upphandlingar. Så skiljer de sig åt.",
  kicker: "Jämför",
  h1: "Kundnytt jämfört med Google Alerts",
  svar:
    "Google Alerts är en gratis tjänst som mejlar dig när Google hittar nya sökresultat för ett sökord du valt. Kundnytt bevakar i stället en lista med bolag och skickar ett mejl varje morgon med nyheter, jobbannonser och upphandlingsutfall för just dem. Välj Google Alerts för några enstaka ämnen, och Kundnytt när du ska hålla koll på en hel kundlista.",
  avsnitt: [
    {
      rubrik: "Hur fungerar Google Alerts?",
      stycken: [
        "Du går till Google Alerts, skriver in ett ämne och skapar en bevakning. Google mejlar dig sedan när det finns nya sökresultat som matchar. Du behöver vara inloggad med ett Google-konto, och det finns inget pris eller betalsteg när du skapar en bevakning.",
        "Under visa alternativ ställer du in hur ofta du vill få mejl (så fort det händer, högst en gång om dagen eller högst en gång i veckan), vilka typer av källor som ska ingå (bland annat nyheter, bloggar, webb, video och diskussioner), språk, region, om du vill ha bara de bästa eller alla resultat, och vilket konto som ska få mejlet. Har du flera bevakningar kan du samla dem i ett gemensamt sammandrag. Du får bara mejl när något nytt har hittats.",
        "För att följa ett varumärke, ett ämne eller ditt eget namn är det ett bra verktyg, och det kostar inget att prova.",
      ],
    },
    {
      rubrik: "Vad är skillnaden mellan Kundnytt och Google Alerts?",
      stycken: [
        "Google Alerts utgår från **sökord**. Kundnytt utgår från **bolag**. Det låter som en detalj, men det avgör hur mycket jobb det blir när listan växer.",
        "I Google Alerts är varje kund en egen bevakning som du skapar, ställer in och rensar för hand. Har du femtio kundbolag har du femtio bevakningar att sköta. En sökordsbevakning skiljer inte heller på ditt kundbolag och ett annat bolag, en ort eller ett vanligt ord som råkar heta likadant, så du får sortera bort det som inte gäller dig själv.",
        "I Kundnytt lägger du in bolagen ett per rad eller importerar dem från Excel eller CSV, upp till 500 åt gången. Träffarna matchas mot bolaget, dubbletter av samma nyhet slås ihop och filtret väljer hellre bort en osäker träff än skickar brus. Blir det ändå fel kan du rapportera träffen.",
      ],
    },
    {
      rubrik: "Hittar Google Alerts jobbannonser och upphandlingar?",
      stycken: [
        "Källvalen i Google Alerts är automatiskt, nyheter, bloggar, webb, video, böcker, diskussioner och finans. Inget av dem är jobbannonser eller upphandlingar som egen källa.",
        "Kundnytt hämtar jobbannonser från Arbetsförmedlingens Platsbanken och upphandlingar från EU:s TED-databas, med utfallet: vann, förlorade eller deltog. Ett bolag som söker tio montörer till en ny ort har expanderat även om ingen tidning har skrivit om det. Läs mer om [rekrytering som signal](/signaler/rekrytering) och [upphandlingar](/signaler/upphandling).",
        "Kundnytt bevakar bara upphandlingar över EU:s tröskelvärden, och inte Bolagsverkets register. En konkurs eller ett vd-byte kommer med när det blir en nyhet.",
      ],
    },
    {
      rubrik: "Hur ser morgonmejlet från Kundnytt ut?",
      stycken: [
        "Kundnytt skickar ett mejl varje morgon med det som hänt sedan förra mejlet. Har inget hänt hos något av dina bolag kommer inget mejl. Det finns inga notiser under dagen och ingen instrumentpanel du måste komma ihåg att öppna.",
        "Vill du se mer om ett enskilt bolag slår du upp bolagssidan, som samlar senaste nytt, rekrytering och upphandlingar på ett ställe. Den är tänkt att öppnas precis före samtalet, se [inför kundmötet](/anvandning/infor-kundmote).",
        "Med Google Alerts får du i stället ett mejl per bevakning, eller ett sammandrag om du valt det, och sorteringen av vad som faktiskt gäller ditt kundbolag gör du själv.",
      ],
    },
    {
      rubrik: "Vad kostar det?",
      stycken: [
        "Google Alerts kostar ingenting. Kundnytt kostar 119 kr i månaden för upp till 50 bolag (Start) och 249 kr i månaden för upp till 200 bolag (Proffs). För säljteam finns Team för 199 kr per plats och månad, med 3–50 platser och en faktura.",
        "Du provar Kundnytt i 14 dagar utan kort, med upp till 200 bolag. Det finns ingen bindningstid och 14 dagars öppet köp. Se [priserna](/priser).",
      ],
    },
    {
      rubrik: "När räcker Google Alerts?",
      stycken: [
        "Om du följer ett fåtal bolag eller ämnen, vill ha träffar från hela webben och på andra språk, eller vill ha ett mejl så fort något dyker upp, gör Google Alerts jobbet gratis. Kundnytt skickar bara ett mejl på morgonen och bevakar bara svenska bolag i svensk press.",
        "När listan är en kundportfölj och du vill öppna ett enda mejl på morgonen i stället för att sortera tjugo, är det där Kundnytt gör skillnad. Mer om arbetssättet i guiden om att [bevaka kunder i nyheterna](/guide/bevaka-kunder-i-nyheterna), eller [skapa ett konto](/registrera) och lägg in din lista.",
      ],
    },
  ],
  jamforelse: {
    annan: "Google Alerts",
    rader: [
      {
        aspekt: "Vad den är byggd för",
        kundnytt: "Bevaka en egen lista med svenska bolag",
        annan: "Mejla när det finns nya sökresultat för ett ämne eller sökord",
      },
      {
        aspekt: "Hur du lägger upp bevakningen",
        kundnytt: "Bolag ett per rad eller import från Excel/CSV, upp till 500 åt gången",
        annan: "En bevakning per sökord, som skapas och redigeras var för sig",
      },
      {
        aspekt: "Källor",
        kundnytt: "Svensk lokal-, bransch- och rikspress, pressmeddelanden, Platsbanken och TED",
        annan: "Valbara källtyper: automatiskt, nyheter, bloggar, webb, video, böcker, diskussioner, finans",
      },
      {
        aspekt: "Jobbannonser",
        kundnytt: "Ja, från Arbetsförmedlingens Platsbanken",
        annan: "Finns inte som eget källval",
      },
      {
        aspekt: "Upphandlingar",
        kundnytt: "Ja, från EU:s TED-databas med utfall (över EU:s tröskelvärden)",
        annan: "Finns inte som eget källval",
      },
      {
        aspekt: "Leveranssätt",
        kundnytt: "Ett mejl varje morgon med det som hänt sedan förra mejlet",
        annan: "Mejl så fort det händer, högst dagligen eller högst veckovis; flera bevakningar kan samlas i ett sammandrag",
      },
      {
        aspekt: "Språk och region",
        kundnytt: "Svenska bolag och svensk press",
        annan: "Valbart språk och region",
      },
      {
        aspekt: "Pris",
        kundnytt: "119 kr/mån (50 bolag), 249 kr/mån (200 bolag), Team 199 kr/plats och månad",
        annan: "Gratis, kräver Google-konto",
      },
    ],
    kallor: [
      {
        namn: "Google Sök Hjälp: Skapa en bevakning",
        url: "https://support.google.com/websearch/answer/4815696",
      },
      {
        namn: "Google Alerts (inställningssidan)",
        url: "https://www.google.com/alerts",
      },
      {
        namn: "Google News Initiative: Google Alerts",
        url: "https://newsinitiative.withgoogle.com/resources/trainings/google-alerts-stay-in-the-know/",
      },
    ],
    kontrollerad: "2026-12-01",
    valjAnnanNar: [
      "Du följer ett fåtal ämnen eller bolag och vill inte betala något.",
      "Du vill bevaka andra länder, andra språk eller hela webben, inte bara svensk press.",
      "Du vill ha ett mejl så fort något dyker upp, inte en gång på morgonen.",
    ],
    valjKundnyttNar: [
      "Du ska bevaka en kundlista på tiotals eller hundratals bolag utan att sköta en bevakning per namn.",
      "Du vill se jobbannonser och upphandlingsutfall för dina bolag, inte bara nyheter.",
      "Du vill ha ett samlat mejl per morgon där samma nyhet bara står en gång.",
    ],
  },
  faq: [
    {
      fraga: "Är Google Alerts gratis?",
      svar: "Ja, det finns inget pris eller betalsteg när du skapar en bevakning, men du behöver ett Google-konto. Kundnytt kostar från 119 kr i månaden efter 14 dagars provperiod utan kort.",
    },
    {
      fraga: "Kan jag bevaka många bolag samtidigt i Google Alerts?",
      svar: "Du kan skapa många bevakningar, men varje sökord är en egen bevakning som du lägger upp och rensar själv. I Kundnytt importerar du hela listan från Excel eller CSV, upp till 500 bolag åt gången.",
    },
    {
      fraga: "Får jag jobbannonser i Google Alerts?",
      svar: "Jobbannonser finns inte som eget källval i Google Alerts. Kundnytt hämtar jobbannonser för dina bolag från Arbetsförmedlingens Platsbanken.",
    },
    {
      fraga: "Kan jag använda båda?",
      svar: "Ja. Du kan behålla Google Alerts för ämnen och omvärld och lägga kundlistan i Kundnytt, så att kunderna hamnar i ett eget morgonmejl.",
    },
    {
      fraga: "Skickar Kundnytt notiser under dagen?",
      svar: "Nej. Kundnytt skickar ett mejl varje morgon med det som hänt sedan förra mejlet, och inget mejl alls om inget har hänt.",
    },
  ],
  relaterat: [
    "/guide/bevaka-kunder-i-nyheterna",
    "/jamfor/mediebevakning",
    "/signaler/rekrytering",
    "/signaler/upphandling",
    "/anvandning/infor-kallsamtal",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "Google Alerts alternativ",
    "Google Alerts för företag",
    "bevaka företag nyheter",
    "Google Alerts kundbevakning",
    "bevaka kunder Google Alerts",
    "Google Alerts många företag",
  ],
};
