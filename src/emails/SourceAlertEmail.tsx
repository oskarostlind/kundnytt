import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

export interface SourceAlertRow {
  source: string;
  verdict: string;
  note: string;
}

interface SourceAlertEmailProps {
  rows: SourceAlertRow[];
  ranAt: Date;
}

// Morgontidningspaletten — mejlklienter klarar inte CSS-variabler, därav hex.
const PAPPER = "#f4f3f0";
const ARK = "#fffefc";
const INK = "#201d1a";
const INK_MILD = "#5b564e";
const INK_SVAG = "#8b8579";
const HAV = "#2c5c80";
const ROST = "#a03e33";
const LINJE = "#e7e4de";

const FONT_SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const FONT_MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', monospace";

const styles = {
  body: {
    margin: "0 auto",
    backgroundColor: PAPPER,
    fontFamily: FONT_SANS,
    color: INK,
  },
  container: {
    margin: "0 auto",
    maxWidth: "560px",
    padding: "32px 16px",
  },
  wordmark: {
    margin: "0 0 20px",
    textAlign: "center" as const,
    fontSize: "20px",
    fontWeight: 700,
    letterSpacing: "-0.01em",
    color: INK,
  },
  ark: {
    backgroundColor: ARK,
    border: `1px solid ${LINJE}`,
    borderRadius: "12px",
    padding: "24px 24px 20px",
  },
  kicker: {
    margin: "0 0 10px",
    fontFamily: FONT_MONO,
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
    color: ROST,
  },
  rostDot: {
    display: "inline-block",
    width: "6px",
    height: "6px",
    borderRadius: "6px",
    backgroundColor: ROST,
    verticalAlign: "middle",
    marginRight: "8px",
  },
  heading: {
    margin: "0 0 10px",
    fontSize: "20px",
    fontWeight: 600,
    lineHeight: "26px",
    letterSpacing: "-0.01em",
    color: INK,
  },
  intro: {
    margin: "0 0 4px",
    fontSize: "14px",
    lineHeight: "22px",
    color: INK_MILD,
  },
  rowDivider: {
    margin: "16px 0",
    borderTop: `1px solid ${LINJE}`,
  },
  rowTitle: {
    margin: "0 0 2px",
    fontSize: "14px",
    fontWeight: 600,
    lineHeight: "20px",
    color: INK,
  },
  rowNote: {
    margin: 0,
    fontSize: "14px",
    lineHeight: "20px",
    color: INK_MILD,
  },
  debugNote: {
    margin: "20px 0 0",
    paddingTop: "16px",
    borderTop: `1px solid ${LINJE}`,
    fontFamily: FONT_MONO,
    fontSize: "12px",
    lineHeight: "18px",
    color: INK_SVAG,
  },
  timestamp: {
    margin: "16px 0 0",
    textAlign: "center" as const,
    fontFamily: FONT_MONO,
    fontSize: "11px",
    letterSpacing: "0.02em",
    color: INK_SVAG,
  },
} as const;

/**
 * Larmmejl när en källa tystnat eller gått sönder.
 *
 * Avsiktligt torftigt. Det här är inte ett mejl någon ska vilja läsa, det är
 * ett mejl som ska gå att förstå på fem sekunder klockan sju på morgonen:
 * vilken källa, vad som hände, vad man gör åt det.
 */
export function SourceAlertEmail({ rows, ranAt }: SourceAlertEmailProps) {
  const names = rows.map((row) => row.source).join(", ");

  return (
    <Html lang="sv">
      <Head />
      <Preview>{`Bevakningen är inte fullständig: ${names}`}</Preview>
      <Tailwind>
        <Body style={styles.body}>
          <Container style={styles.container}>
            <Text style={styles.wordmark}>
              Kundnytt<span style={{ color: HAV }}>.</span>
            </Text>

            <Section style={styles.ark}>
              <Text style={styles.kicker}>Kundnytt — källvarning</Text>
              <Heading style={styles.heading}>
                {rows.length === 1
                  ? "En källa levererade inte i natt"
                  : `${rows.length} källor levererade inte i natt`}
              </Heading>
              <Text style={styles.intro}>
                Morgonkörningen gick igenom, men nedanstående källor bidrog
                ingenting. Nyheter kan alltså ha missats utan att det syns på
                morgonmejlet.
              </Text>

              {rows.map((row) => (
                <Section key={row.source} style={styles.rowDivider}>
                  <Text style={styles.rowTitle}>
                    <span style={styles.rostDot} />
                    {row.source} — {row.verdict}
                  </Text>
                  <Text style={styles.rowNote}>{row.note}</Text>
                </Section>
              ))}

              <Text style={styles.debugNote}>
                Kör /api/debug/source-test med ?probe=1 för att se vad källan
                faktiskt svarade.
              </Text>
            </Section>

            <Text style={styles.timestamp}>{ranAt.toISOString()}</Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}

export default SourceAlertEmail;
