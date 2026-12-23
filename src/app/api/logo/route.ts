import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

/**
 * Logotypproxy: /api/logo?d=carstedts.se → bolagets favicon, via vår domän.
 *
 * Finns för CSP:ns skull. Sajten kör `img-src 'self' data: blob:` — en
 * medveten spärr som inte ska luckras upp för en ikons skull. I stället för
 * att lägga till Googles domän i policyn (och därmed släppa igenom *alla*
 * bilder därifrån, i varje vy, för alltid) hämtar servern ikonen och serverar
 * den från 'self'. Det ger också cachning på vår kant och en enda plats att
 * byta ikonkälla på.
 *
 * Inloggning krävs — inte för att ikonerna är hemliga, utan för att en öppen
 * slutpunkt som hämtar godtyckliga domäners innehåll är en gratis proxy för
 * vem som helst. Domänen valideras hårt av samma skäl: värdnamn, inte URL.
 */

const REQUEST_TIMEOUT_MS = 6_000;

/** Värdnamn: punkter, bindestreck, alfanumeriskt. Inga snedstreck, portar
    eller procenttecken — allt sådant är ett försök att styra frågan. */
const DOMAIN_PATTERN = /^[a-z0-9][a-z0-9.-]{1,250}\.[a-z]{2,24}$/;

export async function GET(request: Request): Promise<Response> {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const domain = new URL(request.url).searchParams
    .get("d")
    ?.trim()
    .toLowerCase();

  if (!domain || !DOMAIN_PATTERN.test(domain)) {
    return NextResponse.json({ error: "Ogiltig domän" }, { status: 400 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const upstream = await fetch(
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
      { signal: controller.signal },
    );

    const contentType = upstream.headers.get("content-type") ?? "";

    if (!upstream.ok || !contentType.startsWith("image/")) {
      // 404 och inte en platshållarbild: profilsidan har redan en bättre
      // reserv (bolagets initial), och den ska trigga på riktiga fel.
      return NextResponse.json({ error: "Ingen ikon" }, { status: 404 });
    }

    return new Response(await upstream.arrayBuffer(), {
      headers: {
        "content-type": contentType,
        // Ett dygn färskt, en vecka som reserv — en favicon byts sällan och
        // fel ikon i en dag är billigare än ett upphämtningsanrop per vy.
        "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return NextResponse.json({ error: "Ingen ikon" }, { status: 404 });
  } finally {
    clearTimeout(timeout);
  }
}
