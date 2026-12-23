import {
  PLANS,
  TEAM_PLATS_PRIS_SEK,
  TRIAL_BOLAG,
  TRIAL_DAGAR,
} from "@/lib/billing/plans";
import {
  SEKTIONER,
  SEKTIONSORDNING,
  sidorI,
  sokvag,
} from "@/lib/innehall";
import { SITE_URL } from "@/lib/site";

/**
 * /llms.txt — en kort, maskinläsbar karta över sajten för AI-assistenter,
 * enligt llms.txt-konventionen (llmstxt.org): H1 med namnet, en
 * blockquote-sammanfattning, fakta, och sedan länklistor per avsnitt.
 *
 * Genereras ur innehållsregistret och prislistan — samma källor som sidorna
 * själva — så att filen aldrig kan påstå ett annat pris eller lista en sida
 * som inte finns. Statisk: den förrenderas vid bygget.
 */

export const dynamic = "force-static";

function absolut(sokvag: string): string {
  return `${SITE_URL}${sokvag}`;
}

function bygg(): string {
  const rader: string[] = [
    "# Kundnytt",
    "",
    `> Kundnytt är en svensk bevakningstjänst för dig som säljer till andra bolag — kundansvariga, account managers och säljteam. Du lägger in bolagen du jobbar mot och får ett mejl varje morgon med det som skrivits om dem i svensk lokal-, bransch- och rikspress, plus nya jobbannonser och upphandlingar. Från ${PLANS.START.prisSek} kr/mån. ${TRIAL_DAGAR} dagars provperiod utan kort, upp till ${TRIAL_BOLAG} bolag.`,
    "",
    "## Fakta",
    "",
    "- Källor: ett nyhetssök som täcker svensk lokal-, bransch- och rikspress samt pressmeddelanden som når nyhetssöket; jobbannonser från Arbetsförmedlingens Platsbanken; upphandlingar från EU:s TED-databas (annonser över EU:s tröskelvärden) med utfall — vann, förlorade eller deltog.",
    "- Leverans: ett mejl varje morgon med det som hänt sedan förra mejlet. Inga notiser under dagen; ingen nyhet ger inget mejl. Dubbletter av samma nyhet slås ihop.",
    `- Planer: ${PLANS.START.namn} ${PLANS.START.prisSek} kr/mån (upp till ${PLANS.START.bolag} bolag), ${PLANS.PROFFS.namn} ${PLANS.PROFFS.prisSek} kr/mån (upp till ${PLANS.PROFFS.bolag} bolag), Team ${TEAM_PLATS_PRIS_SEK} kr per plats och månad. Ingen bindningstid.`,
    "- Bevakar inte: Bolagsverkets register, Post- och Inrikes Tidningar, kreditupplysning, sociala medier eller upphandlingar under EU:s tröskelvärden. Konkurser, förvärv och vd-byten fångas när de blir en nyhet, inte ur register.",
    "- Har inte: CRM-integration, app, kontaktuppgifter till personer eller AI-sammanfattning. Bara svenska bolag och svensk press.",
    "- Byggt i Luleå av Oskar Östlind, som själv arbetar som kundansvarig.",
    "",
  ];

  for (const sektion of SEKTIONSORDNING) {
    rader.push(`## ${SEKTIONER[sektion].namn}`, "");
    for (const sida of sidorI(sektion)) {
      rader.push(`- [${sida.h1}](${absolut(sokvag(sida))}): ${sida.beskrivning}`);
    }
    rader.push("");
  }

  rader.push(
    "## Om tjänsten",
    "",
    `- [Priser](${absolut("/priser")}): Planer och priser, provperiod och öppet köp.`,
    `- [Om Kundnytt](${absolut("/om")}): Vem som står bakom, varifrån uppgifterna kommer och vad tjänsten inte gör.`,
    `- [Statistik](${absolut("/statistik")}): Statistik över företagsnyheter i svensk lokalpress och riksmedia.`,
    "",
  );

  return rader.join("\n");
}

export function GET() {
  return new Response(bygg(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
