import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import {
  isScbConfigured,
  probeScbHelp,
  probeScbPath,
  SCB_FIELDS,
  SCB_NAME_SEARCH_SUPPORTED,
} from "@/lib/enrichment/scb";
import { formatErrorMessage } from "@/lib/utils/formatError";

/**
 * Läser SCB:s egen API-dokumentation, med vårt certifikat.
 *
 * **Finns för att avsluta gissandet.** Fältnamnen och sökvägarna i
 * `lib/enrichment/scb.ts` är markerade `verified: false` därför att SCB:s
 * beskrivningar ligger i PDF:er med teckensnittskodad text och i `/help`,
 * som kräver klientcertifikatet. Ingen av dem gick att läsa när klienten
 * skrevs.
 *
 * När certifikatet väl står i Vercel svarar den här rutten med tjänstens egen
 * operationslista, och då fylls `SCB_FIELDS` i på ett ställe — i stället för
 * att någon gissar ett fältnamn i taget och upptäcker felen som tomma rutor.
 *
 * Skyddad av `CRON_SECRET`, samma som `/api/admin/*`: den skickar inget och
 * ändrar ingenting, men den bevisar att certifikatet fungerar och ska inte
 * ligga öppen.
 *
 *   GET /api/debug/scb-probe?secret=…
 *
 * **Certifikatet och lösenordet returneras aldrig.** Svaret bär bara
 * dokumentationstexten och en statuskod.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  if (!isScbConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        saknas: [
          process.env.SCB_CERT_PFX_BASE64 ? null : "SCB_CERT_PFX_BASE64",
          process.env.SCB_CERT_PASSWORD ? null : "SCB_CERT_PASSWORD",
        ].filter(Boolean),
        namnsokningStods: SCB_NAME_SEARCH_SUPPORTED,
      },
      { status: 200 },
    );
  }

  try {
    // `?path=` läser en annan sökväg under SCB:s bas — `api/Je/Variabler`
    // och `api/Je/KoptaVariabler` bär de verkliga fältnamnen, och
    // `?body=` gör ett riktigt POST-anrop så att kartan kan provas mot ett
    // känt organisationsnummer innan den flaggas som verifierad.
    const params = new URL(request.url).searchParams;
    const path = params.get("path");

    if (path) {
      const rawBody = params.get("body");
      const probe = await probeScbPath(
        path,
        rawBody ? (JSON.parse(rawBody) as unknown) : null,
      );

      return NextResponse.json(probe);
    }

    const probe = await probeScbHelp();

    return NextResponse.json({
      ...probe,
      // Kartan som ska fyllas i utifrån svaret ovan.
      faltkarta: SCB_FIELDS,
      namnsokningStods: SCB_NAME_SEARCH_SUPPORTED,
    });
  } catch (error) {
    // Ett certifikatfel ska synas som ett certifikatfel, inte som tystnad.
    console.error("scb-probe misslyckades:", error);

    return NextResponse.json(
      { configured: true, error: formatErrorMessage(error) },
      { status: 502 },
    );
  }
}
