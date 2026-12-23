import { NextResponse } from "next/server";
import { buildSearchErrorResponse } from "@/lib/api/searchErrorResponse";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { beslutaMorgonfonster } from "@/lib/cron/morningWindow";
import { EmailService, EmailServiceError } from "@/lib/email/EmailService";
import { buildUnsubscribeUrl } from "@/lib/email/unsubscribeToken";
import { resolveAppBaseUrl } from "@/lib/appUrl";
import { executeDiscoveryJob } from "@/lib/search/executeDiscoveryJob";
import { SearchServiceError } from "@/lib/search/SearchService";
import type { SourceHealthReport } from "@/lib/search/sourceHealth";
import {
  formatErrorCause,
  formatErrorMessage,
} from "@/lib/utils/formatError";

export const maxDuration = 300;

/**
 * Räkningarna ur en körning, utan artiklarna själva.
 *
 * Håller medvetet kvar `sourceHealth` i sin helhet: den är redan kort, och den
 * är det första man vill se när en körning ser tunn ut.
 */
function buildRunSummary(result: Awaited<ReturnType<typeof executeDiscoveryJob>>) {
  const {
    perUser: _perUser,
    results,
    createdNewsItems,
    ...counters
  } = result;

  return {
    ...counters,
    createdNewsItemCount: createdNewsItems.length,
    perCompany: results.map((company) => ({
      companyName: company.companyName,
      firstRun: company.firstRun,
      found: company.found,
      relevant: company.relevant,
      created: company.created,
      skipped: company.skipped,
      archived: company.archived,
      background:
        company.backgroundItems.length + company.backgroundJobAds.length,
      jobsCreated: company.jobs.created,
      jobsSkipped: company.jobs.skipped,
    })),
  };
}

interface EmailDeliveryReport {
  userId: string;
  email: string;
  articleCount: number;
  possibleCount: number;
  jobAdCount: number;
  backgroundCount: number;
  sent: boolean;
  emailId: string | null;
  error: string | null;
  skippedReason: string | null;
}

/**
 * En tyst källa är allvarligare än en trasig. En trasig kastar fel och syns;
 * en tyst svarar HTTP 200 med noll poster och ser ut som "inga nyheter".
 * Därför `console.error` och inte `console.log` — den ska sticka ut i Vercels
 * loggöversikt utan att någon letar efter den.
 */
function logSourceHealth(health: SourceHealthReport): void {
  for (const source of health.sources) {
    if (source.verdict === "silent" || source.verdict === "failing") {
      console.error(`KÄLLA ${source.source} [${source.verdict}]: ${source.note}`);
    } else if (source.verdict === "throttled") {
      console.warn(`KÄLLA ${source.source} [strypt]: ${source.note}`);
    }
  }

  if (health.healthy) {
    console.log(
      `Källor ok: ${health.sources
        .map((source) => `${source.source}=${source.totalHits}`)
        .join(" ")}`,
    );
  }
}

/**
 * `?shards=N` går förbi `DISCOVERY_SHARDS` för den här körningen.
 *
 * Finns för att fan-out ska gå att mäta skarpt innan miljövariabeln sätts. En
 * arkitekturändring i morgonjobbet som aldrig körts i produktion är inte
 * byggd, bara skriven — och att slå på den för alla morgnar som ett *sätt* att
 * prova den vore att prova den kl 07 när ingen tittar.
 *
 * Rutten kräver redan `CRON_SECRET`, så parametern öppnar inget nytt.
 */
/**
 * Anropas bara för cron-invokationer. En manuell felsökning som ger 404 ska
 * inte skicka larm — larmet ska betyda att en morgon uteblev, annars slutar
 * det snabbt att läsas.
 */
async function notifyRunFailure(
  error: unknown,
  schedule: string | null,
): Promise<void> {
  if (!schedule) {
    return;
  }

  try {
    await EmailService.fromEnv().sendRunFailureAlert({
      message: formatErrorMessage(error),
      cause: formatErrorCause(error),
      schedule,
    });
  } catch (alertError) {
    // Sista utvägen är loggen. Att kasta här hade bytt ut ett fel mot ett
    // annat och dolt det ursprungliga.
    console.error("Failed to send run failure alert:", alertError);
  }
}

function parseShardOverride(request: Request): number | undefined {
  const raw = new URL(request.url).searchParams.get("shards");

  if (!raw) {
    return undefined;
  }

  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
}

export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);
  if (unauthorized) {
    return unauthorized;
  }

  // Headern sätts av Vercel på varje cron-invokation och bara där, så den
  // skiljer den schemalagda körningen från en manuell. Manuella anrop — mina
  // felsökningar, admin-verktygen — ska köra när de anropas, inte när klockan
  // råkar vara rätt.
  const cronSchedule = request.headers.get("x-vercel-cron-schedule");
  const params = new URL(request.url).searchParams;

  if (cronSchedule && params.get("force") !== "1") {
    const fonster = beslutaMorgonfonster(new Date());

    if (!fonster.run) {
      // Schemat står på både 05 och 06 UTC för att träffa 07 svensk tid året
      // om; se morningWindow.ts. Den här invokationen är dagens fel timme och
      // returnerar innan något arbete börjat.
      return NextResponse.json({
        skipped: true,
        reason: "utanför morgonfönstret",
        stockholmHour: fonster.stockholmHour,
        schedule: cronSchedule,
      });
    }
  }

  try {
    // Härleds en gång per körning, inte per användare. Requesten är cron-
    // anropet från Vercel och bär därför produktionsvärden — se `appUrl.ts`
    // för varför den vägen är pålitligare än AUTH_URL just i det här projektet.
    //
    // Behövs numera före körningen och inte bara till mejllänkarna: delas
    // körningen är det den här adressen tjänsten anropar sig själv på.
    const appBaseUrl = resolveAppBaseUrl(request);

    const result = await executeDiscoveryJob({
      baseUrl: appBaseUrl,
      shards: parseShardOverride(request),
    });
    const deliveries: EmailDeliveryReport[] = [];

    // Instansieras en gång — men bara om det finns något att mejla, så att en
    // saknad RESEND_API_KEY inte sänker en körning utan nya artiklar.
    let emailService: EmailService | null = null;

    for (const user of result.perUser) {
      const base = {
        userId: user.userId,
        email: user.email,
        articleCount: user.createdNewsItems.length,
        possibleCount: user.possibleNewsItems.length,
        jobAdCount: user.createdJobAds.length,
        backgroundCount:
          user.backgroundNewsItems.length + user.backgroundJobAds.length,
      };

      // Jobbannonser räknas som skäl att mejla. En morgon där bolaget lagt ut
      // tre nya tjänster är en signal även om pressen är tyst. Detsamma gäller
      // bakgrund: morgonen efter en import är hela innehållet bakgrund, och
      // utan den raden här hade det mejlet aldrig skickats.
      if (
        user.createdNewsItems.length === 0 &&
        user.createdJobAds.length === 0 &&
        base.backgroundCount === 0
      ) {
        deliveries.push({
          ...base,
          sent: false,
          emailId: null,
          error: null,
          skippedReason: "no-new-items",
        });
        continue;
      }

      if (!user.emailDeliverable) {
        deliveries.push({
          ...base,
          sent: false,
          emailId: null,
          error: null,
          skippedReason: "undeliverable-address",
        });
        continue;
      }

      if (user.morningEmailOptedOut) {
        deliveries.push({
          ...base,
          sent: false,
          emailId: null,
          error: null,
          skippedReason: "unsubscribed",
        });
        continue;
      }

      try {
        emailService ??= EmailService.fromEnv();

        const sendResult = await emailService.sendMorningSummary(
          user.createdNewsItems,
          {
            to: user.email,
            possibleItems: user.possibleNewsItems,
            jobAds: user.createdJobAds,
            backgroundItems: user.backgroundNewsItems,
            backgroundJobAds: user.backgroundJobAds,
            backgroundOverflow: user.backgroundOverflow,
            unsubscribeUrl: buildUnsubscribeUrl(user.userId, appBaseUrl),
          },
        );

        console.log(
          `Morning summary sent to ${user.email} (${sendResult.id}) with ${user.createdNewsItems.length} articles, ${user.createdJobAds.length} job ads and ${base.backgroundCount} background items.`,
        );

        deliveries.push({
          ...base,
          sent: true,
          emailId: sendResult.id,
          error: null,
          skippedReason: null,
        });
      } catch (error) {
        const message =
          error instanceof EmailServiceError
            ? error.message
            : formatErrorMessage(error);
        const causeMessage = formatErrorCause(error);

        console.error(`Failed to send morning summary to ${user.email}:`, error);
        if (causeMessage) {
          console.error("Cause:", causeMessage);
        }

        deliveries.push({
          ...base,
          sent: false,
          emailId: null,
          error: message,
          skippedReason: null,
        });
      }
    }

    // Loggas före mejlrapporten, eftersom en tyst källa förklarar varför
    // mejlet blev tunt — och en tunn morgon utan förklaring är precis vad som
    // gör att ett larm behövs.
    logSourceHealth(result.sourceHealth);

    if (result.companiesSkippedForTime > 0) {
      // Loggas som fel och inte som info: det betyder att bevakningar tyst
      // hoppades över, vilket är precis den sortens sak som annars upptäcks
      // först när någon undrar var deras nyheter tog vägen.
      console.error(
        `Tidsbudgeten räckte inte till ${result.companiesSkippedForTime} bolag. ` +
          `Höj DISCOVERY_CONCURRENCY eller dela körningen.`,
      );
    }

    const emailsSent = deliveries.filter((delivery) => delivery.sent).length;

    // `?summary=1` utelämnar varje artikel och annons ur svaret.
    //
    // Rutinen efter varje ändring av en källa är att köra det här jobbet två
    // gånger i rad och jämföra `created` mot `skipped`. Med tolv bolag blev det
    // fulla svaret 40 000 tecken, vilket gjorde själva kontrollen dyr nog att
    // vilja hoppa över — och den kontrollen är den som avslöjade att Bings
    // `tid`-länkar satte dedupliceringen ur spel.
    if (new URL(request.url).searchParams.get("summary") === "1") {
      return NextResponse.json({
        ...buildRunSummary(result),
        emailsSent,
        deliveries: deliveries.map(({ userId, email, sent, error }) => ({
          userId,
          email,
          sent,
          error,
        })),
      });
    }

    return NextResponse.json({
      ...result,
      emailsSent,
      deliveries,
    });
  } catch (error) {
    console.error("Cron discovery job failed:", error);

    // Före returen, inte efter: varje gren nedan avslutar requesten, och ett
    // larm som skickas i en gren men inte i en annan är värre än inget larm
    // — då lär man sig att tystnad betyder att allt är bra.
    await notifyRunFailure(error, cronSchedule);

    if (error instanceof Error && error.message === "COMPANY_NOT_FOUND") {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    if (error instanceof Error && error.message === "NO_COMPANIES") {
      return NextResponse.json(
        { error: "No companies in database. Run prisma db seed first." },
        { status: 404 },
      );
    }

    if (error instanceof SearchServiceError) {
      return NextResponse.json(buildSearchErrorResponse(error), {
        status: 502,
      });
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
