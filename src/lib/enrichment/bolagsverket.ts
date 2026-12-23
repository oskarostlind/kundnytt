import type { NormalizedOrgNumber } from "@/lib/procurement/orgNumber";

/**
 * Bolagsverkets API för värdefulla datamängder.
 *
 * ## Kontraktet
 *
 *  - `api.bolagsverket.se` i stället för `gw.api.bolagsverket.se` gav
 *    ECONNRESET, alltså ett nätverksfel utan statuskod att läsa.
 *  - `GET /organisationer/{orgnr}` i stället för `POST /organisationer` gav
 *    404, alltså något som såg ut som "bolaget saknas".
 *  - organisationsnumret med bindestreck i sökvägen; API:et vill ha tio
 *    siffror i en JSON-kropp under `identitetsbeteckning`.
 */

const TOKEN_URL = "https://portal.api.bolagsverket.se/oauth2/token";
/**
 * **Gatewayen, inte `api.bolagsverket.se`.** Den senare var gissad och finns —
 * den svarar på DNS och tar emot anslutningen — men den nollställer varje
 * TCP-förbindelse i stället för att svara HTTP. Det är därför felet såg ut som
 * ett nätverksproblem i veckor: en reset kommer före protokollet, så det fanns
 * ingen statuskod, ingen rubrik och inget felmeddelande att läsa.
 */
const API_BASE = "https://gw.api.bolagsverket.se/vardefulla-datamangder/v1";
const SCOPE = "vardefulla-datamangder:read";
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Vem vi utger oss för att vara.
 *
 * Node skickar ingen `User-Agent` alls från `fetch`. En anonym klient utan
 * agent är en av de billigaste sakerna en brandvägg kan välja att stänga
 * dörren för — och den stänger den med en TCP-reset, inte med ett 403, vilket
 * är precis det vi ser. Adressen och kontakten står med så att den som läser
 * loggen på andra sidan kan höra av sig i stället för att bara spärra.
 */
const USER_AGENT =
  "kundnytt.se/1.0 (+https://www.kundnytt.se; kontakt kontakt@kundnytt.se)";

/**
 * Backoff mellan omförsöken på datanropet. Två extra försök, inte fler:
 * en reset som överlever drygt en sekunds paus är inte en skakig kabel utan
 * ett beslut på andra sidan, och då hjälper inte ett tredje försök — det
 * fördröjer bara nattkörningen med hundratals bolag.
 */
const RETRY_DELAYS_MS = [300, 800] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Vår egen timeout, till skillnad från ett fel hos motparten.
 *
 * Ett avbrott betyder att `REQUEST_TIMEOUT_MS` löpt ut, och då är det
 * meningslöst att försöka igen: signalen är redan avbruten, så nästa försök
 * faller omedelbart på samma sak.
 */
function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export interface BolagsverketFacts {
  legalForm: string | null;
  sniCode: string | null;
  sniText: string | null;

  address: string | null;
  registeredAt: Date | null;
  registryStatus: string | null;
  /** Bolagets egen beskrivning av vad det gör. Flerradig fritext. */
  businessDescription: string | null;
}

export type BolagsverketResult =
  | { configured: false }
  | { configured: true; ok: false; error: string }
  | { configured: true; ok: true; facts: BolagsverketFacts };

export function isBolagsverketConfigured(): boolean {
  return Boolean(
    process.env.BOLAGSVERKET_CLIENT_ID && process.env.BOLAGSVERKET_CLIENT_SECRET,
  );
}

/**
 * Den verkliga orsaken bakom ett nätverksfel.
 *
 * `fetch failed` är undicis generiska omslag och säger ingenting: DNS som inte
 * svarar, en port som nekar, ett TLS-certifikat som inte går att verifiera och
 * en brandvägg som släpper paketen i golvet ger alla exakt samma text. Den
 * riktiga upplysningen ligger i `error.cause` — `ENOTFOUND`, `ECONNREFUSED`,
 * `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `ETIMEDOUT` — och utan den går det inte
 * att avgöra om det är vår miljö, deras värd eller vägen däremellan.
 *
 * `unknown` och inte `any`: orsaken är ett fritt objekt och ska smalnas av,
 * inte antas. Meddelandet kapas — ett stackspår i en loggrad hjälper ingen.
 */
function describeCause(error: unknown): string {
  const cause = (error as { cause?: unknown } | null)?.cause;

  if (cause == null) {
    return "code=n/a cause=-";
  }

  const { code, message } = cause as { code?: unknown; message?: unknown };

  const text =
    typeof message === "string" && message !== "" ? message : String(cause);

  return `code=${typeof code === "string" ? code : "n/a"} cause=${text.slice(0, 200)}`;
}

/**
 * Felkoden ur ett OAuth2-felsvar, eller tom sträng.
 *
 * Läses defensivt: en tokenslutpunkt som svarar med HTML eller tom kropp ska
 * ge ett tomt tillägg, inte ett nytt undantag som skymmer det ursprungliga
 * felet. Bara de två standardfälten plockas — hela kroppen loggas aldrig.
 */
async function readOAuthError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: unknown;
      error_description?: unknown;
    };

    return [body?.error, body?.error_description]
      .filter((value): value is string => typeof value === "string" && value !== "")
      .join(": ")
      .slice(0, 200);
  } catch {
    return "";
  }
}

/**
 * Datanropet, med omförsök vid kastade nätverksfel.
 *
 * **Bara kastade fel, aldrig HTTP-svar.** Ett 401, 404 eller 500 är ett svar —
 * motparten hörde frågan och sa nej, och samma fråga en gång till ger samma
 * nej. Det som försöks om är när `fetch` kastar: ECONNRESET, en stängd socket,
 * en avbruten TLS-handskakning. Det är fel som ofta inte upprepar sig.
 *
 * Avbrott undantas — se `isAbort`. Alla försök delar samma
 * `REQUEST_TIMEOUT_MS`-budget, vilket är avsiktligt: en reset faller snabbt, så
 * de två pauserna ryms väl inom tio sekunder, och en bevakningskörning med
 * hundratals bolag ska inte kunna växa obegränsat på grund av omförsök.
 */
async function fetchWithRetry(run: () => Promise<Response>): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;

      if (isAbort(error) || attempt === RETRY_DELAYS_MS.length) {
        break;
      }

      console.warn(
        `bolagsverket: datanropet föll (försök ${attempt + 1}), gör om`,
        describeCause(error),
      );

      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }

  throw lastError;
}

async function fetchAccessToken(fetchImpl: typeof fetch): Promise<string> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": USER_AGENT,
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.BOLAGSVERKET_CLIENT_ID ?? "",
      client_secret: process.env.BOLAGSVERKET_CLIENT_SECRET ?? "",
      scope: SCOPE,
    }),
  });

  if (!response.ok) {
    // Statusen ensam räcker sällan: 400 från en tokenslutpunkt kan vara fel
    // nyckel, fel scope eller testnycklar mot produktionsmiljön. OAuth2 svarar
    // med `error` och `error_description`, och de två är felkoder — aldrig
    // hemligheter. Nyckeln och token loggas inte, och får aldrig göra det.
    const detail = await readOAuthError(response);

    console.error("bolagsverket-fel: token", response.status, detail);

    throw new Error(
      `Bolagsverkets tokentjänst svarade ${response.status}${detail ? ` (${detail})` : ""}`,
    );
  }

  const body = (await response.json()) as { access_token?: string };

  if (!body.access_token) {
    throw new Error("Bolagsverkets tokentjänst gav ingen access_token");
  }

  return body.access_token;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function date(value: unknown): Date | null {
  if (typeof value !== "string") {
    return null;
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- svaret är djupt nästlat
   och varje block kan vara null: API:et levererar per uppgiftskälla, och en
   källa som fallerar ger `fel` i stället för data utan att svaret blir ett
   felsvar. Varje läsning normaliseras därför till null. */

/**
 * Registerstatusen, sammanvägd ur fyra fält.
 *
 * Ordningen är den en säljare behöver: ett pågående konkurs- eller
 * likvidationsförfarande är det enda i hela faktarutan som ska stoppa ett
 * samtal, så det står först och skuggar allt annat. Därefter avregistrering,
 * sist verksamhetsflaggan.
 *
 * **Fältet stavas olika i specen.** Schemat säger
 * `pagaendeAvvecklings…` (sju förekomster), men aktiebolagsexemplet i samma
 * dokument säger `pagandeAvvecklings…` utan andra e:et. Vi kan inte veta
 * vilken av dem det skarpa API:et använder förrän vi sett ett riktigt svar,
 * så båda läses — den kanoniska först.
 */
function resolveStatus(org: any): string | null {
  const pagaende =
    org?.pagaendeAvvecklingsEllerOmstruktureringsforfarande ??
    org?.pagandeAvvecklingsEllerOmstruktureringsforfarande;

  const lista =
    pagaende?.pagaendeAvvecklingsEllerOmstruktureringsforfarandeLista ??
    pagaende?.pagandeAvvecklingsEllerOmstruktureringsforfarandeLista;

  if (Array.isArray(lista) && lista.length > 0) {
    const namn = lista
      .map((post: any) => text(post?.klartext) ?? text(post?.kod))
      .filter((v: string | null): v is string => v !== null);

    if (namn.length > 0) {
      return namn.join(", ");
    }
  }

  const orsak = text(org?.avregistreringsorsak?.klartext);

  if (orsak) {
    return `Avregistrerad — ${orsak}`;
  }

  if (date(org?.avregistreradOrganisation?.avregistreringsdatum)) {
    return "Avregistrerad";
  }

  const verksam = text(org?.verksamOrganisation?.kod);

  if (verksam === "JA") {
    return "Aktiv";
  }

  if (verksam === "NEJ") {
    return "Registrerad, ej verksam";
  }

  return null;
}

/**
 * Fälten vi behåller ur ett `Organisation`-objekt.
 */
function parseFacts(raw: any): BolagsverketFacts {
  const org = raw?.organisationer?.[0];

  const postadress = org?.postadressOrganisation?.postadress;
  const ort =
    [text(postadress?.postnummer), text(postadress?.postort)]
      .filter(Boolean)
      .join(" ") || null;

  const sni = org?.naringsgrenOrganisation?.sni?.[0];

  return {
    legalForm:
      text(org?.organisationsform?.klartext) ??
      text(org?.juridiskForm?.klartext),
    sniCode: text(sni?.kod),
    sniText: text(sni?.klartext),
    address:
      [text(postadress?.utdelningsadress), ort].filter(Boolean).join(", ") ||
      null,
    registeredAt: date(org?.organisationsdatum?.registreringsdatum),
    registryStatus: resolveStatus(org),
    businessDescription: text(org?.verksamhetsbeskrivning?.beskrivning),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Hämtar grundfakta för ett organisationsnummer. Kastar aldrig — ett fel hos
 * Bolagsverket får inte fälla resten av berikningen.
 */
export async function fetchBolagsverketFacts(
  orgNumber: NormalizedOrgNumber,
  fetchImpl: typeof fetch = fetch,
): Promise<BolagsverketResult> {
  if (!isBolagsverketConfigured()) {
    // Skiljer "nycklarna nådde aldrig runtime" från "API:et sa nej". Utan den
    // här raden ser båda likadana ut i loggen: tystnad. Warn och inte error —
    // det är ett väntat tillstånd innan kundanmälan är klar, inte ett fel.
    console.warn("bolagsverket: saknar nycklar i miljön");

    return { configured: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  // Vilket av de två anropen som brann. De går mot olika värdar —
  // `portal.api.bolagsverket.se` för token, `gw.api.bolagsverket.se` för datan —
  // och ett anslutningsfel mot den ena säger ingenting om den andra. Utan
  // etiketten är "fetch failed" ett fel utan adress.
  let steg: "token" | "data" = "token";

  try {
    const token = await fetchAccessToken(fetchImpl);
    steg = "data";
    const response = await fetchWithRetry(() =>
      fetchImpl(`${API_BASE}/organisationer`, {
        // POST och inte GET: uppslaget är en begäran med kropp, inte en
        // resurs i sökvägen. `GET /organisationer/{orgnr}` var gissat och gav
        // 404 — vägen finns inte, bara `/organisationer`.
        method: "POST",
        body: JSON.stringify({ identitetsbeteckning: orgNumber }),
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          // Node skickar ingen agent alls. En anonym klient är billig att
          // stänga ute, och `Accept-Encoding` hör till samma bild av en
          // vanlig klient. Undici packar upp svaret själv utifrån
          // `content-encoding`, så parsningen nedan är oförändrad.
          "Accept-Encoding": "gzip",
          "User-Agent": USER_AGENT,
        },
        signal: controller.signal,
      }),
    );

    if (!response.ok) {
      console.error("bolagsverket-fel: data", response.status);

      return {
        configured: true,
        ok: false,
        error: `Bolagsverket svarade ${response.status}`,
      };
    }

    const raw: unknown = await response.json();

    console.log("bolagsverket-svar ok", orgNumber);

    // Tom lista är inte ett fel hos oss och inte ett tomt svar från en källa —
    // det är "numret finns inte hos Bolagsverket". Markeras som fel i stället
    // för som lyckad tom hämtning, så att `bolagsverketAt` förblir null och
    // felet syns i stället för att stelna till en tom faktaruta.
    const traffar = (raw as { organisationer?: unknown })?.organisationer;

    if (!Array.isArray(traffar) || traffar.length === 0) {
      console.warn("bolagsverket: tom träfflista för organisationsnumret");

      return {
        configured: true,
        ok: false,
        error: "Organisationen hittades inte hos Bolagsverket",
      };
    }

    return { configured: true, ok: true, facts: parseFacts(raw) };
  } catch (error) {
    // Fångar även timeouten (AbortError) och nätverksfel. Utan raden är ett
    // avbrutet anrop omöjligt att skilja från ett anrop som aldrig gjordes.
    //
    // Steget och orsaken loggas tillsammans: "fetch failed" ensamt går inte
    // att åtgärda, "token ENOTFOUND" gör det. Varken nyckel, hemlighet eller
    // token förekommer i någon av delarna — och får aldrig göra det.
    const message = error instanceof Error ? error.message : String(error);

    console.error(
      `bolagsverket-fel: undantag (${steg})`,
      message,
      describeCause(error),
    );

    return {
      configured: true,
      ok: false,
      error: `${message} [${steg}]`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
