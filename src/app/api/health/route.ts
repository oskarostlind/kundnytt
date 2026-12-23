import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

/**
 * Publik hälsokontroll: har morgonkörningen levt nyligen?
 *
 * Endpointen är medvetet oautentiserad. Poängen är att en extern vakt — en
 * upptidstjänst utan tillgång till våra hemligheter — ska kunna fråga. En
 * vakt med nyckel vore en vakt som slutar vakta den dag nyckeln roteras.
 *
 * Därför är svaret också så här magert: bara EN tidsstämpel (den senaste
 * sökningen över alla bolag) och ett omdöme om den. Inga bolagsnamn, inga
 * räkningar, inga per-kund-uppgifter — bevakningslistor är affärskänsliga,
 * och allt som läggs till här läses av vem som helst på internet.
 *
 * Fel svarar med HTTP 200 och ok:false. Vakten ska läsa fältet, inte
 * statuskoden — en 500 från en trasig databas är omöjlig att skilja från en
 * 500 från en trasig deploy, medan { ok: false, error } säger vad som hänt.
 */

const TIMME_MS = 60 * 60 * 1000;

/**
 * Morgonkörningen är daglig; 24 timmar plus två timmars slack för att en
 * långsam eller något försenad körning inte ska larma i onödan.
 */
const MAX_ALDER_TIMMAR = 26;

export async function GET() {
  try {
    // MAX(lastCheckedAt) över alla bolag: en enda siffra som visar att
    // sökmaskineriet snurrat, utan att avslöja vad det snurrat över.
    const senaste = await prisma.company.aggregate({
      _max: { lastCheckedAt: true },
    });

    const lastSearchAt = senaste._max.lastCheckedAt;

    if (!lastSearchAt) {
      // Inga bolag har någonsin sökts — tekniskt inte ett fel, men vakten
      // ska larma: en tom databas i drift betyder att något är trasigt.
      return NextResponse.json({
        ok: false,
        lastSearchAt: null,
        ageHours: null,
      });
    }

    const ageHours = (Date.now() - lastSearchAt.getTime()) / TIMME_MS;

    return NextResponse.json({
      ok: ageHours < MAX_ALDER_TIMMAR,
      lastSearchAt: lastSearchAt.toISOString(),
      // En decimal räcker för att se trenden; fler siffror är bara brus.
      ageHours: Math.round(ageHours * 10) / 10,
    });
  } catch {
    // Ingen felstack ut på nätet — bara kategorin, så vakten kan skilja
    // "databasen svarar inte" från "körningen är gammal".
    return NextResponse.json({
      ok: false,
      lastSearchAt: null,
      ageHours: null,
      error: "databas",
    });
  }
}
