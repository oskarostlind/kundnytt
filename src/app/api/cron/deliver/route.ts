import { NextResponse } from "next/server";
import { resolveAppBaseUrl } from "@/lib/appUrl";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { beslutaMorgonfonster } from "@/lib/cron/morningWindow";
import { runMorningDelivery } from "@/lib/deliver/runMorningDelivery";
import { EmailService } from "@/lib/email/EmailService";
import {
  formatErrorCause,
  formatErrorMessage,
} from "@/lib/utils/formatError";

/**
 * Morgonleveransen — deliver-jobbet i kö-arkitekturen.
 *
 * Mejlar det nattens ingest-vågor samlat in, ur databasen, och rör aldrig
 * källorna. Därför kan den köras om, köras sent och inte svälta av att en
 * källa hänger — och därför finns här inget källhälsolarm: den som inte
 * frågar källorna kan inte bedöma dem. Det larmet bor i ingest.
 */

export const maxDuration = 60;

/**
 * Anropas bara för cron-invokationer — samma mönster som cron/search: en
 * manuell felsökning som fallerar ska inte skicka larm. Larmet ska betyda
 * att en morgon uteblev, annars slutar det snabbt att läsas.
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
  let reserve = false;

  if (cronSchedule && params.get("force") !== "1") {
    const fonster = beslutaMorgonfonster(new Date());

    reserve = fonster.reserve;

    if (!fonster.run && !fonster.reserve) {
      // Schemat står på 05, 06 och 07 UTC för att träffa 07 svensk tid året
      // om och ha ett reservförsök efter; se morningWindow.ts. Den här
      // invokationen är ingen av dem och returnerar innan något arbete börjat.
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
    // för varför den vägen är pålitligare än AUTH_URL just i det här
    // projektet. Behövs till avregistreringslänken i varje mejl.
    const appBaseUrl = resolveAppBaseUrl(request);

    const result = await runMorningDelivery({
      appBaseUrl,
      // `?force=1` kör även på helgen — för manuell felsökning. Cron-
      // invokationer bär aldrig parametern, så helgregeln gäller dem alltid.
      force: params.get("force") === "1",
      reserve,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Morning delivery failed:", error);

    // Före returen, inte efter — ett larm som skickas i en gren men inte i en
    // annan är värre än inget larm.
    await notifyRunFailure(error, cronSchedule);

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
