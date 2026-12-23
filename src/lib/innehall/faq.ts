/**
 * Vanliga frågor på startsidan och prissidan.
 *
 * Bor i kod och inte i sitecms: startsidans CMS-fält synkas mot ett externt
 * CMS i prebuild (`lib/cms/schema.ts`), och frågorna innehåller tal som ska
 * följa prislistan. Varje siffra interpoleras ur `billing/plans.ts` — en
 * hårdkodad "119 kr" här hade överlevt en prisändring och lovat något
 * kassan inte tar.
 *
 * Undantaget är de 14 dagarnas öppet köp, som inte är en konstant i
 * prislistan utan ett villkor (se `app/villkor/page.tsx`, där det också står
 * som text). Ändras villkoret ändras det på båda ställena.
 *
 * Svaren är fristående (de blir FAQPage-schema och kan citeras utan resten
 * av sidan) och säger bara sådant produkten bevisligen gör.
 */

import {
  PLANS,
  TEAM_BOLAG_PER_PLATS,
  TEAM_FAKTURA_DAGAR,
  TEAM_MAX_PLATSER,
  TEAM_MIN_PLATSER,
  TEAM_PLATS_PRIS_SEK,
  TRIAL_BOLAG,
  TRIAL_DAGAR,
} from "@/lib/billing/plans";
import type { Fraga } from "@/lib/innehall/typer";

/** Taket per import — samma tal som `MAX_IMPORT_ROWS` i `lib/import/actions.ts`. */
const IMPORT_MAX_RADER = 500;

const OPPET_KOP_DAGAR = 14;

export const FAQ_START: Fraga[] = [
  {
    fraga: "Vad är Kundnytt?",
    svar: `Kundnytt är en bevakningstjänst för dig som säljer till andra bolag. Du lägger in bolagen du jobbar mot och får ett mejl varje morgon med det som skrivits om dem i svensk press sedan förra mejlet, plus nya jobbannonser och upphandlingar. Inga notiser under dagen, och en morgon utan nyheter kommer inget mejl.`,
  },
  {
    fraga: "Vilka källor bevakar Kundnytt?",
    svar: `Tre: ett nyhetssök som täcker svensk lokal-, bransch- och rikspress samt pressmeddelanden som når nyhetssöket, jobbannonser från Arbetsförmedlingens Platsbanken, och upphandlingar från EU:s TED-databas — annonser över EU:s tröskelvärden, med utfall om bolaget vann, förlorade eller deltog. Läs mer under [signalerna](/signaler).`,
  },
  {
    fraga: "Hur skiljer sig Kundnytt från Google Alerts?",
    svar: `Google Alerts bevakar sökord. Kundnytt bevakar bolag: dubbletter av samma nyhet slås ihop, filtret väljer hellre bort en osäker träff än skickar brus, och jobbannonser och upphandlingar kommer med i samma morgonmejl. Hela jämförelsen finns på [Kundnytt eller Google Alerts](/jamfor/google-alerts).`,
  },
  {
    fraga: "Vad kostar Kundnytt?",
    svar: `${PLANS.START.namn} kostar ${PLANS.START.prisSek} kr i månaden för upp till ${PLANS.START.bolag} bolag och ${PLANS.PROFFS.namn} ${PLANS.PROFFS.prisSek} kr i månaden för upp till ${PLANS.PROFFS.bolag} bolag. Team kostar ${TEAM_PLATS_PRIS_SEK} kr per plats och månad. Ingen bindningstid — se [priserna](/priser).`,
  },
  {
    fraga: "Behöver jag ange kort för provperioden?",
    svar: `Nej. Provperioden är ${TRIAL_DAGAR} dagar, gäller upp till ${TRIAL_BOLAG} bolag och startar när du skapar kontot. Inget kort behövs, och den övergår aldrig automatiskt i en betald prenumeration.`,
  },
  {
    fraga: "Kan jag importera min kundlista?",
    svar: `Ja. Du lägger in bolag ett per rad eller importerar en lista från Excel eller CSV, upp till ${IMPORT_MAX_RADER} bolag per import.`,
  },
  {
    fraga: "Vad bevakar Kundnytt inte?",
    svar: `Kundnytt läser inte Bolagsverkets register, Post- och Inrikes Tidningar, kreditupplysningar, sociala medier eller upphandlingar under EU:s tröskelvärden. Konkurser, förvärv och vd-byten fångas när de blir en nyhet, inte ur register. Tjänsten gäller svenska bolag och svensk press.`,
  },
];

export const FAQ_PRISER: Fraga[] = [
  {
    fraga: `Vad är skillnaden mellan ${PLANS.START.namn} och ${PLANS.PROFFS.namn}?`,
    svar: `Bara hur många bolag du kan bevaka: upp till ${PLANS.START.bolag} med ${PLANS.START.namn} och upp till ${PLANS.PROFFS.bolag} med ${PLANS.PROFFS.namn}. Morgonmejlet, källorna, importen och bolagssidorna ingår i båda.`,
  },
  {
    fraga: "Hur fungerar Team, och kan vi betala mot faktura?",
    svar: `Team kostar ${TEAM_PLATS_PRIS_SEK} kr per plats och månad, ${TEAM_MIN_PLATSER}–${TEAM_MAX_PLATSER} platser. Varje plats ger ${TEAM_BOLAG_PER_PLATS} bolag till en pott som medlemmarna delar på, och varje medlem har sin egen bolagslista. Teamet får en faktura och kan betala med kort eller mot faktura med ${TEAM_FAKTURA_DAGAR} dagars betalningsvillkor.`,
  },
  {
    fraga: "Finns det öppet köp?",
    svar: `Ja, ${OPPET_KOP_DAGAR} dagars öppet köp från första betalningen för alla kunder, privatpersoner som företag. Ångrar du dig inom den tiden får du hela beloppet tillbaka. Det står i [villkoren](/villkor).`,
  },
  {
    fraga: "Hur säger jag upp prenumerationen?",
    svar: `När som helst i kundportalen, som du når från kontosidan. Det finns ingen bindningstid: prenumerationen gäller till slutet av den betalda perioden, och ditt konto och dina bolag finns kvar men bevakningen pausas.`,
  },
  {
    fraga: "Vad händer när provperioden tar slut?",
    svar: `Bevakningen och morgonmejlen pausas tills du väljer en plan. Ingenting debiteras och ingenting raderas — dina bolag finns kvar och bevakningen fortsätter när du tecknar en prenumeration.`,
  },
];
