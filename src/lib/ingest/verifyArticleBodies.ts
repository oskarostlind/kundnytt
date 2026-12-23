import {
  decideBodyVerdict,
  extractArticleEvidence,
  homeTownsFrom,
  isGoogleNewsUrl,
  isLiftingVerdict,
  MAX_BODY_BYTES,
  planBodyCandidates,
  resolveBodyCheckLimits,
  snippetToStore,
  type BodyCheckLimits,
  type BodyVerdict,
  type FetchOutcome,
} from "@/lib/ingest/bodyVerification";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { prisma } from "@/lib/prisma";
import { chunk, type Deadline } from "@/lib/search/discoveryBudget";

/**
 * Nattvågens verifieringssteg — artikeltexten och ortsreserven, se
 * `bodyVerification.ts` för reglerna.
 *
 * Körs efter att vågens artiklar persisterats, och bara över vågens egna
 * bolag. Samma mönster som `persistRejectedHits`: **kastar aldrig.** Ett
 * hack hos en publicist, en databas som hackar eller en kod utrullad före
 * migrationen får inte fälla vågen — i värsta fall blir raderna kvar som
 * "Kanske relevant", vilket är precis vad de var innan steget fanns.
 */

/** Ärlig och kontaktbar — vi läser en sida, en gång, och ingenting annat. */
export const BODY_CHECK_USER_AGENT = "KundnyttBot/1.0 (+https://kundnytt.se)";

/**
 * Hur långt bakåt en overifierad rad fortfarande är kandidat. Raden ska ha
 * lyfts före morgonmejlet; en rad som inte hanns med i natt (taken) får en
 * chans till i nästa våg men inte i all evighet.
 */
const CANDIDATE_LOOKBACK_MS = 36 * 60 * 60 * 1000;

/** Hur många rader som läses ur databasen per kandidatplats. */
const ROWS_PER_SLOT = 8;

export interface BodyCheckSubject {
  id: string;
  displayName: string;
  key: string;
}

export interface BodyCheckSummary {
  kandidater: number;
  hamtade: number;
  namngivna: number;
  ortslyft: number;
  olasbara: number;
  utanNamn: number;
  /** Kandidater som inte hanns med innan vågens klocka tog slut. */
  ejHunna: number;
}

const EMPTY: BodyCheckSummary = {
  kandidater: 0,
  hamtade: 0,
  namngivna: 0,
  ortslyft: 0,
  olasbara: 0,
  utanNamn: 0,
  ejHunna: 0,
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Läser högst `maxBytes` av svaret och avbryter resten. Huvudet och
 * ingressen står först; en tidningssida på 700 kB med inbäddade skript
 * behöver inte laddas ned för att dömas.
 */
async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const contentType = response.headers.get("content-type") ?? "";
  const charset = /charset=([^;]+)/i.exec(contentType)?.[1]?.trim() ?? "utf-8";
  let decoder: TextDecoder;

  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }

  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let received = 0;

  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();

      if (done || !value) {
        break;
      }

      parts.push(value);
      received += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const merged = new Uint8Array(Math.min(received, maxBytes));
  let offset = 0;

  for (const part of parts) {
    const room = merged.length - offset;

    if (room <= 0) {
      break;
    }

    merged.set(part.subarray(0, room), offset);
    offset += Math.min(part.byteLength, room);
  }

  return decoder.decode(merged);
}

/**
 * Ett försök, en GET av själva artikelsidan, redirect följs. Allt som inte
 * slutar i en HTML-sida hos någon annan än Google räknas som oläsbart.
 */
export async function fetchArticleEvidence(
  url: string,
  options: { fetchImpl?: FetchLike; timeoutMs: number; followGoogle: boolean },
): Promise<FetchOutcome> {
  if (isGoogleNewsUrl(url) && !options.followGoogle) {
    return { kind: "unreadable", reason: "google-news-link" };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await fetchImpl(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": BODY_CHECK_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "sv-SE,sv;q=0.9",
      },
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { kind: "unreadable", reason: `http-${response.status}` };
    }

    if (response.url && isGoogleNewsUrl(response.url)) {
      await response.body?.cancel().catch(() => undefined);
      return { kind: "unreadable", reason: "stayed-on-google" };
    }

    const contentType = response.headers.get("content-type") ?? "";

    if (contentType && !/html/i.test(contentType)) {
      await response.body?.cancel().catch(() => undefined);
      return { kind: "unreadable", reason: "not-html" };
    }

    const html = await readCapped(response, MAX_BODY_BYTES);

    return { kind: "read", evidence: extractArticleEvidence(html) };
  } catch (error) {
    return {
      kind: "unreadable",
      reason: error instanceof Error ? error.name : "fetch-error",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Bolagets orter, per Subject — laddas **bara** för subjekt som har
 * kandidater, aldrig i fan-outens heta väg. Profilen hänger på bevakarnas
 * `Company`-rader (kopplade via `companyMatchKey`, precis som i vågen), och
 * flera bevakare av samma bolag ger samma ort — mängden slår ihop dem.
 */
async function loadHomeTowns(
  subjects: readonly BodyCheckSubject[],
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();

  for (const subject of subjects) {
    result.set(subject.id, homeTownsFrom({ companyName: subject.displayName }));
  }

  if (subjects.length === 0) {
    return result;
  }

  const watches = await prisma.watch.findMany({
    where: { subjectId: { in: subjects.map((subject) => subject.id) } },
    select: { subjectId: true, userId: true },
  });

  const userIds = [...new Set(watches.map((watch) => watch.userId))];

  if (userIds.length === 0) {
    return result;
  }

  const companies = await prisma.company.findMany({
    where: { userId: { in: userIds }, profile: { isNot: null } },
    select: {
      name: true,
      userId: true,
      profile: { select: { municipality: true, address: true, seat: true } },
    },
  });

  for (const subject of subjects) {
    const watchers = new Set(
      watches
        .filter((watch) => watch.subjectId === subject.id)
        .map((watch) => watch.userId),
    );
    const towns = new Set(result.get(subject.id) ?? []);

    for (const company of companies) {
      if (
        !company.profile ||
        !watchers.has(company.userId) ||
        companyMatchKey(company.name) !== subject.key
      ) {
        continue;
      }

      for (const town of homeTownsFrom({
        companyName: company.name,
        municipality: company.profile.municipality,
        address: company.profile.address,
        seat: company.profile.seat,
      })) {
        towns.add(town);
      }
    }

    result.set(subject.id, [...towns]);
  }

  return result;
}

export interface VerifyArticleBodiesOptions {
  now: Date;
  /** Vågens klocka; steget påbörjar ingen ny grupp när den är slut. */
  deadline?: Deadline;
  limits?: BodyCheckLimits;
  /** Injicerbar för test och röktest. */
  fetchImpl?: FetchLike;
}

export async function verifyArticleBodies(
  subjects: readonly BodyCheckSubject[],
  options: VerifyArticleBodiesOptions,
): Promise<BodyCheckSummary> {
  const limits = options.limits ?? resolveBodyCheckLimits();

  if (subjects.length === 0 || limits.perWave === 0) {
    return { ...EMPTY };
  }

  try {
    const summary = await runVerification(subjects, options, limits);

    console.log("artikelverifiering", JSON.stringify(summary));
    return summary;
  } catch (error) {
    console.error("Artikelverifieringen misslyckades:", error);
    return { ...EMPTY };
  }
}

async function runVerification(
  subjects: readonly BodyCheckSubject[],
  options: VerifyArticleBodiesOptions,
  limits: BodyCheckLimits,
): Promise<BodyCheckSummary> {
  const { now } = options;
  const nameBySubject = new Map(subjects.map((subject) => [subject.id, subject.displayName]));

  const rows = await prisma.article.findMany({
    where: {
      subjectId: { in: subjects.map((subject) => subject.id) },
      confident: false,
      bodyCheckedAt: null,
      createdAt: { gte: new Date(now.getTime() - CANDIDATE_LOOKBACK_MS) },
    },
    orderBy: { createdAt: "desc" },
    take: limits.perWave * ROWS_PER_SLOT,
    select: {
      id: true,
      subjectId: true,
      url: true,
      title: true,
      snippet: true,
      confident: true,
    },
  });

  const candidates = planBodyCandidates(rows, nameBySubject, limits);
  const summary: BodyCheckSummary = { ...EMPTY, kandidater: candidates.length };

  if (candidates.length === 0) {
    return summary;
  }

  const candidateSubjects = subjects.filter((subject) =>
    candidates.some((candidate) => candidate.subjectId === subject.id),
  );
  const homeTowns = await loadHomeTowns(candidateSubjects);

  const groups = chunk(candidates, limits.concurrency);

  for (const [index, group] of groups.entries()) {
    if (options.deadline && !options.deadline.hasTimeLeft()) {
      summary.ejHunna += groups
        .slice(index)
        .reduce((total, rest) => total + rest.length, 0);
      break;
    }

    await Promise.all(
      group.map((row) =>
        verifyOne(row, nameBySubject, homeTowns, summary, options, limits).catch(
          (error: unknown) => {
            // En rad som inte gick att skriva får inte ta gruppen med sig.
            // Den har inget `bodyCheckedAt` och prövas igen nästa våg.
            console.error(`Artikelverifiering av en rad misslyckades:`, error);
          },
        ),
      ),
    );
  }

  return summary;
}

async function verifyOne(
  row: { id: string; subjectId: string; url: string; title: string; snippet: string | null },
  nameBySubject: ReadonlyMap<string, string>,
  homeTowns: ReadonlyMap<string, string[]>,
  summary: BodyCheckSummary,
  options: VerifyArticleBodiesOptions,
  limits: BodyCheckLimits,
): Promise<void> {
  const companyName = nameBySubject.get(row.subjectId) ?? "";
  const outcome = await fetchArticleEvidence(row.url, {
    fetchImpl: options.fetchImpl,
    timeoutMs: limits.timeoutMs,
    followGoogle: limits.followGoogle,
  });

  if (outcome.kind === "read") {
    summary.hamtade += 1;
  }

  let verdict: BodyVerdict = decideBodyVerdict({
    outcome,
    title: row.title,
    companyName,
    homeTowns: homeTowns.get(row.subjectId) ?? [],
    sharedWithOtherSubject: false,
  });

  // "Samma artikel under ett annat bolag" frågas bara när orten faktiskt är
  // på väg att avgöra — en indexuppslagning på url. En rubrik om ett
  // Lidköpingskontor som även hittats under ett annat bevakat bolag kan lika
  // gärna handla om det bolaget, och då är orten inget belägg för något av dem.
  if (verdict === "TOWN") {
    const other = await prisma.article.findFirst({
      where: { url: row.url, subjectId: { not: row.subjectId } },
      select: { id: true },
    });

    if (other) {
      verdict = "UNREADABLE";
    }
  }

  const snippet =
    verdict === "NAMED" && outcome.kind === "read"
      ? snippetToStore(row, outcome.evidence)
      : null;

  await prisma.article.update({
    where: { id: row.id },
    data: {
      bodyCheckedAt: options.now,
      bodyVerdict: verdict,
      ...(isLiftingVerdict(verdict) ? { confident: true } : {}),
      ...(snippet ? { snippet } : {}),
    },
  });

  if (verdict === "NAMED") {
    summary.namngivna += 1;
  } else if (verdict === "TOWN") {
    summary.ortslyft += 1;
  } else if (verdict === "UNREADABLE") {
    summary.olasbara += 1;
  } else {
    summary.utanNamn += 1;
  }
}
