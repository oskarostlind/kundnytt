import type { Innehallssida } from "@/lib/innehall/typer";

export const sida: Innehallssida = {
  sektion: "anvandning",
  slug: "infor-kundmote",
  titel: "Förbereda kundmöte: vad har hänt hos kunden?",
  beskrivning:
    "Förbered kundmötet utan att googla kvällen innan. Checklista, och hur morgonmejlet och bolagssidan visar vad som hänt hos kunden sedan sist.",
  kicker: "Inför kundmöte",
  h1: "Förbereda kundmöte: se vad som hänt hos kunden sedan sist",
  svar:
    "Inför ett kundmöte vill du veta vad som hänt hos kunden sedan ni sågs: nyheter, rekryteringar, upphandlingar och ägarförändringar. Kundnytt mejlar det varje morgon för de bolag du bevakar, och bolagssidan samlar det för ett enskilt bolag. Då räcker några minuter före mötet, och du slipper googla kvällen innan.",
  avsnitt: [
    {
      rubrik: "Vad vill man veta om kunden innan ett möte?",
      stycken: [
        "Ett kundmöte går bättre när du kan fråga om det som faktiskt hänt. Det handlar sällan om stora saker. Det kan vara att kunden har vuxit, tappat ett uppdrag, bytt vd eller börjat rekrytera inom ett område där du kan hjälpa till.",
        "Problemet är att det är lätt att missa. Har du tjugo, femtio eller hundra kunder hinner du inte följa dem alla, och det du hör sker oftast av en slump eller när kunden själv tar upp det.",
      ],
    },
    {
      rubrik: "Hur ersätter morgonmejlet googlandet kvällen innan?",
      stycken: [
        "Det vanliga sättet är att söka på kundens namn kvällen före mötet. Det tar tid, ger blandade träffar och missar ofta lokalpressen. Du hittar också sällan en nyhet från förra veckan, när den hade varit mest användbar.",
        "Med [Kundnytt](/registrera) lägger du in kundbolagen en gång. Därefter kommer ett mejl varje morgon med det som hänt sedan förra mejlet. Mejlet kommer bara när det finns något att berätta, och dubbletter av samma nyhet slås ihop. När mötet närmar sig har du redan läst veckans träffar i takt med att de kom.",
      ],
    },
    {
      rubrik: "Hur ser en checklista inför kundmötet ut?",
      steg: [
        {
          rubrik: "Slå upp bolagssidan",
          text: "Öppna bolagssidan för kunden. Där ligger senaste nytt, rekrytering och upphandlingar samlade, så du ser på en blick vad som hänt sedan sist.",
        },
        {
          rubrik: "Titta på pressen",
          text: "Läs rubrikerna i nyhetsträffarna. Notera allt som rör ägare, ledning, kunder, anläggningar eller ekonomi, för det är där frågorna finns.",
        },
        {
          rubrik: "Se vad de rekryterar",
          text: "Jobbannonser från Arbetsförmedlingens Platsbanken visar var kunden bygger ut eller ersätter. Ett antal annonser inom samma funktion är ofta en tydligare signal än en enskild.",
        },
        {
          rubrik: "Kolla upphandlingar",
          text: "Om kunden är en upphandlande myndighet eller ett bolag som deltar i upphandlingar visar bolagssidan utfallet för annonser över EU:s tröskelvärden: vann, förlorade eller deltog.",
        },
        {
          rubrik: "Välj två frågor",
          text: "Skriv ner två öppna frågor som utgår från det du läst. Fler än så blir lätt en förhörslista, och två räcker för att visa att du har följt med.",
        },
      ],
    },
    {
      rubrik: "Vad ska man göra med det man hittar?",
      punkter: [
        "Positiv nyhet, som ett vunnet uppdrag eller en nyrekrytering: börja mötet med att gratulera och fråga vad det innebär framöver.",
        "Ägarbyte eller förvärv: fråga hur beslut om leverantörer fattas nu och vem som är med och bestämmer.",
        "Negativ nyhet, som en förlorad upphandling: var försiktig. Fråga hellre öppet hur de ser på läget än att nämna rubriken rakt av.",
        "Ingen nyhet alls: det är också information. Då kan mötet gå direkt på det ni kom överens om sist.",
      ],
    },
    {
      rubrik: "Vad kan inte Kundnytt berätta inför mötet?",
      stycken: [
        "Kundnytt visar vad som skrivits och annonserats offentligt, inte vad som händer bakom stängda dörrar. Tjänsten bevakar inte Bolagsverkets register, kreditupplysning eller sociala medier, och den kopplas inte till ditt CRM. Det du vet om kunden från era egna samtal är fortfarande det viktigaste underlaget.",
        "Kundnytt är ett sätt att komma ihåg det som hänt utanför era möten. Du kan prova i 14 dagar utan kort, och under [priser](/priser) ser du vad en löpande bevakning kostar.",
      ],
    },
  ],
  faq: [
    {
      fraga: "Hur förbereder jag ett kundmöte snabbt?",
      svar: "Läs morgonmejlet från Kundnytt för det som hänt sedan sist och slå upp kundens bolagssida strax före mötet. Välj två frågor som utgår från det du hittar.",
    },
    {
      fraga: "Vad ska jag leta efter hos en befintlig kund?",
      svar: "Leta efter ägarbyten, ny ledning, rekryteringar, upphandlingsutfall och nyheter om expansion eller nedskärningar. Det är de saker som oftast påverkar vad kunden behöver av dig.",
    },
    {
      fraga: "Får jag ett mejl varje dag oavsett om något hänt?",
      svar: "Nej, mejlet innehåller bara det som hänt sedan förra mejlet. Finns ingen nyhet blir det inget brus, och inga notiser skickas under dagen.",
    },
    {
      fraga: "Går det att bevaka bolag som inte är mina kunder?",
      svar: "Ja, du bevakar vilka svenska bolag du vill, så det går lika bra för prospekt som för befintliga kunder. Du lägger in dem ett per rad eller importerar från Excel eller CSV.",
    },
  ],
  relaterat: [
    "/anvandning/infor-kallsamtal",
    "/anvandning/saljteam",
    "/guide/bevaka-kunder-i-nyheterna",
    "/signaler/upphandling",
    "/signaler/forvarv",
  ],
  uppdaterad: "2026-12-01",
  sokfraser: [
    "förbereda kundmöte",
    "research inför kundmöte",
    "koll på kunden inför möte",
    "checklista kundmöte",
    "inför kundmöte nyheter",
    "vad har hänt hos kunden",
    "förberedelse inför kundmöte account manager",
  ],
};
