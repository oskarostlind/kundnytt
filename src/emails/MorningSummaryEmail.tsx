import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";
import {
  describeArticleAge,
  resolveArticleLinkLabel,
  resolveArticleSnippet,
} from "@/lib/email/articlePresentation";
import {
  companyPageUrl,
  dashboardUrl,
  sourceLabel,
} from "@/lib/email/emailNewsGroups";
import { groupJobAdsByRole } from "@/lib/email/groupJobAds";
import {
  procurementMailVerb,
  type ProcurementMailOutcome,
} from "@/lib/email/procurementCopy";
import {
  buildSummaryLine,
  countBackgroundCompanies,
} from "@/lib/email/morningSummaryCopy";
import { formatNewsDate } from "@/lib/utils/formatDate";

export interface MorningSummaryNewsItem {
  id: string;
  title: string;
  snippet: string | null;
  url: string;
  companyName: string;
  /**
   * Bolagets id i appen, för länken från bolagsnamnet till bolagssidan.
   * Frivilligt: anropare utan id (testmejlet, äldre vägar) får ett mejl
   * utan den länken, inte ett trasigt.
   */
  companyId?: string;
  publishedAt: Date | null;
  /**
   * Adresserna till de *andra* publiceringarna som `alsoCount` räknar, när
   * de är kända. Visas som "+ N källor till: a.se · b.se". Vy-modell, inte
   * lagrat — se `mergeDuplicateEmailNews`.
   */
  otherSources?: { url: string; label?: string | null }[];
  /**
   * Antal *ytterligare* publiceringar av samma händelse, när raden
   * representerar ett kluster. Se `clusterByEvent`.
   *
   * Räknas ut vid leveransen och inte lagrat: samma artikel kan ingå i ett
   * kluster i ett mejl och stå ensam i ett annat, beroende på vad som hunnit
   * publiceras när mejlet byggs.
   */
  alsoCount?: number;
  /**
   * Antal ytterligare händelser om samma bolag som inte fick plats i mejlet
   * — taket per bolag, se `resolveNewsPerCompany`. Sätts på bolagets sista
   * rad; resten finns på bolagssidan i appen.
   */
  moreFromCompanyCount?: number;
}

export interface MorningSummaryJobAdItem {
  id: string;
  /** Bolagets id i appen — se `MorningSummaryNewsItem.companyId`. */
  companyId?: string;
  headline: string;
  employerName: string;
  occupation: string | null;
  municipality: string | null;
  url: string;
  companyName: string;
  publishedAt: Date | null;
}

/**
 * En upphandling i mejlet — se `deliver/procurementPolicy.ts` för vilka som
 * får komma hit (högst en gång, aldrig äldre rader, aldrig historik).
 */
export interface MorningSummaryProcurementItem {
  id: string;
  companyId?: string;
  companyName: string;
  title: string;
  buyerName: string | null;
  url: string;
  publishedAt: Date | null;
  outcome: ProcurementMailOutcome;
  /** Fler upphandlingar för bolaget som inte fick plats i mejlet. */
  moreFromCompanyCount?: number;
}

interface MorningSummaryEmailProps {
  newsItems: MorningSummaryNewsItem[];
  possibleItems?: MorningSummaryNewsItem[];
  /**
   * Jobbannonser. Egen sektion och inte inblandade bland artiklarna, därför
   * att de besvarar en annan fråga: inte "vad har hänt" utan "vad förbereder
   * de". En AM läser dem med annan blick.
   */
  jobAds?: MorningSummaryJobAdItem[];
  /**
   * Bakgrund från bolag som söktes för första gången.
   *
   * Egen sektion, och aldrig inblandad bland de färska artiklarna. Ett bolag
   * som lades till i går har ingen "nyhet från i natt" — det har en historia,
   * och att presentera en artikel från mars som nattens fynd är att ljuga om
   * det enda mejlet lovar.
   */
  backgroundItems?: MorningSummaryNewsItem[];
  backgroundJobAds?: MorningSummaryJobAdItem[];
  /** Upphandlingar där ett bevakat bolag vann, förlorade eller deltog. */
  procurementItems?: MorningSummaryProcurementItem[];
  /**
   * Bakgrundsposter som föll bort på mejlets tak. Sägs rakt ut i mejlet: ett
   * tak som döljer att det finns mer är samma sak som att tappa bort det.
   */
  backgroundOverflow?: number;
  /**
   * Osäkra träffar som föll bort på bolagets tak. Samma princip som
   * `backgroundOverflow`: ett tak som tiger om att det finns mer är
   * omöjligt att skilja från att posterna aldrig hittades.
   */
  possibleOverflow?: number;
  staleOverflow?: number;
  unsubscribeUrl?: string | null;
  /**
   * Tjänstens publika adress (`resolveAppBaseUrl`). Bolagsnamnen länkar till
   * bolagssidan och foten till Start när den finns; utan den utelämnas
   * länkarna hellre än att peka fel.
   */
  appBaseUrl?: string | null;
  /**
   * Injicerbar för test och för adminsidans förhandsvisning, så att
   * åldersmarkeringarna blir deterministiska.
   */
  now?: Date;
}

function buildJobAdSubtitle(item: MorningSummaryJobAdItem): string {
  return [item.occupation, item.municipality].filter(Boolean).join(" · ");
}

// Morgontidningspaletten — mejlklienter klarar inte CSS-variabler, därav hex.
const PAPPER = "#f4f3f0";
const ARK = "#fffefc";
const FALT = "#edebe6";
const INK = "#201d1a";
const INK_MILD = "#5b564e";
const INK_SVAG = "#8b8579";
const HAV = "#2c5c80";
const GRAN = "#2e6b4f";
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
    maxWidth: "640px",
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
    padding: "28px 28px 24px",
  },
  heading: {
    margin: "0 0 8px",
    fontSize: "26px",
    fontWeight: 600,
    lineHeight: "32px",
    letterSpacing: "-0.02em",
    color: INK,
  },
  summaryLine: {
    margin: 0,
    fontSize: "15px",
    lineHeight: "22px",
    color: INK_MILD,
  },
  divider: {
    margin: "24px 0",
    border: "none",
    borderTop: `1px solid ${LINJE}`,
  },
  dot: {
    display: "inline-block",
    width: "6px",
    height: "6px",
    borderRadius: "6px",
    backgroundColor: HAV,
    verticalAlign: "middle",
    marginRight: "8px",
  },
  kicker: {
    margin: "0 0 8px",
    fontFamily: FONT_MONO,
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
    color: INK_MILD,
  },
  itemTitle: {
    margin: "0 0 8px",
    fontSize: "18px",
    fontWeight: 600,
    lineHeight: "24px",
    letterSpacing: "-0.01em",
    color: INK,
  },
  itemTitleLink: {
    color: INK,
    textDecoration: "underline",
  },
  snippet: {
    margin: "0 0 10px",
    fontSize: "14px",
    lineHeight: "22px",
    color: INK_MILD,
  },
  byline: {
    margin: "0 0 12px",
    fontFamily: FONT_MONO,
    fontSize: "11px",
    letterSpacing: "0.02em",
    color: INK_SVAG,
  },
  ctaLink: {
    fontSize: "14px",
    fontWeight: 600,
    color: HAV,
    textDecoration: "underline",
  },
  sectionKicker: {
    margin: "0 0 6px",
    fontFamily: FONT_MONO,
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
    color: INK,
  },
  sectionIntro: {
    margin: "0 0 16px",
    fontSize: "13px",
    lineHeight: "20px",
    color: INK_MILD,
  },
  compactKicker: {
    margin: "0 0 2px",
    fontFamily: FONT_MONO,
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: "0.06em",
    color: INK_SVAG,
  },
  compactLink: {
    fontSize: "14px",
    lineHeight: "20px",
    color: INK,
    textDecoration: "underline",
  },
  compactSubtitle: {
    margin: "4px 0 0",
    fontFamily: FONT_MONO,
    fontSize: "12px",
    lineHeight: "18px",
    color: INK_SVAG,
  },
  jobAdCard: {
    marginBottom: "12px",
    backgroundColor: FALT,
    borderRadius: "8px",
    padding: "12px 16px",
  },
  placeLink: {
    color: INK_MILD,
    textDecoration: "underline",
  },
  jobAdLink: {
    fontSize: "14px",
    fontWeight: 600,
    lineHeight: "20px",
    color: INK,
    textDecoration: "underline",
  },
  overflowNote: {
    margin: "16px 0 0",
    fontSize: "13px",
    lineHeight: "20px",
    color: INK_MILD,
  },
  footerText: {
    margin: 0,
    fontSize: "12px",
    lineHeight: "18px",
    color: INK_SVAG,
  },
  footerLink: {
    color: INK_SVAG,
    textDecoration: "underline",
  },
  companyLink: {
    color: "inherit",
    textDecoration: "underline",
  },
  procurementRow: {
    marginBottom: "12px",
  },
  procurementText: {
    margin: 0,
    fontSize: "14px",
    lineHeight: "21px",
    color: INK,
  },
  procurementCompany: {
    fontWeight: 600,
    color: INK,
  },
  // Vann i grönt — samma "positivt" som appens gran. Förlorade och deltog
  // i den lugna textfärgen: ett förlorat anbud är information, inte ett larm.
  procurementWon: {
    fontWeight: 600,
    color: GRAN,
  },
  procurementVerb: {
    color: INK_MILD,
  },
  sourcesLine: {
    margin: "-4px 0 12px",
    fontSize: "12px",
    lineHeight: "18px",
    color: INK_SVAG,
  },
  sourceLink: {
    color: INK_MILD,
    textDecoration: "underline",
  },
  openLink: {
    fontSize: "14px",
    fontWeight: 600,
    color: HAV,
    textDecoration: "underline",
  },
} as const;

function OtherSources({ item }: { item: MorningSummaryNewsItem }) {
  const sources = item.otherSources ?? [];

  if (sources.length === 0) {
    return null;
  }

  return (
    <Text style={styles.sourcesLine}>
      + {sources.length} {sources.length === 1 ? "källa" : "källor"} till:{" "}
      {sources.map((source, index) => (
        <span key={source.url}>
          {index > 0 ? " · " : ""}
          <Link href={source.url} style={styles.sourceLink}>
            {sourceLabel(source)}
          </Link>
        </span>
      ))}
    </Text>
  );
}

export function MorningSummaryEmail({
  newsItems,
  possibleItems = [],
  jobAds = [],
  backgroundItems = [],
  backgroundJobAds = [],
  procurementItems = [],
  backgroundOverflow = 0,
  possibleOverflow = 0,
  staleOverflow = 0,
  unsubscribeUrl = null,
  appBaseUrl = null,
  now = new Date(),
}: MorningSummaryEmailProps) {
  const startUrl = dashboardUrl(appBaseUrl);
  // Bolagsnamnet som länk till bolagssidan — mejlets genväg till "slå upp
  // bolaget innan jag ringer". Utan id eller adress: bara namnet.
  const companyLabel = (name: string, companyId?: string) => {
    const href = companyPageUrl(appBaseUrl, companyId);

    return href ? (
      <Link href={href} style={styles.companyLink}>
        {name}
      </Link>
    ) : (
      name
    );
  };

  const backgroundCompanies = countBackgroundCompanies(
    backgroundItems,
    backgroundJobAds,
  );
  const groupedJobAds = groupJobAdsByRole(jobAds);
  // Samma räknare som ämnesraden, och av samma skäl: ingressen ska säga det
  // antal kort läsaren ser. Se `countRenderedJobAds`.
  const summaryLine = buildSummaryLine(
    newsItems.length,
    backgroundCompanies,
    groupedJobAds.reduce((total, group) => total + group.places.length, 0),
    procurementItems.length,
  );

  return (
    <Html lang="sv">
      <Head />
      <Preview>{summaryLine}</Preview>
      <Tailwind>
        <Body style={styles.body}>
          <Container style={styles.container}>
            <Text style={styles.wordmark}>
              Kundnytt<span style={{ color: HAV }}>.</span>
            </Text>

            <Section style={styles.ark}>
              <Section>
                <Heading style={styles.heading}>Morgonsammanfattning</Heading>
                <Text style={styles.summaryLine}>{summaryLine}</Text>
                {staleOverflow > 0 ? (
                  <Text style={styles.summaryLine}>
                    {staleOverflow === 1
                      ? "1 äldre träff hittades också — den finns på bolagets sida i Kundnytt."
                      : `${staleOverflow} äldre träffar hittades också — de finns på bolagens sidor i Kundnytt.`}
                  </Text>
                ) : null}
              </Section>

              {newsItems.map((item) => {
                // Null när ingressen bara upprepar rubriken — se
                // `articlePresentation`. Då renderas inget stycke alls;
                // rubriken en gång till ser ut som ett fel, och en rad om att
                // beskrivningen saknas är inte värd sin plats.
                const snippet = resolveArticleSnippet(item.title, item.snippet);
                const age = describeArticleAge(item.publishedAt, now);

                return (
                  <Section key={item.id}>
                    <Hr style={styles.divider} />
                    <Text style={styles.kicker}>
                      <span style={styles.dot} />
                      {companyLabel(item.companyName, item.companyId)}
                    </Text>
                    <Heading as="h2" style={styles.itemTitle}>
                      <Link href={item.url} style={styles.itemTitleLink}>
                        {item.title}
                      </Link>
                    </Heading>
                    {snippet ? (
                      <Text style={styles.snippet}>{snippet}</Text>
                    ) : null}
                    <Text style={styles.byline}>
                      {formatNewsDate(item.publishedAt)}
                      {age ? ` · ${age}` : ""}
                      {item.alsoCount &&
                      !(item.otherSources && item.otherSources.length > 0)
                        ? ` · +${item.alsoCount} fler källor`
                        : ""}
                      {item.moreFromCompanyCount
                        ? ` · +${item.moreFromCompanyCount} fler om bolaget i Kundnytt`
                        : ""}
                    </Text>
                    {item.otherSources && item.otherSources.length > 0 ? (
                      <Text style={styles.sourcesLine}>
                        + {item.otherSources.length}{" "}
                        {item.otherSources.length === 1 ? "källa" : "källor"}{" "}
                        till:{" "}
                        {item.otherSources.map((source, index) => (
                          <span key={source.url}>
                            {index > 0 ? " · " : ""}
                            <Link href={source.url} style={styles.sourceLink}>
                              {sourceLabel(source)}
                            </Link>
                          </span>
                        ))}
                      </Text>
                    ) : null}
                    <Link href={item.url} style={styles.ctaLink}>
                      {resolveArticleLinkLabel(item.url)}
                    </Link>
                  </Section>
                );
              })}

              {possibleItems.length > 0 ? (
                <Section>
                  <Hr style={styles.divider} />
                  <Text style={styles.sectionKicker}>
                    <span style={styles.dot} />
                    Kanske relevant
                  </Text>
                  <Text style={styles.sectionIntro}>
                    Artiklar som matchade sökningen men inte nämner bolaget vid
                    namn i rubriken. De ligger under osäkra träffar på
                    bolagets sida.
                  </Text>

                  {possibleItems.map((item) => (
                    <Section key={item.id} style={{ marginBottom: "12px" }}>
                      <Text style={styles.compactKicker}>
                        {companyLabel(item.companyName, item.companyId)}
                      </Text>
                      <Link href={item.url} style={styles.compactLink}>
                        {item.title}
                      </Link>
                      <OtherSources item={item} />
                    </Section>
                  ))}

                  {possibleOverflow > 0 ? (
                    <Text style={styles.overflowNote}>
                      Ytterligare {possibleOverflow} osäkra träffar togs inte
                      med här. De finns under osäkra träffar på bolagens sidor.
                    </Text>
                  ) : null}
                </Section>
              ) : null}

              {procurementItems.length > 0 ? (
                <Section>
                  <Hr style={styles.divider} />
                  <Text style={styles.sectionKicker}>
                    <span style={styles.dot} />
                    Upphandlingar
                  </Text>
                  <Text style={styles.sectionIntro}>
                    Avgjorda offentliga upphandlingar där ett av dina bolag
                    lämnat anbud, enligt EU:s upphandlingsdatabas TED.
                  </Text>

                  {procurementItems.map((item) => (
                    <Section key={item.id} style={styles.procurementRow}>
                      <Text style={styles.procurementText}>
                        <span
                          style={
                            item.outcome === "WON"
                              ? styles.procurementWon
                              : styles.procurementCompany
                          }
                        >
                          {companyLabel(item.companyName, item.companyId)}
                        </span>{" "}
                        <span
                          style={
                            item.outcome === "WON"
                              ? styles.procurementWon
                              : styles.procurementVerb
                          }
                        >
                          {procurementMailVerb(item.outcome, item.buyerName)}:
                        </span>{" "}
                        <Link href={item.url} style={styles.compactLink}>
                          {item.title}
                        </Link>
                      </Text>
                      <Text style={styles.compactSubtitle}>
                        {formatNewsDate(item.publishedAt)}
                        {item.moreFromCompanyCount
                          ? ` · + ${item.moreFromCompanyCount} till om bolaget i Kundnytt`
                          : ""}
                      </Text>
                    </Section>
                  ))}
                </Section>
              ) : null}

              {jobAds.length > 0 ? (
                <Section>
                  <Hr style={styles.divider} />
                  <Text style={styles.sectionKicker}>
                    <span style={styles.dot} />
                    Nya jobbannonser
                  </Text>
                  <Text style={styles.sectionIntro}>
                    Rekrytering syns i Platsbanken innan den syns i pressen.
                    Samma tjänst utlyst på flera orter är oftast en expansion.
                  </Text>

                  {groupedJobAds.map(({ lead, places }) => (
                    <Section key={lead.id} style={styles.jobAdCard}>
                      <Text style={styles.compactKicker}>
                        {companyLabel(lead.companyName, lead.companyId)}
                      </Text>
                      {/*
                        Grupperat kort bär yrket som rubrik, inte den första
                        annonsens rubrik. Orefields skrev "…nästa
                        kranbilsförare i Kiruna!" på en av fyra — den rubriken
                        över en lista med fyra orter hade pekat ut fel ort.
                      */}
                      <Link href={lead.url} style={styles.jobAdLink}>
                        {places.length > 1 && lead.occupation
                          ? lead.occupation
                          : lead.headline}
                      </Link>
                      {}
                      {places.length > 1 ? (
                        <Text style={styles.compactSubtitle}>
                          {places.map((place, index) => (
                            <span key={place.url}>
                              {index > 0 ? " · " : ""}
                              <Link href={place.url} style={styles.placeLink}>
                                {place.label}
                              </Link>
                            </span>
                          ))}
                        </Text>
                      ) : buildJobAdSubtitle(lead) ? (
                        <Text style={styles.compactSubtitle}>
                          {buildJobAdSubtitle(lead)}
                        </Text>
                      ) : null}
                    </Section>
                  ))}
                </Section>
              ) : null}

              {backgroundItems.length > 0 || backgroundJobAds.length > 0 ? (
                <Section>
                  <Hr style={styles.divider} />
                  <Text style={styles.sectionKicker}>
                    <span style={styles.dot} />
                    Bakgrund på nya bolag
                  </Text>
                  <Text style={styles.sectionIntro}>
                    Första sökningen på {backgroundCompanies} bolag i din
                    bevakning. Det här är historik, inte nyheter från i natt —
                    urvalet är det senaste som hittades om vart och ett.
                  </Text>

                  {backgroundItems.map((item) => (
                    <Section key={item.id} style={{ marginBottom: "12px" }}>
                      <Text style={styles.compactKicker}>
                        {companyLabel(item.companyName, item.companyId)} ·{" "}
                        {formatNewsDate(item.publishedAt)}
                      </Text>
                      <Link href={item.url} style={styles.compactLink}>
                        {item.title}
                      </Link>
                      <OtherSources item={item} />
                    </Section>
                  ))}

                  {backgroundJobAds.map((item) => {
                    const subtitle = buildJobAdSubtitle(item);

                    return (
                      <Section key={item.id} style={{ marginBottom: "12px" }}>
                        <Text style={styles.compactKicker}>
                          {companyLabel(item.companyName, item.companyId)} ·
                          Jobbannons
                        </Text>
                        <Link href={item.url} style={styles.compactLink}>
                          {item.headline}
                        </Link>
                        {subtitle ? (
                          <Text style={styles.compactSubtitle}>{subtitle}</Text>
                        ) : null}
                      </Section>
                    );
                  })}

                  {backgroundOverflow > 0 ? (
                    <Text style={styles.overflowNote}>
                      Ytterligare {backgroundOverflow} träffar sparades utan att
                      tas med här. De finns på bolagens sidor i Kundnytt.
                    </Text>
                  ) : null}
                </Section>
              ) : null}
            </Section>

            <Section style={{ marginTop: "24px", textAlign: "center" }}>
              {startUrl ? (
                <Text style={{ margin: "0 0 12px" }}>
                  <Link href={startUrl} style={styles.openLink}>
                    Öppna Kundnytt
                  </Link>
                </Text>
              ) : null}
              <Text style={styles.footerText}>
                Detta mejl skickades automatiskt efter nattens nyhetssökning.
              </Text>
              {unsubscribeUrl ? (
                <Text style={{ ...styles.footerText, marginTop: "8px" }}>
                  <Link href={unsubscribeUrl} style={styles.footerLink}>
                    Avsluta morgonmejlet
                  </Link>
                </Text>
              ) : null}
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}

export default MorningSummaryEmail;
