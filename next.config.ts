import type { NextConfig } from "next";

/**
 * Säkerhetsheaders.
 *
 * Vercel sätter HSTS åt oss och inget annat. Resten står här, och de är alla
 * av samma sort: instruktioner till webbläsaren om vad den *inte* ska gå med
 * på. De kostar ingenting och stänger en hel klass av angrepp som annars
 * bygger på att webbläsaren är hjälpsam.
 *
 * Ordningen nedan är fallande efter vad de faktiskt skyddar mot här.
 */
/**
 * Värdar som bilder i sitecms-inlägg får laddas från (omslag och bilder i
 * brödtexten). Mellanslagsseparerad lista; `CMS_BILDVARDAR` i miljön ersätter
 * standardvärdet om sitecms flyttar sin mediabank. Bara https.
 */
const CMS_BILDVARDAR =
  process.env.CMS_BILDVARDAR?.trim() ||
  "https://sitecms.se https://*.public.blob.vercel-storage.com";

const SAKERHETSHEADERS = [
  /**
   * Innehållspolicyn. Den viktigaste och den enda som kräver eftertanke,
   * eftersom en för snäv policy tar sönder sidan tyst.
   *
   * `script-src 'self' 'unsafe-inline'` — `unsafe-inline` är kvar med öppna
   * ögon. Next.js strömmar sitt eget tillstånd i inline-taggar (`__next_f`)
   * och startsidan har en JSON-LD-tagg. Att bli av med det kräver en nonce,
   * och en nonce kräver middleware på varje request, vilket i sin tur gör
   * varje sida dynamisk. Det priset är inte värt det så länge tjänsten inte
   * återger någon främmande text som HTML. Undantaget är nyhetsinläggen
   * från sitecms, och deras HTML går genom en vitlistetvätt
   * (`lib/cms/sanitize.ts`) som tar bort skript, händelseattribut och
   * `javascript:`-länkar innan den når sidan.
   *
   * `frame-ancestors 'none'` är den rad som gör verklig nytta i dag. Den
   * hindrar att inloggningen och dashboarden läggs i en osynlig iframe på
   * någon annans sida — klickkapning mot "radera konto" är annars en knapp
   * som användaren tror är något helt annat.
   *
   * `form-action 'self'` hindrar att ett formulär postas någon annanstans.
   * Stripe-kassan är en redirect, inte ett formulär, så den påverkas inte.
   */
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: ${CMS_BILDVARDAR}`,
      "font-src 'self' data:",
      // Stripe är enda utgående anropet från webbläsaren.
      "connect-src 'self' https://api.stripe.com",
      "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; "),
  },

  /** Samma sak som `frame-ancestors`, för webbläsare som inte läser CSP. */
  { key: "X-Frame-Options", value: "DENY" },

  /**
   * Hindrar att webbläsaren gissar innehållstyp. Utan den kan en uppladdad
   * fil som serveras som text tolkas som skript — importfunktionen tar emot
   * filer, så gissningen är inte hypotetisk här.
   */
  { key: "X-Content-Type-Options", value: "nosniff" },

  /**
   * Bara ursprunget skickas vid navigering till andra sajter. Mejlen och
   * dashboarden länkar till artiklar, och en full referer hade berättat för
   * varje tidning vilken bolagssida länken kom från — alltså vem kunden
   * bevakar. Bevakningslistan är affärskänslig; den ska inte läcka i en
   * header.
   */
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },

  /** Tjänsten behöver varken kamera, mikrofon eller position. Säg det. */
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },

  /**
   * Sätts av Vercel redan, men bara med `max-age`. Här läggs subdomänerna
   * till — `send.kundnytt.se` bär mejlleveransen och ska inte gå att nå över
   * http. `preload` är medvetet **inte** med: den är i praktiken permanent,
   * och ett åtagande i den storleksordningen ska göras när domänen är stabil,
   * inte i en säkerhetsfix.
   */
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  /**
   * `x-powered-by: Next.js` säger vilken stack som körs och därmed vilka
   * sårbarheter som är värda att prova. Ingen nytta, bara upplysning.
   */
  poweredByHeader: false,

  async headers() {
    return [{ source: "/:path*", headers: SAKERHETSHEADERS }];
  },

  /**
   * Gissbara adresser till sidor som faktiskt bor under /dashboard.
   * Användare skriver "/konto" i adressfältet och möts av en 404 — dessa
   * fångar de uppenbara gissningarna. Permanenta (308): målen är stabila,
   * och en cachad omdirigering är precis vad vi vill ha här.
   *
   * Bara exakta träffar med ett självklart mål — inga catch-alls, ingen
   * gissningslek som riskerar att skugga framtida riktiga sidor.
   * (/team matchar inte /team/inbjudan, som är en riktig sida.)
   */
  async redirects() {
    return [
      { source: "/konto", destination: "/dashboard/konto", permanent: true },
      { source: "/team", destination: "/dashboard/team", permanent: true },
      {
        source: "/companies",
        destination: "/dashboard/companies",
        permanent: true,
      },
      // Svenska namnet på bolagssidan — resten av sajten talar svenska,
      // så det är den naturligaste gissningen av alla.
      {
        source: "/bolag",
        destination: "/dashboard/companies",
        permanent: true,
      },
      // Engelsk gissning på kontosidan, för den som vant sig vid att
      // dashboard-delen har engelska namn (companies, team).
      {
        source: "/dashboard/account",
        destination: "/dashboard/konto",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
