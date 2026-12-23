import { Agent, request } from "node:https";
import {
  normalizeOrgNumber,
  type NormalizedOrgNumber,
} from "@/lib/procurement/orgNumber";

/**
 * SCB:s allmänna företagsregister.
 *
 * ## VIKTIGT: det här API:t ersätts september 2026
 *
 * SCB har aviserat ett nytt API som byter ut det här. Modulen är därför skriven
 * för att gå att kasta: allt som är specifikt för dagens tjänst — värdnamn,
 * sökvägar, autentisering, fältnamn — ligger i namngivna konstanter överst,
 * och resten av appen ser bara `fetchScbFacts` och `isScbConfigured`. Byt
 * konstanterna, behåll signaturerna.
 *
 * Basadress och sökvägar läses dessutom ur miljön med förvalen nedan, så att
 * en flytt kan göras **utan deploy** — vilket är hela poängen när bytet är
 * aviserat men odaterat i detalj.
 *
 * ## Autentisering: klientcertifikat (mTLS)
 *
 * SCB skickar en `.pfx` och ett lösenord i separata mejl. Certifikatet bär
 * ett API-id i namnet (formen `Annnnn`). Vi lagrar pfx:en base64-kodad i en
 * miljövariabel, eftersom Vercel inte har något filsystem att lägga en
 * certifikatfil i.
 *
 * **`node:https` och inte `fetch`.** Undicis `fetch` — den Node och Next
 * använder — tar inte emot en `https.Agent`, och att sätta klientcertifikat
 * genom den kräver en `undici.Dispatcher` från ett paket vi bara har
 * transitivt. `https.request` stöder `pfx` och `passphrase` direkt, finns
 * garanterat, och binder oss inte till en beroendeversion vi inte styr över.
 * Priset är en promise-wrapper på tjugo rader.
 *
 * Tre av sex gissade fältnamn var fel. Att de gav tomma rutor i stället för
 * felaktiga värden är hela poängen med `SCB_FIELDS` och dess fallback till
 * null — se kartan nedan.
 */

/** Dagens tjänst. Ersätts september 2026 — se modulkommentaren. */
const DEFAULT_BASE_URL = "https://privateapi.scb.se/nv0101/v1/sokpavar";

/**
 * `Je` är juridisk enhet (företag), `Ae` arbetsställe — två skilda
 * kontrollers, vilket den första gissningen missade: arbetsställen ligger
 * under `Ae`, inte under `Je`.
 *
 * Läses ändå ur miljön, så att septemberbytet kan göras utan deploy.
 */
const ENDPOINTS = {
  help: "/help",
  foretag: process.env.SCB_FORETAG_PATH ?? "/api/Je/HamtaForetag",
  arbetsstalle:
    process.env.SCB_ARBETSSTALLE_PATH ?? "/api/Ae/HamtaArbetsstallen",
} as const;

const REQUEST_TIMEOUT_MS = 10_000;

/** SCB:s eget tak: 10 anrop per 10 sekunder, max 2 000 rader per svar. */
export const SCB_MAX_ROWS_PER_REQUEST = 2_000;

/**
 * Kartan mellan våra fält och SCB:s variabelnamn.
 *
 * Tre av de sex gissningarna var fel — `Kommun` heter `Säteskommun`, `Lan`
 * heter `Säteslän`, och näringsgrenen heter `Bransch_1`, inte `Naringsgren`.
 * Att de gav tomma fält i stället för fel värden är hela poängen med att läsa
 * genom en karta med fallback till null.
 *
 * Aliasen står kvar under de verifierade namnen. De kostar ingenting och är
 * en billig försäkring inför septemberbytet, då namnen kan ändras igen.
 */
export const SCB_FIELDS = {
  /** "200-499 anställda". Klass, aldrig ett exakt tal — se `parseScbFacts`. */
  employeeSizeClass: {
    verified: true,
    aliases: ["Storleksklass", "StorleksklassAnstallda"],
  },
  /** Kommer som "1   " med efterföljande blanktecken. Trimmas vid läsning. */
  workplaceCount: {
    verified: true,
    aliases: ["Antal arbetsställen", "AntalArbetsstallen"],
  },
  /** Näringsgren, SCB:s egen klassning. `Bransch_1` är den primära. */
  sniCode: { verified: true, aliases: ["Bransch_1, kod", "Bransch_1P, kod"] },
  sniText: { verified: true, aliases: ["Bransch_1"] },
  /** Säteskommun, inte postort: var bolaget hör hemma, inte var posten går. */
  municipality: { verified: true, aliases: ["Säteskommun", "Kommun"] },
  county: { verified: true, aliases: ["Säteslän", "Lan"] },
} as const;

export interface ScbFacts {
  employeeSizeClass: string | null;
  workplaceCount: number | null;
  sniCode: string | null;
  sniText: string | null;
  municipality: string | null;
  county: string | null;
}

export type ScbResult =
  | { configured: false }
  | { configured: true; ok: false; error: string }
  | { configured: true; ok: true; facts: ScbFacts };

/**
 * Båda variablerna krävs. En pfx utan lösenord går inte att låsa upp, och ett
 * lösenord utan pfx är ingenting — halvt konfigurerat är inte konfigurerat.
 */
export function isScbConfigured(): boolean {
  return Boolean(
    process.env.SCB_CERT_PFX_BASE64 && process.env.SCB_CERT_PASSWORD,
  );
}

function baseUrl(): string {
  return process.env.SCB_API_BASE_URL ?? DEFAULT_BASE_URL;
}

/**
 * TLS-agenten med klientcertifikatet.
 *
 * Kastar hellre än att skicka ett anrop utan certifikat: ett trasigt base64
 * ska synas som ett fel i loggen, inte som en 403 från SCB som ser ut som ett
 * behörighetsproblem.
 */
function createAgent(): Agent {
  const pfx = Buffer.from(process.env.SCB_CERT_PFX_BASE64 ?? "", "base64");

  if (pfx.length === 0) {
    throw new Error("SCB_CERT_PFX_BASE64 gick inte att avkoda");
  }

  return new Agent({
    pfx,
    passphrase: process.env.SCB_CERT_PASSWORD,
    keepAlive: false,
  });
}

interface ScbResponse {
  status: number;
  body: string;
}

/**
 * Ett anrop mot SCB, med certifikatet. Löser sig alltid till ett svar eller
 * kastar — anroparen översätter till `ScbResult`.
 */
function scbRequest(
  path: string,
  payload: unknown | null,
): Promise<ScbResponse> {
  const url = new URL(`${baseUrl()}${path}`);
  const body = payload === null ? null : JSON.stringify(payload);

  return new Promise((resolve, reject) => {
    const req = request(
      {
        method: body === null ? "GET" : "POST",
        host: url.hostname,
        path: `${url.pathname}${url.search}`,
        port: url.port || 443,
        agent: createAgent(),
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Accept: "application/json",
          "User-Agent": "kundnytt.se/1.0 (+https://www.kundnytt.se)",
          ...(body === null
            ? {}
            : {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(body),
              }),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error(`SCB svarade inte inom ${REQUEST_TIMEOUT_MS} ms`));
    });
    req.on("error", reject);

    if (body !== null) {
      req.write(body);
    }

    req.end();
  });
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Läser ett fält genom kartan. Provar aliasen i ordning, både som de står och
 * i gemener, eftersom vi inte vet skiftläget SCB använder.
 */
function pick(
  row: Record<string, unknown>,
  field: keyof typeof SCB_FIELDS,
): unknown {
  const lowered = new Map(
    Object.entries(row).map(([key, value]) => [key.toLowerCase(), value]),
  );

  for (const alias of SCB_FIELDS[field].aliases) {
    const direct = row[alias];

    if (direct !== undefined && direct !== null) {
      return direct;
    }

    const loose = lowered.get(alias.toLowerCase());

    if (loose !== undefined && loose !== null) {
      return loose;
    }
  }

  return undefined;
}

/**
 * Plockar fram raden ur svaret. Formen är ogranskad, så tre vanliga
 * omslag provas innan vi ger upp — och ger vi upp blir det null, inte ett
 * undantag.
 */
function firstRow(raw: unknown): Record<string, unknown> | null {
  if (Array.isArray(raw)) {
    return (raw[0] as Record<string, unknown>) ?? null;
  }

  if (raw && typeof raw === "object") {
    const holder = raw as Record<string, unknown>;

    for (const key of ["Foretag", "foretag", "data", "Data", "result"]) {
      const nested = holder[key];

      if (Array.isArray(nested)) {
        return (nested[0] as Record<string, unknown>) ?? null;
      }

      if (nested && typeof nested === "object") {
        return nested as Record<string, unknown>;
      }
    }

    return holder;
  }

  return null;
}

export function parseScbFacts(raw: unknown): ScbFacts {
  const row = firstRow(raw);

  if (!row) {
    return {
      employeeSizeClass: null,
      workplaceCount: null,
      sniCode: null,
      sniText: null,
      municipality: null,
      county: null,
    };
  }

  const workplaces = pick(row, "workplaceCount");
  const parsedWorkplaces =
    typeof workplaces === "number"
      ? workplaces
      : Number.parseInt(String(workplaces ?? ""), 10);

  return {
    // Storleksklassen är avsiktligt en text och inte ett tal. SCB lämnar
    // aldrig ut exakt antal anställda i den avgiftsfria datan — bara klasser
    // som "50–99 anställda". Att räkna om klassen till ett tal vore att hitta
    // på precision som källan inte har.
    employeeSizeClass: text(pick(row, "employeeSizeClass")),
    workplaceCount: Number.isFinite(parsedWorkplaces) ? parsedWorkplaces : null,
    sniCode: text(pick(row, "sniCode")),
    sniText: text(pick(row, "sniText")),
    municipality: text(pick(row, "municipality")),
    county: text(pick(row, "county")),
  };
}

/**
 * Hämtar SCB-fakta för ett organisationsnummer. Kastar aldrig, av samma skäl
 * som `fetchBolagsverketFacts`: ett fel hos SCB får inte fälla resten av
 * berikningen.
 */
export async function fetchScbFacts(
  orgNumber: NormalizedOrgNumber,
): Promise<ScbResult> {
  if (!isScbConfigured()) {
    console.warn("scb: saknar klientcertifikat i miljön");

    return { configured: false };
  }

  try {
    // Verifierad kroppsform, från `/help/exampleJe`. Sökningen sker på
    // *variabler* med operatorer, inte på en resurs i sökvägen.
    //
    // `Företagsstatus`/`Registreringsstatus` utelämnas med flit. Exemplen
    // sätter dem till "1" (verksam, registrerad), men då försvinner
    // avregistrerade bolag ur svaret — och ett bolag som lagts ned är precis
    // vad en säljare behöver veta. Prövat: utan filtren svarar tjänsten lika
    // gärna.
    const response = await scbRequest(ENDPOINTS.foretag, {
      variabler: [
        {
          Varde1: orgNumber,
          Varde2: "",
          Operator: "ArLikaMed",
          Variabel: "OrgNr (10 siffror)",
        },
      ],
    });

    if (response.status !== 200) {
      console.error(
        "scb-fel: data",
        response.status,
        response.body.slice(0, 200),
      );

      return {
        configured: true,
        ok: false,
        error: `SCB svarade ${response.status}`,
      };
    }

    const raw: unknown = JSON.parse(response.body);

    console.log("scb-svar ok", orgNumber);

    return { configured: true, ok: true, facts: parseScbFacts(raw) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    console.error("scb-fel: undantag", message);

    return { configured: true, ok: false, error: message };
  }
}

/**
 * Hämtar tjänstens egen dokumentation (`/help`).
 *
 * Finns för att avsluta gissandet. `/help` kräver certifikatet, så den gick
 * inte att läsa när modulen skrevs — men i produktion, med certifikatet satt,
 * svarar den med operationer och fältnamn. Anropas av
 * `/api/debug/scb-probe`, som är skyddad av `CRON_SECRET`.
 */
/**
 * Läser en godtycklig sökväg under SCB:s bas, med vårt certifikat.
 *
 * **Bara för `/api/debug/scb-probe`**, som är skyddad av `CRON_SECRET`.
 * Sökvägen tvingas ligga under `/api/` eller `/help` så att rutten inte kan
 * användas som öppen proxy mot vad som helst: basadressen är låst till SCB,
 * och en anropare kan inte byta värd.
 *
 * Finns för att `api/Je/Variabler` och `api/Je/KoptaVariabler` är enda stället
 * där tjänstens verkliga fältnamn står — PDF:erna gick inte att läsa.
 */
export async function probeScbPath(
  path: string,
  body: unknown | null,
): Promise<
  { configured: false } | { configured: true; status: number; body: string }
> {
  if (!isScbConfigured()) {
    return { configured: false };
  }

  if (!path.startsWith("/api/") && !path.startsWith("/help")) {
    throw new Error("Sökvägen måste ligga under /api/ eller /help");
  }

  const response = await scbRequest(path, body);

  return {
    configured: true,
    status: response.status,
    body: response.body.slice(0, 60_000),
  };
}

export async function probeScbHelp(): Promise<
  { configured: false } | { configured: true; status: number; body: string }
> {
  if (!isScbConfigured()) {
    return { configured: false };
  }

  const response = await scbRequest(ENDPOINTS.help, null);

  return {
    configured: true,
    status: response.status,
    // Kapad: `/help` är en dokumentationssida och kan vara stor.
    body: response.body.slice(0, 20_000),
  };
}

export interface ScbCandidate {
  orgNr: string;
  namn: string;
  kommun: string | null;
  /** SCB:s egen statustext, t.ex. "Är verksam". Null när fältet saknas. */
  status: string | null;
  /** Sant bara när statusen uttryckligen säger att bolaget är verksamt. */
  aktiv: boolean;
}

/** Skiftläge och blanksteg avgör inte om två firmanamn är samma namn. */
function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Sorterar SCB:s träffar efter hur nära de ligger frågan.
 *
 * Ren funktion, skild från anropet, av samma skäl som `describePortfolioLimit`:
 * ordningen är ett omdöme, och ett omdöme som bara finns inuti en IO-funktion
 * går inte att granska.
 *
 * Tre steg, och de motsvarar hur säker träffen är:
 *
 * Inom varje steg går verksamma bolag före avregistrerade, och därefter
 * kortast namn först: det kortaste namnet som innehåller frågan är oftast
 * moderbolaget, inte ett dotterbolag med tillägg.
 *
 * **Sorteringen väljer aldrig åt användaren.** Den lägger det troligaste
 * först i en lista som en människa klickar i. Skillnaden är hela poängen —
 * se `searchScbOrgNumberByName` för varför ett automatiskt val på en tvetydig
 * fråga är farligare än inget val alls.
 */
export function rankScbCandidates(
  rows: unknown,
  query: string,
  max = 10,
): ScbCandidate[] {
  if (!Array.isArray(rows)) {
    return [];
  }

  const wanted = normalizeName(query);

  const candidates = rows.flatMap((raw): ScbCandidate[] => {
    const row = raw as Record<string, unknown>;
    const orgNr = text(row["OrgNr"]);
    const namn = text(row["Företagsnamn"]);

    if (!orgNr || !namn) {
      return [];
    }

    const status = text(row["Företagsstatus"]);

    return [
      {
        orgNr,
        namn,
        kommun: text(row["Säteskommun"]),
        status,
        // Bara en uttrycklig "verksam" räknas som aktiv. Saknas fältet vet vi
        // inte, och då ska raden inte påstå att bolaget lever.
        aktiv: status !== null && /verksam/i.test(status) && !/ej|inte/i.test(status),
      },
    ];
  });

  const rank = (candidate: ScbCandidate): number => {
    const namn = normalizeName(candidate.namn);

    if (namn === wanted) return 0;
    if (namn.startsWith(wanted)) return 1;
    if (namn.includes(wanted)) return 2;

    return 3;
  };

  return candidates
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;

      const byStatus = Number(b.aktiv) - Number(a.aktiv);
      if (byStatus !== 0) return byStatus;

      const byLength = a.namn.length - b.namn.length;
      if (byLength !== 0) return byLength;

      return a.namn.localeCompare(b.namn, "sv");
    })
    .slice(0, max);
}

export type ScbCandidateResult =
  | { configured: false }
  | { configured: true; ok: false; error: string }
  | { configured: true; ok: true; candidates: ScbCandidate[] };

/**
 * Söker fram kandidater på företagsnamn, för den manuella väljaren.
 *
 * Skild från `searchScbOrgNumberByName`, som är den automatiska vägen och
 * bara svarar på entydiga frågor. Den här returnerar listan och låter en
 * människa avgöra — vilket är rätt ordning när `Innehaller` är trubbig.
 */
export async function searchScbCompanyCandidates(
  query: string,
  max = 10,
): Promise<ScbCandidateResult> {
  if (!isScbConfigured()) {
    return { configured: false };
  }

  const trimmed = query.trim();

  if (trimmed.length < 3) {
    return { configured: true, ok: true, candidates: [] };
  }

  try {
    const response = await scbRequest(ENDPOINTS.foretag, {
      variabler: [
        {
          Varde1: trimmed,
          Varde2: "",
          Operator: "Innehaller",
          Variabel: "Namn",
        },
      ],
    });

    if (response.status !== 200) {
      console.error("scb-fel: kandidatsokning", response.status);

      return {
        configured: true,
        ok: false,
        error: `SCB svarade ${response.status}`,
      };
    }

    return {
      configured: true,
      ok: true,
      candidates: rankScbCandidates(JSON.parse(response.body), trimmed, max),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    console.error("scb-fel: kandidatsokning undantag", message);

    return { configured: true, ok: false, error: message };
  }
}

/**
 * Slår upp ett organisationsnummer på företagsnamn.
 */
export async function searchScbOrgNumberByName(
  companyName: string,
): Promise<NormalizedOrgNumber | null> {
  if (!isScbConfigured()) {
    return null;
  }

  const query = companyName.trim();

  if (query.length < 3) {
    return null;
  }

  try {
    const response = await scbRequest(ENDPOINTS.foretag, {
      variabler: [
        { Varde1: query, Varde2: "", Operator: "Innehaller", Variabel: "Namn" },
      ],
    });

    if (response.status !== 200) {
      console.error("scb-fel: namnsokning", response.status);

      return null;
    }

    const rows: unknown = JSON.parse(response.body);

    if (!Array.isArray(rows)) {
      return null;
    }

    const wanted = normalizeName(query);
    const exact = rows.filter(
      (row) =>
        normalizeName(
          String((row as Record<string, unknown>)["Företagsnamn"] ?? ""),
        ) === wanted,
    );

    if (exact.length !== 1) {
      console.log(
        "scb-namnsokning: ingen entydig träff",
        query,
        `kandidater=${rows.length}`,
        `exakta=${exact.length}`,
      );

      return null;
    }

    const found = normalizeOrgNumber(
      String((exact[0] as Record<string, unknown>)["OrgNr"] ?? ""),
    );

    if (found) {
      console.log("scb-namnsokning: hittade org.nr", query);
    }

    return found;
  } catch (error) {
    console.error(
      "scb-fel: namnsokning undantag",
      error instanceof Error ? error.message : String(error),
    );

    return null;
  }
}

export const SCB_NAME_SEARCH_SUPPORTED = true;
