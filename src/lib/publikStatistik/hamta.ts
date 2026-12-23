import { unstable_cache } from "next/cache";
import {
  bolagFraga,
  dagarFore,
  lanFraga,
  nyhetsKallorFraga,
  toppKallorFraga,
  upphandlingTotalFraga,
  upphandlingUtfallFraga,
  type BolagRad,
  type GruppSqlRad,
  type NyhetsKallorRad,
  type ToppKallaRad,
  type UpphandlingTotalRad,
} from "@/lib/publikStatistik/fragor";
import type { Grupprad } from "@/lib/publikStatistik/klassning";

/**
 * Läsvägen för /statistik.
 *
 * **Cachning — varför `unstable_cache` och inte ISR.** Appen kör utan
 * `cacheComponents`, så `use cache` är inte påslaget; den gamla modellen
 * gäller (node_modules/next/dist/docs/01-app/02-guides/
 * caching-without-cache-components.md). Två alternativ prövades mot kravet
 * "högst ett dygn gammal, och ett databasfel får inte cachas ett dygn":
 *
 *  - `export const revalidate = 86400` på sidan (ISR) renderar sidan i
 *    bygget. I en miljö utan databas — sandlådan, eller ett Neon-avbrott
 *    under deploy — blir tomtillståndet då den statiska sidan i ett dygn.
 *    Att i stället kasta felet fäller bygget.
 *  - `unstable_cache` på datan, med sidan `force-dynamic`: bygget rör aldrig
 *    databasen, resultatet ligger i Nexts datacache (på Vercel delad mellan
 *    instanser och deployer) i ett dygn, och **ett kastat fel cachas inte**
 *    — nästa besök försöker igen. Samma mönster som `lib/cms/content.ts`.
 *
 * Det andra valdes. `force-dynamic` stänger inte av `unstable_cache` (den
 * förbigås bara vid `fetchCache = 'force-no-store'`, utkast-läge och
 * on-demand-revalidering). När posten blivit inaktuell serveras den gamla
 * datan medan en ny beräknas i bakgrunden; misslyckas den beräkningen
 * ligger den gamla kvar.
 */

export const PUBLIK_STATISTIK_TAGG = "publik-statistik";
const MAX_ALDER_S = 86400;

/**
 * Så länge en sidvisning väntar på databasen innan den visar tomtillståndet.
 * Kortare än anslutningens egen gräns på tio sekunder i `lib/prisma.ts` —
 * en besökare ska inte stirra på en vit sida för att Neon sover.
 */
const VANTA_MS = 8000;

/** Fönstren. Samma värden står i klartext under "Så har vi räknat". */
export const NYHETER_DAGAR = 90;
export const TOPPLISTA_DAGAR = 365;
export const JOBB_DAGAR = 90;
export const UPPHANDLING_DAGAR = 365;

export interface PublikStatistik {
  /** När talen räknades fram (ISO). Visas som "Uppdaterad". */
  beraknadAt: string;
  perioder: {
    nyheterFran: string;
    topplistaFran: string;
    jobbFran: string;
    upphandlingFran: string;
    till: string;
  };
  bevakadeBolag: number;
  bolagMedTraff30: number;
  bolagMedTraff90: number;
  nyheter: {
    traffar: number;
    okandKalla: number;
    riks: number;
    ovriga: number;
    kallor: number;
    bolagMedKandKalla: number;
    bolagMedRiks: number;
  };
  topplista: (Grupprad & { nyckel: string | null; visning: string | null })[];
  jobb: {
    bolagMedAktivAnnons: number;
    aktivaAnnonser: number;
    lan: Grupprad[];
  };
  upphandling: {
    notiser: number;
    rader: number;
    bolag: number;
    utfall: Grupprad[];
  };
}

/**
 * Räknar fram allt. Kastar vid fel — det är just det som gör att
 * `unstable_cache` låter bli att spara resultatet.
 *
 * Prisma importeras dynamiskt: `lib/prisma.ts` kastar redan vid import när
 * `DATABASE_URL` saknas, och då ska det bli ett fångat fel här, inte en
 * sida som inte går att ladda.
 */
async function beraknaPublikStatistik(): Promise<PublikStatistik> {
  const { prisma } = await import("@/lib/prisma");
  const nu = new Date();

  const nyheterFran = dagarFore(nu, NYHETER_DAGAR);
  const topplistaFran = dagarFore(nu, TOPPLISTA_DAGAR);
  const jobbFran = dagarFore(nu, JOBB_DAGAR);
  const upphandlingFran = dagarFore(nu, UPPHANDLING_DAGAR);

  const [kallor, topp, bolag, lan, utfall, upphandlingTotal] = await Promise.all([
    prisma.$queryRaw<NyhetsKallorRad[]>(nyhetsKallorFraga(nyheterFran, nu)),
    prisma.$queryRaw<ToppKallaRad[]>(toppKallorFraga(topplistaFran, nu)),
    prisma.$queryRaw<BolagRad[]>(bolagFraga(nu)),
    prisma.$queryRaw<GruppSqlRad[]>(lanFraga(jobbFran, nu)),
    prisma.$queryRaw<GruppSqlRad[]>(upphandlingUtfallFraga(upphandlingFran, nu)),
    prisma.$queryRaw<UpphandlingTotalRad[]>(upphandlingTotalFraga(upphandlingFran, nu)),
  ]);

  const k = kallor[0];
  const b = bolag[0];
  const u = upphandlingTotal[0];
  if (!k || !b || !u) {
    throw new Error("Statistikfrågorna gav inga rader");
  }

  const n = (v: unknown) => Number(v ?? 0);
  const grupp = (r: GruppSqlRad): Grupprad => ({
    grupp: r.grupp,
    handelser: n(r.handelser),
    bolag: n(r.bolag),
  });

  return {
    beraknadAt: nu.toISOString(),
    perioder: {
      nyheterFran: nyheterFran.toISOString(),
      topplistaFran: topplistaFran.toISOString(),
      jobbFran: jobbFran.toISOString(),
      upphandlingFran: upphandlingFran.toISOString(),
      till: nu.toISOString(),
    },
    bevakadeBolag: n(b.bevakade),
    bolagMedTraff30: n(b.med_traff_30),
    bolagMedTraff90: n(b.med_traff_90),
    nyheter: {
      traffar: n(k.traffar),
      okandKalla: n(k.okand),
      riks: n(k.riks),
      ovriga: n(k.ovriga),
      kallor: n(k.kallor),
      bolagMedKandKalla: n(k.bolag_med_kand_kalla),
      bolagMedRiks: n(k.bolag_med_riks),
    },
    topplista: topp.map((r) => ({
      nyckel: r.nyckel,
      visning: r.visning,
      grupp: r.nyckel,
      handelser: n(r.handelser),
      bolag: n(r.bolag),
    })),
    jobb: {
      bolagMedAktivAnnons: n(b.med_aktiv_annons),
      aktivaAnnonser: n(b.aktiva_annonser),
      lan: lan.map(grupp),
    },
    upphandling: {
      notiser: n(u.notiser),
      rader: n(u.rader),
      bolag: n(u.bolag),
      utfall: utfall.map(grupp),
    },
  };
}

const beraknaCachad = unstable_cache(beraknaPublikStatistik, ["publik-statistik", "v1"], {
  tags: [PUBLIK_STATISTIK_TAGG],
  revalidate: MAX_ALDER_S,
});

/**
 * Statistiken, eller null när den inte går att få fram just nu. Kastar
 * aldrig: sidan visar då ett lugnt tomtillstånd, och eftersom felet inte
 * cachas försöker nästa besök igen.
 */
export async function lasPublikStatistik(): Promise<PublikStatistik | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      beraknaCachad(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`inget svar inom ${VANTA_MS} ms`)), VANTA_MS);
      }),
    ]);
  } catch (fel) {
    console.error("[publikStatistik] kunde inte hämta statistiken, visar tomtillstånd:", fel);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
