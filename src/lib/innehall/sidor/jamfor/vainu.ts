import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "jamfor",
  slug: "vainu",
  titel: "Vainu eller Kundnytt? Pris, signaler och skillnader",
  beskrivning:
    "Vainu är en nordisk databas med bolags- och kontaktdata, triggers och CRM-koppling. Kundnytt bevakar din egen kundlista för 119 kr/mån. Jämför här.",
  kicker: "Jämför",
  h1: "Kundnytt jämfört med Vainu",
  svar:
    "Vainu är en nordisk databas med bolagsdata, kontaktuppgifter till beslutsfattare, triggers och kopplingar till CRM, med årslicens från 250 euro i månaden. Kundnytt gör en smalare sak: bevakar din egen lista med svenska bolag och mejlar varje morgon om nyheter, jobbannonser och upphandlingsutfall, från 119 kr i månaden. Välj Vainu för prospektering och data i CRM, Kundnytt för bevakning av kunderna du redan har.",
  avsnitt: [
    {
      rubrik: "Vad är skillnaden mellan Kundnytt och Vainu?",
      stycken: [
        "Vainu beskriver sig som en leverantör av nordisk bolagsdata som uppdateras dagligen. Plattformen omfattar enligt egen uppgift miljontals nordiska bolag, med över 550 datapunkter per bolag, kontaktuppgifter till beslutsfattare med namn, roll, mejl och telefon, sparade listor som håller sig själva uppdaterade och AI-agenter som forskar i och berikar listor. Data kan skickas till CRM, datalager eller affärssystem.",
        "Kundnytt har ingen databas att söka i och inga kontaktuppgifter. Du lägger in bolagen du redan jobbar mot, och varje morgon kommer ett mejl om de dykt upp i svensk press, i jobbannonser eller i upphandlingar. Det är hela tjänsten, och den är byggd för den som är **kundansvarig** snarare än för den som letar nya bolag.",
      ],
    },
    {
      rubrik: "Hur fungerar säljsignaler i Vainu och i Kundnytt?",
      stycken: [
        "Vainus triggers bevakar en grupp bolag och reagerar på händelser, ändrade bas- eller finansiella uppgifter och nya bolag som matchar ett urval. Vainus hjälpsidor delar in signalerna i kategorier som finansiell utveckling, större förändringar som förvärv och expansioner, personalförändringar, offentliga dokument som kontraktsannonser och antal öppna tjänster. En trigger kan gå som mejl, till en Slack-kanal, som webhook eller som affär, lead eller uppgift i HubSpot, Salesforce, Pipedrive eller Dynamics 365. Du väljer veckodagar, tider och hur många triggers du vill ha per dag.",
        "Kundnytt har färre signaltyper och ett enda leveranssätt. Nyheter kommer från ett nyhetssök som täcker svensk lokal-, bransch- och rikspress, jobbannonser från Arbetsförmedlingens Platsbanken och upphandlingar från EU:s TED-databas med utfallet: vann, förlorade eller deltog. Allt hamnar i ett mejl på morgonen, dubbletter slås ihop och ingen nyhet betyder inget mejl. Läs mer om [säljsignaler](/guide/saljsignaler).",
      ],
    },
    {
      rubrik: "Vad kostar Vainu jämfört med Kundnytt?",
      stycken: [
        "Vainus prissida anger månadspris på årslicens, exklusive moms: Reach från 250 euro, Data Sync från 417 euro och Discover från 583 euro i månaden, och Enterprise mot offert. Varje licens innehåller en landsdatabas, en till två platser och triggers. Datapaketen Premium och Full kostar extra. Det exakta priset bekräftas i ett 30 minuters samtal med Vainu.",
        "Kundnytt kostar 119 kr i månaden för upp till 50 bolag och 249 kr i månaden för upp till 200 bolag. Team kostar 199 kr per plats och månad, med 3–50 platser och en faktura. Det är månadsvis utan bindningstid, med 14 dagars provperiod utan kort och 14 dagars öppet köp. Se [priserna](/priser).",
      ],
    },
    {
      rubrik: "Vad ingår i Vainus datapaket?",
      stycken: [
        "Enligt Vainus prissida ingår datapaketet Basic, med grundläggande bolagsdata, webbplatser, teknik och kontakter. Premium kostar 83 euro extra i månaden och lägger till bland annat finansiella uppgifter, koncern- och ägardata och händelsedata för triggerlistor. Full kostar 167 euro extra i månaden och lägger till bland annat protokoll, kommunbudgetar och hållbarhetsrapporter. Varje paket innehåller det föregående, och fler länder, platser och kopplingar prissätts i samma samtal.",
        "Kundnytt har inga paket. Båda planerna innehåller allt, och skillnaden är hur många bolag du bevakar: 50 i Start eller 200 i Proffs.",
      ],
    },
    {
      rubrik: "När är Vainu ett bättre val?",
      stycken: [
        "Vainu är större och bredare än Kundnytt. Behöver du hitta nya bolag, få kontaktuppgifter till beslutsfattare, berika ditt CRM med bolagsdata eller få signaler direkt in i HubSpot eller Salesforce, gör Kundnytt inget av det. Vainu täcker också hela Norden, medan Kundnytt bara bevakar svenska bolag i svensk press.",
        "Kundnytt passar när du redan vet vilka bolag du ska följa, när du vill komma igång utan säljsamtal och när ett mejl på morgonen räcker som arbetsflöde. Inför ett samtal slår du upp bolagssidan med senaste nytt, rekrytering och upphandlingar, se [inför kallsamtalet](/anvandning/infor-kallsamtal).",
      ],
    },
    {
      rubrik: "Hur kommer jag igång?",
      stycken: [
        "[Skapa ett konto](/registrera), klistra in bolagen eller importera dem från Excel eller CSV, upp till 500 åt gången. Provperioden rymmer 200 bolag och startar när kontot skapas, utan kort och utan att du behöver prata med någon först.",
      ],
    },
  ],
  jamforelse: {
    annan: "Vainu",
    rader: [
      {
        aspekt: "Vad den är byggd för",
        kundnytt: "Bevaka en egen lista med svenska bolag i nyheter, jobbannonser och upphandlingar",
        annan: "Nordisk bolags- och kontaktdata för prospektering, berikning av CRM och säljsignaler",
      },
      {
        aspekt: "Bolagsdatabas och kontaktuppgifter",
        kundnytt: "Nej, inga kontaktuppgifter till personer",
        annan: "Ja, bolagsdata och beslutsfattare med namn, roll, mejl och telefon",
      },
      {
        aspekt: "Signaler",
        kundnytt: "Nyheter i svensk lokal-, bransch- och rikspress, jobbannonser från Platsbanken, upphandlingsutfall från TED",
        annan: "Triggers på händelser, bas- och finansdata; signalkategorier inkluderar bland annat förvärv, personalförändringar, kontraktsannonser och öppna tjänster",
      },
      {
        aspekt: "Leveranssätt",
        kundnytt: "Ett mejl varje morgon",
        annan: "Mejl, Slack, webhook eller CRM; valbara dagar, tider och tak per dag",
      },
      {
        aspekt: "CRM-integration",
        kundnytt: "Nej",
        annan: "HubSpot, Salesforce, Pipedrive, Microsoft Dynamics och SuperOffice",
      },
      {
        aspekt: "Geografi",
        kundnytt: "Svenska bolag och svensk press",
        annan: "Norden; varje licens innehåller en landsdatabas",
      },
      {
        aspekt: "Pris",
        kundnytt: "119 kr/mån (50 bolag), 249 kr/mån (200 bolag), Team 199 kr/plats och månad",
        annan: "Från 250 euro/mån (Reach), 417 euro/mån (Data Sync), 583 euro/mån (Discover), Enterprise mot offert; exkl. moms",
      },
      {
        aspekt: "Avtal",
        kundnytt: "Månadsvis, ingen bindningstid, 14 dagars öppet köp",
        annan: "Årslicens",
      },
      {
        aspekt: "Komma igång",
        kundnytt: "Konto på webben, 14 dagars provperiod utan kort",
        annan: "Priset bekräftas i ett 30 minuters samtal",
      },
    ],
    kallor: [
      { namn: "Vainu: Pricing", url: "https://www.vainu.com/pricing/" },
      { namn: "Vainu: startsidan", url: "https://www.vainu.com/" },
      { namn: "Vainu: Features", url: "https://www.vainu.com/features/" },
      {
        namn: "Vainu Help Center: Create a Trigger",
        url: "https://help.vainu.io/workflow-triggers",
      },
      {
        namn: "Vainu Help Center: Buying signals",
        url: "https://help.vainu.io/signals",
      },
    ],
    kontrollerad: "2026-12-01",
    valjAnnanNar: [
      "Du ska hitta nya bolag och behöver kontaktuppgifter till beslutsfattare.",
      "Du vill att signaler och bolagsdata går rakt in i ditt CRM, Slack eller datalager.",
      "Du säljer i flera nordiska länder och behöver mer än svensk press.",
      "Du vill bygga urval på finansiella uppgifter, koncernstruktur eller teknik.",
    ],
    valjKundnyttNar: [
      "Du har redan en kundlista och vill veta när något händer hos just de bolagen.",
      "Du vill ha lokal- och branschpress, jobbannonser och upphandlingsutfall i ett mejl på morgonen.",
      "Du vill betala per månad utan årslicens och komma igång utan säljsamtal.",
    ],
  },
  faq: [
    {
      fraga: "Vad kostar Vainu?",
      svar: "Enligt Vainus prissida från 250 euro i månaden för Reach, 417 euro för Data Sync och 583 euro för Discover, på årslicens och exklusive moms, med Enterprise mot offert. Det exakta priset bekräftas i ett samtal.",
    },
    {
      fraga: "Är Kundnytt ett billigare alternativ till Vainu?",
      svar: "Kundnytt kostar från 119 kr i månaden, men gör mindre: det bevakar din egen bolagslista och har ingen databas, inga kontaktuppgifter och ingen CRM-koppling. Det är ett alternativ om det du behöver är bevakningen av kunderna, inte prospekteringen.",
    },
    {
      fraga: "Kan Kundnytt skicka signaler till mitt CRM?",
      svar: "Nej, Kundnytt har ingen CRM-integration. Signalerna kommer som ett mejl varje morgon och finns på bolagssidan i tjänsten.",
    },
    {
      fraga: "Kan jag använda Kundnytt och Vainu samtidigt?",
      svar: "Ja. Ett sätt är att använda Vainu för att hitta och berika nya bolag, och lägga de bolag du ansvarar för i Kundnytt för morgonbevakningen.",
    },
  ],
  relaterat: [
    "/guide/saljsignaler",
    "/guide/triggerhandelser",
    "/jamfor/upsales",
    "/anvandning/saljteam",
    "/anvandning/infor-kallsamtal",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "alternativ till Vainu",
    "Vainu pris",
    "säljsignaler verktyg",
    "Vainu vs Kundnytt",
    "billigt alternativ till Vainu",
    "Vainu triggers",
  ],
};
