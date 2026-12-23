import {
  SourceAlertEmail,
  type SourceAlertRow,
} from "@/emails/SourceAlertEmail";
import { describeArticleAge } from "@/lib/email/articlePresentation";
import {
  dashboardUrl,
  mergeDuplicateEmailNews,
} from "@/lib/email/emailNewsGroups";
import {
  countRenderedJobAds,
  groupJobAdsByRole,
} from "@/lib/email/groupJobAds";
import {
  buildMorningSubject,
  countBackgroundCompanies,
} from "@/lib/email/morningSummaryCopy";
import {
  MorningSummaryEmail,
  type MorningSummaryJobAdItem,
  type MorningSummaryNewsItem,
  type MorningSummaryProcurementItem,
} from "@/emails/MorningSummaryEmail";
import { procurementMailSentence } from "@/lib/email/procurementCopy";
import {
  formatErrorCause,
  formatErrorMessage,
} from "@/lib/utils/formatError";
import { render } from "@react-email/render";
import { resolveFromAddress } from "@/lib/email/sender";
import { sendEmail } from "@/lib/email/transport";


export type {
  MorningSummaryJobAdItem,
  MorningSummaryNewsItem,
  MorningSummaryProcurementItem,
  SourceAlertRow,
};

export interface SendMorningSummaryResult {
  id: string;
}

export class EmailServiceError extends Error {
  readonly cause?: unknown;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "EmailServiceError";
    this.cause = options?.cause;
  }
}

/**
 * Huvudena som ger Gmail och Outlook en egen avregistreringsknapp vid
 * avsändarnamnet (RFC 8058 respektive RFC 2369).
 *
 * De två hör ihop: `List-Unsubscribe-Post` är det som gör knappen till ett
 * klick i stället för en omväg via webbläsaren, men den räknas bara när
 * `List-Unsubscribe` också bär en `https`-URL. `mailto:` utelämnas medvetet —
 * vi har ingen inkorg som läser och behandlar sådana, och ett huvud som lovar
 * något vi inte gör är sämre än inget huvud.
 */
function buildListUnsubscribeHeaders(
  unsubscribeUrl: string | null,
): Record<string, string> | undefined {
  if (!unsubscribeUrl) {
    return undefined;
  }

  // Enklicksvägen är API-rutten, inte bekräftelsesidan: klienten förväntar sig
  // en tom 200 och tolkar en HTML-sida som misslyckande.
  const oneClick = unsubscribeUrl.replace("/avregistrera?", "/api/avregistrera?");

  return {
    "List-Unsubscribe": `<${oneClick}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

function buildMorningSummaryText(
  newsItems: MorningSummaryNewsItem[],
  possibleItems: MorningSummaryNewsItem[],
  jobAds: MorningSummaryJobAdItem[],
  backgroundItems: MorningSummaryNewsItem[],
  backgroundJobAds: MorningSummaryJobAdItem[],
  backgroundOverflow: number,
  possibleOverflow: number,
  staleOverflow: number,
  unsubscribeUrl: string | null,
  appBaseUrl: string | null,
  now: Date,
  procurementItems: MorningSummaryProcurementItem[] = [],
): string {
  const lines: string[] = ["Morgonsammanfattning", ""];

  if (staleOverflow > 0) {
    lines.push(
      staleOverflow === 1
        ? "1 äldre träff hittades också — den finns på bolagets sida i Kundnytt."
        : `${staleOverflow} äldre träffar hittades också — de finns på bolagens sidor i Kundnytt.`,
      "",
    );
  }

  if (newsItems.length > 0) {
    lines.push("NYHETER");
    for (const item of newsItems) {
      // Åldern står med här av samma skäl som i HTML-versionen: textdelen är
      // vad en del klienter faktiskt visar, och de två får inte säga olika
      // saker om samma artikel.
      const age = describeArticleAge(item.publishedAt, now);
      const also = item.alsoCount ? ` (+${item.alsoCount} fler källor)` : "";
      const more = item.moreFromCompanyCount
        ? ` (+${item.moreFromCompanyCount} fler om bolaget i Kundnytt)`
        : "";

      lines.push(
        `- ${item.companyName}: ${item.title}${age ? ` (${age})` : ""}${also}${more}`,
        `  ${item.url}`,
        ...(item.otherSources ?? []).map((source) => `  Även: ${source.url}`),
      );
    }
    lines.push("");
  }

  if (procurementItems.length > 0) {
    lines.push("UPPHANDLINGAR");
    for (const item of procurementItems) {
      const more = item.moreFromCompanyCount
        ? ` (+ ${item.moreFromCompanyCount} till om bolaget i Kundnytt)`
        : "";

      lines.push(`- ${procurementMailSentence(item)}${more}`, `  ${item.url}`);
    }
    lines.push("");
  }

  if (jobAds.length > 0) {
    lines.push("NYA JOBBANNONSER");
    for (const { lead, places } of groupJobAdsByRole(jobAds)) {
      if (places.length > 1) {
        const role = lead.occupation ?? lead.headline;

        lines.push(
          `- ${lead.companyName}: ${role} på ${places.length} orter`,
          ...places.map((place) => `  ${place.label}: ${place.url}`),
        );

        continue;
      }

      const where = [lead.occupation, lead.municipality]
        .filter(Boolean)
        .join(", ");

      lines.push(
        `- ${lead.companyName}: ${lead.headline}${where ? ` (${where})` : ""}`,
        `  ${lead.url}`,
      );
    }
    lines.push("");
  }

  if (possibleItems.length > 0) {
    lines.push("KANSKE RELEVANT");
    for (const item of possibleItems) {
      lines.push(
        `- ${item.companyName}: ${item.title}`,
        `  ${item.url}`,
        ...(item.otherSources ?? []).map((source) => `  Även: ${source.url}`),
      );
    }
    if (possibleOverflow > 0) {
      lines.push(
        `Ytterligare ${possibleOverflow} osäkra träffar finns på bolagens sidor.`,
      );
    }
    lines.push("");
  }

  if (backgroundItems.length > 0 || backgroundJobAds.length > 0) {
    lines.push("BAKGRUND PÅ NYA BOLAG");
    for (const item of backgroundItems) {
      lines.push(
        `- ${item.companyName}: ${item.title}`,
        `  ${item.url}`,
        ...(item.otherSources ?? []).map((source) => `  Även: ${source.url}`),
      );
    }
    for (const ad of backgroundJobAds) {
      lines.push(
        `- ${ad.companyName} (jobbannons): ${ad.headline}`,
        `  ${ad.url}`,
      );
    }
    if (backgroundOverflow > 0) {
      lines.push(
        `Ytterligare ${backgroundOverflow} träffar finns på bolagens sidor i Kundnytt.`,
      );
    }
  }

  const startUrl = dashboardUrl(appBaseUrl);

  if (startUrl) {
    lines.push("", "Öppna Kundnytt:", startUrl);
  }

  if (unsubscribeUrl) {
    lines.push("", "Avsluta morgonmejlet:", unsubscribeUrl);
  }

  return lines.join("\n");
}

export interface MorningSummaryContentOptions {
  possibleItems?: MorningSummaryNewsItem[];
  jobAds?: MorningSummaryJobAdItem[];
  backgroundItems?: MorningSummaryNewsItem[];
  backgroundJobAds?: MorningSummaryJobAdItem[];
  procurementItems?: MorningSummaryProcurementItem[];
  backgroundOverflow?: number;
  possibleOverflow?: number;
  staleOverflow?: number;
  unsubscribeUrl?: string | null;
  appBaseUrl?: string | null;
  now?: Date;
}

/**
 * Ämnesrad, HTML och textdel för morgonmejlet — utan att skicka något.
 *
 * Utbruten ur `sendMorningSummary` så att mejlet kan renderas för
 * förhandsvisning och verifiering utan mejlleverantör. Dubbletterna slås
 * ihop här (`mergeDuplicateEmailNews`), *efter* att leveransen bestämt
 * innehållet och räknat sin `Delivery`-rad: ämnesraden räknar raderna som
 * syns, Delivery räknar artiklarna som levererats.
 */
export async function renderMorningSummary(
  inputNewsItems: MorningSummaryNewsItem[],
  options: MorningSummaryContentOptions = {},
): Promise<{ subject: string; html: string; text: string }> {
  const now = options.now ?? new Date();
  const newsItems = mergeDuplicateEmailNews(inputNewsItems);
  const possibleItems = mergeDuplicateEmailNews(options.possibleItems ?? []);
  const jobAds = options.jobAds ?? [];
  const backgroundItems = mergeDuplicateEmailNews(options.backgroundItems ?? []);
  const backgroundJobAds = options.backgroundJobAds ?? [];
  const backgroundOverflow = options.backgroundOverflow ?? 0;
  const possibleOverflow = options.possibleOverflow ?? 0;
  const staleOverflow = options.staleOverflow ?? 0;
  const unsubscribeUrl = options.unsubscribeUrl ?? null;
  const appBaseUrl = options.appBaseUrl ?? null;
  const procurementItems = options.procurementItems ?? [];

  // Räknaren härleds ur den renderade listan och inte ur `jobAds` — se
  // `countRenderedJobAds` för morgonen då ämnesraden lovade fem annonser
  // och mejlet visade fyra.
  const subject = buildMorningSubject(
    newsItems.length,
    countRenderedJobAds(jobAds),
    countBackgroundCompanies(backgroundItems, backgroundJobAds),
    procurementItems.length,
  );

  const html = await render(
    MorningSummaryEmail({
      newsItems,
      possibleItems,
      jobAds,
      backgroundItems,
      backgroundJobAds,
      backgroundOverflow,
      possibleOverflow,
      staleOverflow,
      unsubscribeUrl,
      appBaseUrl,
      procurementItems,
      now,
    }),
  );

  const text = buildMorningSummaryText(
    newsItems,
    possibleItems,
    jobAds,
    backgroundItems,
    backgroundJobAds,
    backgroundOverflow,
    possibleOverflow,
    staleOverflow,
    unsubscribeUrl,
    appBaseUrl,
    now,
    procurementItems,
  );

  return { subject, html, text };
}

export class EmailService {
  private readonly adminEmail: string;
  private readonly fromEmail: string;

  constructor(options: { adminEmail: string; fromEmail?: string }) {
    this.adminEmail = options.adminEmail;
    this.fromEmail = options.fromEmail ?? resolveFromAddress();
  }

  static fromEnv(): EmailService {
    const adminEmail = process.env.ADMIN_EMAIL;

    if (!adminEmail) {
      throw new EmailServiceError("Missing environment variable: ADMIN_EMAIL");
    }

    return new EmailService({ adminEmail });
  }

  async sendMorningSummary(
    newsItems: MorningSummaryNewsItem[],
    options?: {
      to?: string;
      possibleItems?: MorningSummaryNewsItem[];
      jobAds?: MorningSummaryJobAdItem[];
      /** Bakgrund från bolag som söktes för första gången. */
      backgroundItems?: MorningSummaryNewsItem[];
      backgroundJobAds?: MorningSummaryJobAdItem[];
      /** Bakgrundsposter som föll bort på mejlets tak. */
      backgroundOverflow?: number;
      /** Osäkra träffar som föll bort på bolagets tak. */
      possibleOverflow?: number;
      /** Träffar som var för gamla för att kallas nya. */
      staleOverflow?: number;
      /**
       * Färdigbyggd av anroparen, som är den enda som känner både användarens
       * id och tjänstens publika adress. Null när den inte gick att bygga —
       * mejlet skickas ändå, men utan länk.
       */
      unsubscribeUrl?: string | null;
      /** Tjänstens publika adress — länkar till bolagssidorna och Start. */
      appBaseUrl?: string | null;
      /** Upphandlingar som valts ut av `selectProcurementForMail`. */
      procurementItems?: MorningSummaryProcurementItem[];
      /** Injicerbar för test, så att åldersmarkeringarna blir deterministiska. */
      now?: Date;
    },
  ): Promise<SendMorningSummaryResult> {
    const now = options?.now ?? new Date();
    const possibleItems = options?.possibleItems ?? [];
    const jobAds = options?.jobAds ?? [];
    const backgroundItems = options?.backgroundItems ?? [];
    const backgroundJobAds = options?.backgroundJobAds ?? [];
    const backgroundOverflow = options?.backgroundOverflow ?? 0;
    const possibleOverflow = options?.possibleOverflow ?? 0;
    const staleOverflow = options?.staleOverflow ?? 0;
    const unsubscribeUrl = options?.unsubscribeUrl ?? null;

    if (
      newsItems.length === 0 &&
      jobAds.length === 0 &&
      backgroundItems.length === 0 &&
      backgroundJobAds.length === 0 &&
      (options?.procurementItems ?? []).length === 0
    ) {
      throw new EmailServiceError(
        "sendMorningSummary requires at least one news item, job ad, procurement or background item",
      );
    }

    const recipient = options?.to ?? this.adminEmail;

    try {
      // Renderas här i stället för att skickas som React till Resend: SMTP
      // tar bara färdig HTML, och båda vägarna ska få exakt samma mejl.
      const { subject, html, text } = await renderMorningSummary(newsItems, {
        possibleItems,
        jobAds,
        backgroundItems,
        backgroundJobAds,
        backgroundOverflow,
        possibleOverflow,
        staleOverflow,
        unsubscribeUrl,
        appBaseUrl: options?.appBaseUrl ?? null,
        procurementItems: options?.procurementItems ?? [],
        now,
      });

      const sent = await sendEmail({
        from: this.fromEmail,
        to: recipient,
        subject,
        html,
        // Textalternativ, av samma skäl som för inloggningsmejlet: ett
        // HTML-bara mejl ser ut som massutskick för spamfiltren.
        text,
        headers: buildListUnsubscribeHeaders(unsubscribeUrl),
      });

      return { id: sent.id };
    } catch (error) {
      if (error instanceof EmailServiceError) {
        throw error;
      }

      const causeMessage = formatErrorCause(error) ?? formatErrorMessage(error);
      throw new EmailServiceError(
        `Failed to send morning summary email: ${causeMessage}`,
        { cause: error },
      );
    }
  }


  /**
   * Larm om att hela morgonkörningen föll — inte bara en källa.
   *
   * Återanvänder källvarningens mall med flit. Formen är densamma — en rad per
   * sak som gick fel — och en egen mall till hade varit en till som kan sluta
   * renderas utan att någon märker det.
   */
  async sendRunFailureAlert(details: {
    /** Kort beskrivning av vad som fallerade, t.ex. felmeddelandet. */
    message: string;
    /** Cron-uttrycket som utlöste körningen, när det finns. */
    schedule?: string | null;
    /** Underliggande orsak, om den skiljer sig från meddelandet. */
    cause?: string | null;
  }): Promise<SendMorningSummaryResult | null> {
    const opsEmail = process.env.OPS_ALERT_EMAIL;

    if (!opsEmail) {
      console.error(
        "DRIFTLARM (OPS_ALERT_EMAIL saknas, mejlas inte):",
        details.message,
        details.cause ?? "",
      );

      return null;
    }

    const rows: SourceAlertRow[] = [
      {
        source: "morgonkörningen",
        verdict: "kraschade",
        note: details.message,
      },
    ];

    if (details.cause && details.cause !== details.message) {
      rows.push({ source: "orsak", verdict: "detalj", note: details.cause });
    }

    if (details.schedule) {
      rows.push({
        source: "schema",
        verdict: "cron",
        note: `Utlöst av ${details.schedule} (UTC).`,
      });
    }

    try {
      const html = await render(SourceAlertEmail({ rows, ranAt: new Date() }));

      const sent = await sendEmail({
        from: this.fromEmail,
        to: opsEmail,
        subject: "Kundnytt: morgonkörningen gick inte igenom",
        html,
        text: [
          "Morgonkörningen avbröts med ett fel. Inga morgonmejl gick ut i den här körningen.",
          "",
          ...rows.map((row) => `${row.source} [${row.verdict}]: ${row.note}`),
        ].join("\n"),
      });

      return { id: sent.id };
    } catch (error) {
      if (error instanceof EmailServiceError) {
        throw error;
      }

      const causeMessage = formatErrorCause(error) ?? formatErrorMessage(error);
      throw new EmailServiceError(
        `Failed to send run failure alert email: ${causeMessage}`,
        { cause: error },
      );
    }
  }
}
