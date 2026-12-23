import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Sökmotorer och AI-assistenter ska hitta de publika sidorna: startsidan,
 * priserna, innehållssidorna under /anvandning, /for, /signaler, /jamfor och
 * /guide, /om, /statistik, nyheterna och de juridiska sidorna. Inget av det
 * som kräver inloggning eller hör till ett enskilt konto.
 *
 * `/dashboard`, `/admin` och `/api` är inloggningsskyddade och skulle ändå
 * bara ge omdirigeringar i indexet, men `/api/debug` är värre än
 * meningslöst: de endpointerna tar en hemlighet som frågeparameter, och en
 * indexerad URL med `?secret=` i sig är precis den sortens läcka som är svår
 * att ta tillbaka. Övriga spärrar är transaktionella sidor som bara har
 * mening med en token från ett mejl (verifiering, lösenord, avregistrering,
 * teaminbjudan) — i indexet vore de tomma formulär.
 *
 * AI-crawlarna står med namn, med exakt samma regler som `*`. Det ändrar
 * inget för dem som redan följer `*`, men det är ett uttryckligt besked
 * till dem som annars väljer att vara försiktiga, och det gör beslutet
 * synligt här i stället för implicit. Vill vi någon gång stänga en av dem
 * är det en rad att ändra.
 *
 * `sitemap` pekas ut här och inte bara i Search Console: en crawler som
 * kommer utifrån läser robots.txt först. `host` säger vilken av
 * `kundnytt.se` och `www.kundnytt.se` som är originalet — samma svar som
 * canonical ger.
 */

const SPARRADE = [
  "/api/",
  "/dashboard/",
  "/admin/",
  "/team/",
  "/login",
  "/avregistrera",
  "/byt-mejl",
  "/glomt-losenord",
  "/nytt-losenord",
  "/verifiera",
];

const AI_OCH_SOKCRAWLARE = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: SPARRADE },
      ...AI_OCH_SOKCRAWLARE.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: SPARRADE,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
