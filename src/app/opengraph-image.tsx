import { ImageResponse } from "next/og";

/**
 * Bilden som visas när någon klistrar in kundnytt.se i LinkedIn eller Slack.
 *
 * Fanns inte tidigare, och det syntes: `twitter:card` stod på `summary` utan
 * bild, så en delad länk renderades som en grå rad med en URL i. Eftersom
 * LinkedIn är den kanal där tjänstens köpare faktiskt finns, var det den mest
 * kostsamma bristen i hela SEO-genomgången — varje delning som gjordes såg ut
 * som skräppost.
 *
 * Ritad som ett pressklipp snarare än en produktskärm: vinjett i spärrad
 * versal, rubrik i tidningsgrad, källrad underst. Samma grepp som
 * inkorgskorten, av samma skäl — tjänsten säljer igenkänningen av en
 * morgontidning.
 *
 * Typsnittet är avsiktligt inte Schibsted Grotesk. Satori (motorn bakom
 * `ImageResponse`) behöver fontfilen som en buffert vid rendering, och den
 * enda vägen dit vore att hämta den över nätet under bygget — ett externt
 * anrop som gör att en deploy kan misslyckas för att Google Fonts har en dålig
 * dag. Bilden bär varumärket genom färg och komposition i stället; det är den
 * billigare halvan av likheten och den som inte kan gå sönder.
 */

export const alt =
  "Kundnytt — bevaka dina kundbolag i svensk lokal- och branschpress";

export const size = { width: 1200, height: 630 };

export const contentType = "image/png";

// Tokens skrivs ut som literaler: Satori läser ingen CSS-fil och kan inte lösa
// `var(--papper)`. Värdena speglar ljusa läget i globals.css.
const PAPPER = "#f4f3f0";
const INK = "#201d1a";
const INK_MILD = "#5b564e";
const INK_SVAG = "#8b8579";
const HAV = "#2c5c80";
const LINJE = "rgba(32, 29, 26, 0.12)";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: PAPPER,
          // Vänsterkanten i hav gör miniatyren identifierbar även i den
          // frimärksstorlek Slack visar den i, där all text är oläslig.
          borderLeft: `16px solid ${HAV}`,
          padding: "72px 80px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "baseline" }}>
            <span
              style={{ fontSize: 40, fontWeight: 600, color: INK, letterSpacing: "-0.02em" }}
            >
              Kundnytt
            </span>
            <span style={{ fontSize: 40, fontWeight: 600, color: HAV }}>.</span>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 56,
              fontSize: 19,
              letterSpacing: "0.16em",
              color: INK_MILD,
            }}
          >
            OMVÄRLDSBEVAKNING FÖR KUNDANSVARIGA
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 20,
              fontSize: 68,
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              color: INK,
              maxWidth: 900,
            }}
          >
            Få veta när det händer något hos dina kunder
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 27,
              lineHeight: 1.45,
              color: INK_MILD,
              maxWidth: 820,
            }}
          >
            Ett mejl varje morgon när bolagen du följer dyker upp i svensk
            lokal- och branschpress.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: `1px solid ${LINJE}`,
            paddingTop: 26,
            fontSize: 21,
            color: INK_SVAG,
          }}
        >
          <span>kundnytt.se</span>
          <span>Förvärv · konkurser · expansioner · ägarbyten</span>
        </div>
      </div>
    ),
    size,
  );
}
