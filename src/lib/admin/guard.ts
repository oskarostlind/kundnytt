import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { isAdminEmailIn, parseAdminEmails } from "@/lib/admin/adminEmails";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Grinden till adminpanelen. **Varje** sida, serveråtgärd och API-rutt under
 * `/admin` går genom en av funktionerna här, på servern, vid varje anrop.
 *
 * **Varför ingen middleware.** En `middleware.ts` som skyddar `/admin/*` ser
 * ut som rätt svar och är fel svar: den skyddar sökvägar, inte funktioner. En
 * serveråtgärd anropas som en POST till den sida som råkar rendera formuläret,
 * och en åtgärd som exporteras från en modul kan importeras av vilken sida som
 * helst — också en utanför `/admin`. Skyddet måste därför sitta i funktionen
 * som gör något, inte i en väg som råkar leda dit. Middleware hade dessutom
 * gett en falsk trygghet av det farligaste slaget: den syns i koden, så nästa
 * läsare antar att den räcker.
 *
 * **Sessionen, inte klienten, avgör.** Ingenting här läser något klienten
 * skickat om vem den är. `auth()` slår upp sessionskakan i `Session`-tabellen
 * och plockar användaren därifrån; adressen jämförs sedan med allowlistan i
 * `adminEmails.ts`. En förfalskad cookie duger inte — den måste motsvara en rad
 * som appen själv skrivit vid en lyckad lösenordsinloggning.
 *
 * **Adressen läses om ur databasen.** Sessionen bär redan en `email`, men den
 * skrevs när sessionen skapades. Ett adressbyte (`/byt-mejl`) ändrar kolumnen
 * utan att röra sessionen, så en session som en gång tillhörde admin-adressen
 * hade fortsatt se ut som admin efter att adressen flyttats till ett annat
 * konto. En extra indexerad uppslagning per adminsidvisning är ett billigt pris
 * för att grinden ska fråga databasen och inte ett minne.
 */

export interface AdminActor {
  userId: string;
  email: string;
}

/**
 * Den gemensamma kärnan: vem är inloggad, och är den admin? `null` betyder
 * nej — och skiljer aldrig på "inte inloggad" och "inte admin", eftersom
 * anroparen ska svara likadant på båda.
 */
async function resolveAdminActor(): Promise<AdminActor | null> {
  const session = await auth();

  if (!session?.user?.id) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true },
  });

  if (!user || !isAdminEmailIn(parseAdminEmails(), user.email)) {
    return null;
  }

  return { userId: user.id, email: user.email };
}

/**
 * För sidor under `/admin`. Returnerar admin, eller avbryter renderingen.
 *
 * Utloggad → `/login`. Inloggad men inte admin → 404, samma svar som
 * `/dashboard/rapporter` redan ger. 404 och inte 403 är ett val: ett 403 säger
 * "den här sidan finns, men inte för dig", och det är en upplysning en
 * nyfiken kund inte behöver. Skyddet är detsamma — ingendera returnerar data.
 */
export async function requireAdminPage(): Promise<AdminActor> {
  const session = await auth();

  if (!session?.user?.id) {
    // `next` är i dag bara en not till mig själv i adressfältet —
    // inloggningssidan läser den inte och skickar alltid vidare till
    // /dashboard. Den ligger kvar som en markering av vart man var på väg,
    // inte som en funktion: att faktiskt följa en sökväg ur frågesträngen
    // efter inloggning är en öppen omdirigering om den inte valideras, och
    // det är inte något som ska smygas in i en behörighetskontroll.
    redirect("/login?next=/admin");
  }

  const actor = await resolveAdminActor();

  if (!actor) {
    notFound();
  }

  return actor;
}

/**
 * För serveråtgärder. Kastar i stället för att redirecta, så att anroparen
 * kan välja mellan att svälja felet (formulär som inte ska avslöja att de
 * finns) och att låta det bubbla.
 *
 * Åtgärderna i `userAdminActions.ts` sväljer: en icke-admin som postar till
 * en åtgärd ska mötas av att ingenting hände, inte av ett stackspår som
 * bekräftar att den träffat rätt.
 */
export class NotAdminError extends Error {
  constructor() {
    super("Åtgärden kräver admin.");
    this.name = "NotAdminError";
  }
}

export async function requireAdminAction(): Promise<AdminActor> {
  const actor = await resolveAdminActor();

  if (!actor) {
    throw new NotAdminError();
  }

  return actor;
}

/**
 * För API-rutter. Returnerar `NextResponse` med **403** när anroparen inte är
 * admin, och `AdminActor` när den är det — samma form som `verifyCronSecret`,
 * så att en rutt kan börja med samma tre rader som cron-rutterna redan gör.
 *
 * En rutt får aldrig läsa data innan den här returnerat en aktör. Formen är
 * vald för att det ska synas i diffen om någon gör det ändå: kroppen börjar
 * med kontrollen eller så gör den det inte.
 */
export async function requireAdminApi(): Promise<AdminActor | NextResponse> {
  const actor = await resolveAdminActor();

  if (!actor) {
    return NextResponse.json(
      { error: "Forbidden" },
      {
        status: 403,
        // Ingen cache, någonstans, någonsin. Ett 403 som hamnar i en delad
        // cache är ofarligt; ett 200-svar med kunddata som gör det är inte
        // det, och rutten ska ha samma regel oavsett utfall.
        headers: { "cache-control": "no-store" },
      },
    );
  }

  return actor;
}

/** Typvakt, så att anroparen slipper `instanceof NextResponse`-dansen. */
export function isAdminDenied(
  result: AdminActor | NextResponse,
): result is NextResponse {
  return result instanceof NextResponse;
}
