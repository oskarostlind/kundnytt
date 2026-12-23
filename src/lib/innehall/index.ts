/**
 * Registret över de publika innehållssidorna (SEO/GEO).
 *
 * Statiska importer, en per post i `SIDPLAN`. Ingen katalogläsning vid
 * körning: då kan sidorna förrenderas, och en fil som saknas blir ett
 * byggfel i stället för en tyst 404 i produktion.
 *
 * Importerna anger filändelsen (`.ts`) för att Nodes testkörare ska kunna
 * köra kontraktstestet direkt — samma skäl som i `lib/cms/text.ts`.
 *
 * Allt annat — rutter, sitemap, llms.txt, sidfoten — läser härifrån. Ordningen
 * är alltid `SIDPLAN`s.
 */

import {
  SEKTIONER,
  SIDPLAN,
  type Innehallssida,
  type Sektion,
} from "./typer.ts";

import { sida as anvandningInforKallsamtal } from "./sidor/anvandning/infor-kallsamtal.ts";
import { sida as anvandningInforKundmote } from "./sidor/anvandning/infor-kundmote.ts";
import { sida as anvandningSaljteam } from "./sidor/anvandning/saljteam.ts";
import { sida as forBemanning } from "./sidor/for/bemanning-och-rekrytering.ts";
import { sida as forBankOchRevision } from "./sidor/for/bank-och-revision.ts";
import { sida as forIndustrileverantorer } from "./sidor/for/industrileverantorer.ts";
import { sida as forForsakringsmaklare } from "./sidor/for/forsakringsmaklare.ts";
import { sida as signalerKonkurs } from "./sidor/signaler/konkurs.ts";
import { sida as signalerUpphandling } from "./sidor/signaler/upphandling.ts";
import { sida as signalerRekrytering } from "./sidor/signaler/rekrytering.ts";
import { sida as signalerForvarv } from "./sidor/signaler/forvarv.ts";
import { sida as jamforGoogleAlerts } from "./sidor/jamfor/google-alerts.ts";
import { sida as jamforVainu } from "./sidor/jamfor/vainu.ts";
import { sida as jamforUpsales } from "./sidor/jamfor/upsales.ts";
import { sida as jamforMediebevakning } from "./sidor/jamfor/mediebevakning.ts";
import { sida as guideSaljsignaler } from "./sidor/guide/saljsignaler.ts";
import { sida as guideTriggerhandelser } from "./sidor/guide/triggerhandelser.ts";
import { sida as guideBevakaKunder } from "./sidor/guide/bevaka-kunder-i-nyheterna.ts";

export { SEKTIONER, SIDPLAN };
export type { Innehallssida, Sektion };

/**
 * Sidorna efter *filens* plats (`<sektion>/<slug>`), inte efter vad objektet
 * säger om sig självt. Kontraktstestet jämför de två — en fil som kopierats
 * och fått fel slug ska fångas där, inte bli en sida på fel adress.
 */
export const SIDOR_PER_FIL: Readonly<Record<string, Innehallssida>> = {
  "anvandning/infor-kallsamtal": anvandningInforKallsamtal,
  "anvandning/infor-kundmote": anvandningInforKundmote,
  "anvandning/saljteam": anvandningSaljteam,
  "for/bemanning-och-rekrytering": forBemanning,
  "for/bank-och-revision": forBankOchRevision,
  "for/industrileverantorer": forIndustrileverantorer,
  "for/forsakringsmaklare": forForsakringsmaklare,
  "signaler/konkurs": signalerKonkurs,
  "signaler/upphandling": signalerUpphandling,
  "signaler/rekrytering": signalerRekrytering,
  "signaler/forvarv": signalerForvarv,
  "jamfor/google-alerts": jamforGoogleAlerts,
  "jamfor/vainu": jamforVainu,
  "jamfor/upsales": jamforUpsales,
  "jamfor/mediebevakning": jamforMediebevakning,
  "guide/saljsignaler": guideSaljsignaler,
  "guide/triggerhandelser": guideTriggerhandelser,
  "guide/bevaka-kunder-i-nyheterna": guideBevakaKunder,
};

/** Sektionerna i den ordning de står i menyer, sidfot och llms.txt. */
export const SEKTIONSORDNING = Object.keys(SIDPLAN) as Sektion[];

export function arSektion(x: unknown): x is Sektion {
  return typeof x === "string" && Object.hasOwn(SIDPLAN, x);
}

/** Sidorna i en sektion, i `SIDPLAN`-ordning. */
export function sidorI(sektion: Sektion): Innehallssida[] {
  return SIDPLAN[sektion].flatMap((slug) => {
    const sida = SIDOR_PER_FIL[`${sektion}/${slug}`];
    return sida ? [sida] : [];
  });
}

/** Alla sidor, sektion för sektion, i `SIDPLAN`-ordning. */
export function allaSidor(): Innehallssida[] {
  return SEKTIONSORDNING.flatMap(sidorI);
}

/** Sidan på `/<sektion>/<slug>`, eller null om den inte finns i planen. */
export function hamtaSida(sektion: string, slug: string): Innehallssida | null {
  if (!arSektion(sektion) || !SIDPLAN[sektion].includes(slug)) return null;
  return SIDOR_PER_FIL[`${sektion}/${slug}`] ?? null;
}

/** Sidans adress, relativ: `/<sektion>/<slug>`. */
export function sokvag(sida: Pick<Innehallssida, "sektion" | "slug">): string {
  return `/${sida.sektion}/${sida.slug}`;
}

/** Hubbens adress: `/<sektion>`. */
export function hubbSokvag(sektion: Sektion): string {
  return `/${sektion}`;
}

/** Publika rutter utanför registret som innehållet får länka till. */
const OVRIGA_RUTTER: Record<string, string> = {
  "/": "Kundnytt",
  "/priser": "Priser",
  "/registrera": "Skapa konto",
  "/om": "Om Kundnytt",
  "/statistik": "Statistik över företagsnyheter",
};

/**
 * Alla interna adresser en innehållstext får länka till. Det
 * kontraktstestet håller texterna mot — en länk utanför listan är antingen
 * en felstavning eller en sida som inte finns än.
 */
export function kandaRutter(): Set<string> {
  return new Set([
    ...Object.keys(OVRIGA_RUTTER),
    ...SEKTIONSORDNING.map(hubbSokvag),
    ...allaSidor().map(sokvag),
  ]);
}

/**
 * Läsbar rubrik för en intern adress — målsidans h1 för innehållssidor,
 * sektionens h1 för hubbar. Används som länktext i "Läs också".
 */
export function rubrikFor(href: string): string | null {
  const [, sektion, slug] = href.split("/");
  if (slug !== undefined) return hamtaSida(sektion, slug)?.h1 ?? null;
  if (arSektion(sektion)) return SEKTIONER[sektion].h1;
  return OVRIGA_RUTTER[href] ?? null;
}

/**
 * Kort länktext till sidfoten och andra listor där h1 är för lång.
 *
 * Jämförelser heter som den andra tjänsten ("Google Alerts"). Annars
 * vinjetten utan prefix ("Signal: konkurs" → "Konkurs") — så länge den är
 * unik och inte bara säger "Guide" — och därefter rubriken fram till kolon
 * eller frågetecken, eller titeln.
 */
export function kortnamn(sida: Innehallssida): string {
  if (sida.jamforelse) return sida.jamforelse.annan;

  const vinjett = utanPrefix(sida.kicker);
  const dubbletter = allaSidor().filter(
    (annan) => utanPrefix(annan.kicker).toLowerCase() === vinjett.toLowerCase(),
  ).length;
  if (dubbletter <= 1 && !/guide/i.test(vinjett)) return vinjett;

  const kandidater = [
    sida.h1.split(/[:?]/)[0],
    sida.titel.split(/[:?]/)[0],
    sida.titel,
  ].map((s) => s.trim());
  return kandidater.find((s) => s.length > 0 && s.length <= 40) ?? sida.h1;
}

function utanPrefix(vinjett: string): string {
  const efter = vinjett.includes(":")
    ? vinjett.slice(vinjett.indexOf(":") + 1).trim()
    : vinjett.trim();
  return efter.charAt(0).toUpperCase() + efter.slice(1);
}
