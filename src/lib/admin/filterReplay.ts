import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { dedupeAcrossCompanies, dedupeByContent } from "@/lib/deliver/contentDedupe";
import {
  findDeliveredMatch,
  resolveDeliveredMemoryDays,
  type DeliveredMatch,
  type DeliveredRecord,
} from "@/lib/deliver/deliveredMemory";
import { capCompanyNews, isBackgroundWatch } from "@/lib/deliver/deliverPolicy";
import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { isMutedUrl, sourceDomainOf } from "@/lib/news/reportPolicy";
import { clusterByEvent } from "@/lib/search/clusterEvents";
import {
  matchGeneratedTitle,
  titleIsOnlyCompanyName,
} from "@/lib/search/generatedTitles";
import type { MatchMode } from "@/lib/search/matchMode";
import {
  isWithinWindow,
  resolveBackfillWindowDays,
  resolveBackgroundPerCompany,
  resolveBackgroundPerEmail,
  resolveMailMaxAgeDays,
  resolveNewsPerCompany,
  resolvePossiblePerCompany,
  resolveWindowDays,
  splitFirstRun,
  takeRoundRobin,
} from "@/lib/search/recency";
import { isUnverifiedMatch, scoreHit } from "@/lib/search/relevance";
import type { SensitivityLevel } from "@/lib/search/sensitivity";

/**
 * Ren modul utan Prisma, av samma skäl som `deliverPolicy` och
 * `deliveredMemory`: besluten här ska gå att testa med `node --test`, och
 * databasläsningen bor i rutten (`/api/admin/filter-replay`).
 *
 * ## Hur en morgon återskapas
 *
 * Förenklingarna mot den riktiga leveransen står i `REPLAY_SIMPLIFICATIONS`
 * och skickas med i svaret, så att ingen läser siffrorna som exakta.
 */

// ---------------------------------------------------------------------------
// Indata
// ---------------------------------------------------------------------------

export interface ReplayArticle {
  id: string;
  subjectId: string;
  url: string;
  title: string;
  snippet: string | null;
  publishedAt: Date | null;
  /** `Article.confident` — FÖRE-sidans dom. */
  confident: boolean;
  visibleAt: Date;
  inInbox: boolean;
  judgedAt: Date | null;
}

/** En bevakning, med dagens inställningar. */
export interface ReplayWatch {
  subjectId: string;
  /** Mottagarens stavning: `Company.name`, annars `Watch.label`. */
  companyName: string;
  /**
   * Bevakningens ålder för bakgrundsregeln: `Company.createdAt` under
   * övergången (det är den leveransen läser), annars `Watch.createdAt`.
   */
  createdAt: Date;
  sensitivity: SensitivityLevel;
  matchMode: MatchMode;
}

export interface ReplayDelivery {
  id: string;
  runDate: Date;
  sinceAt: Date;
  coveredUntil: Date;
  sentAt: Date | null;
  /** Annonserna räknas inte om, men en morgon med annonser är aldrig tom. */
  jobAdCount: number;
  /**
   * Falskt för inkörningsmorgnarna före fönstret: de spelas upp bara för att
   * fylla minnet, och räknas inte i svaret.
   */
  counted: boolean;
}

export interface ReplayMutedSource {
  domain: string;
  createdAt: Date;
}

export interface ReplayUserInput {
  email: string;
  watches: readonly ReplayWatch[];
  articles: readonly ReplayArticle[];
  deliveries: readonly ReplayDelivery[];
  mutedSources: readonly ReplayMutedSource[];
}

/** Taken och fönstren, upplösta en gång per anrop. */
export interface ReplayConfig {
  windowDays: number;
  mailMaxAgeDays: number;
  backfillWindowDays: number;
  newsPerCompany: number;
  possiblePerCompany: number;
  backgroundPerCompany: number;
  backgroundPerEmail: number;
  memoryDays: number;
  /** Högsta antal exempel per övergång. */
  examplesPerTransition: number;
}

export function resolveReplayConfig(examplesPerTransition: number): ReplayConfig {
  const windowDays = resolveWindowDays();

  return {
    windowDays,
    mailMaxAgeDays: resolveMailMaxAgeDays(),
    backfillWindowDays: resolveBackfillWindowDays(undefined, windowDays),
    newsPerCompany: resolveNewsPerCompany(),
    possiblePerCompany: resolvePossiblePerCompany(),
    backgroundPerCompany: resolveBackgroundPerCompany(),
    backgroundPerEmail: resolveBackgroundPerEmail(),
    memoryDays: resolveDeliveredMemoryDays(),
    examplesPerTransition,
  };
}

// ---------------------------------------------------------------------------
// Utfall
// ---------------------------------------------------------------------------

/**
 * Ett utfall är `kategori` eller `kategori:skäl`:
 */
export type ReplayOutcome = string;

export function outcomeCategory(outcome: ReplayOutcome): string {
  const colon = outcome.indexOf(":");

  return colon === -1 ? outcome : outcome.slice(0, colon);
}

export function transitionKey(before: ReplayOutcome, after: ReplayOutcome): string {
  return `${outcomeCategory(before)}→${outcomeCategory(after)}`;
}

export interface ReplayExample {
  datum: string;
  bolag: string;
  rubrik: string;
  källa: string | null;
  före: ReplayOutcome;
  orsak: ReplayOutcome;
  /** Rubriken minnet kände igen, för upprepningar. */
  liknade?: string;
}

export interface ReplayTally {
  leveranser: number;
  /** Simulerade morgnar som hade blivit tomma (SKIPPED) med dagens filter. */
  tommaMorgnar: number;
  /** Kandidater som föll på åldersgränserna — "gammal" på båda sidor. */
  gamla: number;
  före: Record<string, number>;
  efter: Record<string, number>;
  /** EFTER-utfall med skäl, t.ex. `avvisad:foreign-market`. */
  perOrsak: Record<string, number>;
  /** Bara de som bytt kategori, t.ex. `nyheter→avvisad`. */
  övergångar: Record<string, number>;
  exempel: Record<string, ReplayExample[]>;
}

export interface UserReplayResult extends ReplayTally {
  "e-post": string;
}

export function emptyTally(): ReplayTally {
  return {
    leveranser: 0,
    tommaMorgnar: 0,
    gamla: 0,
    före: { nyheter: 0, kanske: 0, bakgrund: 0, dold: 0, saknas: 0 },
    efter: {
      nyheter: 0,
      kanske: 0,
      bakgrund: 0,
      dold: 0,
      avvisad: 0,
      upprepning: 0,
    },
    perOrsak: {},
    övergångar: {},
    exempel: {},
  };
}

function bump(record: Record<string, number>, key: string, by = 1): void {
  record[key] = (record[key] ?? 0) + by;
}

/**
 * Lägger ett exempel under övergången och håller taket: de **senaste**
 * exemplen behålls, eftersom morgnarna spelas i tidsordning och det nyaste är
 * det som säger mest om dagens filter.
 */
export function pushExample(
  examples: Record<string, ReplayExample[]>,
  key: string,
  example: ReplayExample,
  cap: number,
): void {
  if (cap <= 0) {
    return;
  }

  const list = examples[key] ?? [];

  list.push(example);

  if (list.length > cap) {
    list.shift();
  }

  examples[key] = list;
}

export function addToTotal(total: ReplayTally, part: ReplayTally): void {
  total.leveranser += part.leveranser;
  total.tommaMorgnar += part.tommaMorgnar;
  total.gamla += part.gamla;

  for (const [key, value] of Object.entries(part.före)) bump(total.före, key, value);
  for (const [key, value] of Object.entries(part.efter)) bump(total.efter, key, value);
  for (const [key, value] of Object.entries(part.perOrsak)) bump(total.perOrsak, key, value);
  for (const [key, value] of Object.entries(part.övergångar)) {
    bump(total.övergångar, key, value);
  }
}

// ---------------------------------------------------------------------------
// Mejlformningen — samma steg som `composeSummary`
// ---------------------------------------------------------------------------

/** En kandidatrad i formningen. `companyName` skrivs om av dedupen över bolag. */
interface ShapeItem {
  id: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
  companyName: string;
  confident: boolean;
}

export interface ShapeGroup {
  companyName: string;
  background: boolean;
  items: readonly Omit<ShapeItem, "companyName">[];
}

export interface ShapedMorning {
  outcomes: Map<string, { outcome: ReplayOutcome; match?: DeliveredMatch }>;
  /** Det som hade minnts om morgonen gått — samma urval som `memoryRows`. */
  memoryRows: Omit<DeliveredRecord, "deliveredAt">[];
  nyheter: number;
  bakgrund: number;
}

function byNewest<T extends { publishedAt: Date | null }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      (b.publishedAt?.getTime() ?? -Infinity) -
      (a.publishedAt?.getTime() ?? -Infinity),
  );
}

/**
 * Formar en morgon ur kandidaterna, som `composeSummary` gör, och säger för
 * varje rad var den hamnade.
 *
 * Kopia av ordningen i `composeSummary`, inte av dess kod: funktionen är inte
 * exporterad, men varje steg är en exporterad byggsten och anropas här med
 * samma argument. Ändras ordningen där ska den ändras här.
 *
 * `delivered` är minnet; tomt för FÖRE-sidan.
 */
export function shapeMorning(
  groups: readonly ShapeGroup[],
  delivered: readonly DeliveredRecord[],
  now: Date,
  config: ReplayConfig,
): ShapedMorning {
  const outcomes: ShapedMorning["outcomes"] = new Map();
  const set = (id: string, outcome: ReplayOutcome, match?: DeliveredMatch) => {
    outcomes.set(id, match ? { outcome, match } : { outcome });
  };

  const freshNews: ShapeItem[] = [];
  const possibleItems: ShapeItem[] = [];
  const backgroundGroups: ShapeItem[][] = [];
  const clusterOthers = new Map<string, ShapeItem[]>();
  const originalCompany = new Map<string, string>();

  for (const group of groups) {
    const all: ShapeItem[] = group.items.map((item) => ({
      ...item,
      companyName: group.companyName,
    }));

    for (const item of all) {
      originalCompany.set(item.id, group.companyName);
    }

    // Rubrikspärren som bälte, som i `composeSummary`.
    const items = all.filter((item) => {
      const blocked =
        matchGeneratedTitle(item.title) !== null ||
        titleIsOnlyCompanyName(item.title, group.companyName);

      if (blocked) {
        set(item.id, "dold:rubrikspärr");
      }

      return !blocked;
    });

    if (group.background) {
      // Bara säkra träffar blir bakgrund, kapade per bolag.
      const confident = items.filter((item) => item.confident);

      for (const item of items) {
        if (!item.confident) {
          set(item.id, "dold:osäker-bakgrund");
        }
      }

      const backgroundClusters = clusterByEvent(confident);

      for (const { lead, others } of backgroundClusters) {
        if (others.length > 0) {
          clusterOthers.set(lead.id, others);
        }

        for (const other of others) {
          set(other.id, "dold:kluster");
        }
      }

      const split = splitFirstRun(
        backgroundClusters.map(({ lead }) => lead),
        now,
        config.backfillWindowDays,
        config.backgroundPerCompany,
      );

      for (const item of split.archived) {
        set(item.id, "dold:tak");
      }

      if (split.background.length > 0) {
        backgroundGroups.push(split.background);
      }

      continue;
    }

    // Leveransminnet: efter ålder, före dedup, klustring och tak.
    const fresh: ShapeItem[] = [];

    for (const item of items) {
      const match =
        delivered.length > 0
          ? findDeliveredMatch(item, delivered, now, config.memoryDays)
          : null;

      if (match) {
        set(item.id, `upprepning:${match.rule}`, match);
      } else {
        fresh.push(item);
      }
    }

    const deduped = dedupeByContent([
      ...byNewest(fresh.filter((item) => item.confident)),
      ...byNewest(fresh.filter((item) => !item.confident)),
    ]);
    const dedupedIds = new Set(deduped.map((item) => item.id));

    for (const item of fresh) {
      if (!dedupedIds.has(item.id)) {
        set(item.id, "dold:dubblett");
      }
    }

    const clustered = clusterByEvent(deduped.filter((item) => item.confident));

    for (const { lead, others } of clustered) {
      if (others.length > 0) {
        clusterOthers.set(lead.id, others);
      }

      for (const other of others) {
        set(other.id, "dold:kluster");
      }
    }

    const { kept, overflow } = capCompanyNews(
      clustered.map(({ lead }) => lead),
      config.newsPerCompany,
    );

    if (overflow > 0) {
      for (const { lead } of clustered.slice(kept.length)) {
        set(lead.id, "dold:tak");
      }
    }

    freshNews.push(...kept);

    const unverified = deduped.filter(
      (item) =>
        !item.confident &&
        isUnverifiedMatch({ title: item.title, snippet: item.snippet }, group.companyName),
    );

    for (const item of unverified) {
      set(item.id, "dold:obekräftad");
    }

    const unverifiedIds = new Set(unverified.map((item) => item.id));
    const possible = byNewest(
      deduped.filter((item) => !item.confident && !unverifiedIds.has(item.id)),
    );

    possibleItems.push(...possible.slice(0, config.possiblePerCompany));

    for (const item of possible.slice(config.possiblePerCompany)) {
      set(item.id, "dold:tak");
    }
  }

  // Dedup över bolagsgränsen. Kopior, eftersom funktionen skriver om
  // `companyName` på raden som står kvar.
  const [news, maybe] = dedupeAcrossCompanies([
    freshNews.map((item) => ({ ...item })),
    possibleItems.map((item) => ({ ...item })),
  ]);
  const keptNews = new Set(news.map((item) => item.id));
  const keptMaybe = new Set(maybe.map((item) => item.id));

  for (const item of freshNews) {
    set(item.id, keptNews.has(item.id) ? "nyheter" : "dold:dubblett");
  }

  for (const item of possibleItems) {
    set(item.id, keptMaybe.has(item.id) ? "kanske" : "dold:dubblett");
  }

  const taken = takeRoundRobin(backgroundGroups, config.backgroundPerEmail);
  const takenIds = new Set(taken.map((item) => item.id));

  for (const group of backgroundGroups) {
    for (const item of group) {
      set(item.id, takenIds.has(item.id) ? "bakgrund" : "dold:tak");
    }
  }

  const memoryRows: ShapedMorning["memoryRows"] = [];
  const remember = (item: ShapeItem) => {
    memoryRows.push({
      companyName: originalCompany.get(item.id) ?? item.companyName,
      title: item.title,
      url: item.url,
    });
  };

  for (const item of news) {
    remember(item);

    for (const other of clusterOthers.get(item.id) ?? []) {
      remember(other);
    }
  }

  for (const item of maybe) remember(item);

  for (const item of taken) {
    remember(item);

    for (const other of clusterOthers.get(item.id) ?? []) {
      remember(other);
    }
  }

  return { outcomes, memoryRows, nyheter: news.length, bakgrund: taken.length };
}


function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

interface Candidate {
  article: ReplayArticle;
  watch: ReplayWatch;
  background: boolean;
}

/**
 * Minnet byggs bara av EFTER-sidan och uppdateras **efter** varje morgon:
 * morgonens egna rader jämförs aldrig mot varandra via minnet — det är
 * dedupens och klustringens sak, precis som i driften.
 */
export function replayUser(
  input: ReplayUserInput,
  config: ReplayConfig,
): UserReplayResult {
  const tally = emptyTally();
  const watchBySubject = new Map(input.watches.map((watch) => [watch.subjectId, watch]));

  const articles = input.articles
    .filter((article) => watchBySubject.has(article.subjectId))
    .sort((a, b) => a.visibleAt.getTime() - b.visibleAt.getTime());

  const deliveries = [...input.deliveries].sort(
    (a, b) => a.coveredUntil.getTime() - b.coveredUntil.getTime(),
  );

  const memory: DeliveredRecord[] = [];

  for (const delivery of deliveries) {
    const now = delivery.coveredUntil;
    const since = delivery.sinceAt.getTime();
    const until = now.getTime();

    const mutedThen = new Set(
      input.mutedSources
        .filter((row) => row.createdAt.getTime() <= until)
        .map((row) => row.domain),
    );
    const mutedLater = new Set(
      input.mutedSources
        .filter((row) => row.createdAt.getTime() > until)
        .map((row) => row.domain),
    );

    const candidates: Candidate[] = [];
    let stale = 0;

    for (const article of articles) {
      const at = article.visibleAt.getTime();

      if (at <= since) continue;
      if (at > until) break;

      // Bedömd före morgonen = inte PENDING när leveransen läste.
      if (article.judgedAt && article.judgedAt.getTime() <= until) continue;
      if (isMutedUrl(article.url, mutedThen)) continue;

      const watch = watchBySubject.get(article.subjectId)!;
      const background = isBackgroundWatch(watch.createdAt, delivery.sinceAt);

      const withinAge = background
        ? isWithinWindow(article, now, config.backfillWindowDays)
        : isWithinWindow(article, now, config.windowDays) &&
          isWithinWindow(article, now, config.mailMaxAgeDays);

      if (!withinAge) {
        stale += 1;
        continue;
      }

      candidates.push({ article, watch, background });
    }

    // --- FÖRE: det som fanns i inkorgen, med lagrad dom, utan minne --------

    const beforeGroups = groupCandidates(
      candidates.filter((candidate) => candidate.article.inInbox),
      (candidate) => candidate.article.confident,
    );
    const before = shapeMorning(beforeGroups, [], now, config);

    // --- EFTER: dagens scoreHit per bevakning, sedan minnet ------------------

    const afterOutcome = new Map<string, ReplayOutcome>();
    const passed: { candidate: Candidate; confident: boolean }[] = [];

    for (const candidate of candidates) {
      const { article, watch } = candidate;
      const hit = {
        title: article.title,
        url: article.url,
        snippet: article.snippet ?? article.title,
        publishedAt: article.publishedAt,
      };
      const result = scoreHit(hit, watch.companyName, watch.sensitivity, watch.matchMode);

      if (!result.ok) {
        afterOutcome.set(article.id, `avvisad:${result.reason}`);
        continue;
      }

      if (isMutedUrl(article.url, mutedLater)) {
        afterOutcome.set(article.id, "avvisad:muted-source");
        continue;
      }

      // Som `composeSummary`: raden finns för att bevakarens nivå släppte
      // igenom den, men säker/osäker avgörs av `deriveConfident`.
      passed.push({ candidate, confident: deriveConfident(article, watch.companyName) });
    }

    const confidentAfter = new Map(
      passed.map(({ candidate, confident }) => [candidate.article.id, confident]),
    );
    const afterGroups = groupCandidates(
      passed.map(({ candidate }) => candidate),
      (candidate) => confidentAfter.get(candidate.article.id) ?? false,
    );
    const after = shapeMorning(afterGroups, memory, now, config);

    for (const [id, { outcome }] of after.outcomes) {
      afterOutcome.set(id, outcome);
    }

    const emptyAfter =
      after.nyheter === 0 && after.bakgrund === 0 && delivery.jobAdCount === 0;

    // --- räkning ------------------------------------------------------------

    if (delivery.counted) {
      tally.leveranser += 1;
      tally.gamla += stale;

      if (emptyAfter) {
        tally.tommaMorgnar += 1;
      }

      for (const { article, watch } of candidates) {
        const beforeOutcome = before.outcomes.get(article.id)?.outcome ?? "saknas";
        const afterValue = afterOutcome.get(article.id) ?? "saknas";
        const afterCategory = outcomeCategory(afterValue);

        bump(tally.före, outcomeCategory(beforeOutcome));
        bump(tally.efter, afterCategory);

        if (afterValue.includes(":")) {
          bump(tally.perOrsak, afterValue);
        }

        if (outcomeCategory(beforeOutcome) === afterCategory) {
          continue;
        }

        const key = transitionKey(beforeOutcome, afterValue);
        const match = after.outcomes.get(article.id)?.match;

        bump(tally.övergångar, key);
        pushExample(
          tally.exempel,
          key,
          {
            datum: isoDay(delivery.runDate),
            bolag: watch.companyName,
            rubrik: article.title,
            källa: sourceDomainOf(article.url),
            före: beforeOutcome,
            orsak: afterValue,
            ...(match ? { liknade: match.record.title } : {}),
          },
          config.examplesPerTransition,
        );
      }
    }

    // --- minnet, först efter morgonen --------------------------------------

    if (!emptyAfter) {
      const deliveredAt = delivery.sentAt ?? delivery.coveredUntil;

      for (const row of after.memoryRows) {
        memory.push({
          ...row,
          companyKey: companyMatchKey(row.companyName),
          deliveredAt,
        });
      }
    }
  }

  return { "e-post": input.email, ...tally };
}

function groupCandidates(
  candidates: readonly Candidate[],
  confident: (candidate: Candidate) => boolean,
): ShapeGroup[] {
  const groups = new Map<string, { group: ShapeGroup; items: ShapeGroup["items"][number][] }>();

  for (const candidate of candidates) {
    const { watch, article } = candidate;
    let entry = groups.get(watch.subjectId);

    if (!entry) {
      const items: ShapeGroup["items"][number][] = [];

      entry = {
        group: { companyName: watch.companyName, background: candidate.background, items },
        items,
      };
      groups.set(watch.subjectId, entry);
    }

    entry.items.push({
      id: article.id,
      title: article.title,
      snippet: article.snippet,
      url: article.url,
      publishedAt: article.publishedAt,
      confident: confident(candidate),
    });
  }

  return [...groups.values()].map((entry) => entry.group);
}

// ---------------------------------------------------------------------------
// Förenklingarna, ordagrant i svaret
// ---------------------------------------------------------------------------

export const REPLAY_SIMPLIFICATIONS: readonly string[] = [
  "Underlaget är Article under mottagarens nuvarande bevakningar (Watch → Subject). Bevakningar som tagits bort sedan morgonen saknas, och NewsItem-rader utan Article (det manuella \"leta nyheter\"-flödet) är inte med.",
  "Bara SENT-leveranser spelas upp. SKIPPED-morgnar (t.ex. bara \"Kanske relevant\") räknas inte, även om dagens filter hade kunnat ge dem innehåll.",
  "FÖRE delar säkra/osäkra på Article.confident (lagrat vid insamlingen, med Subjects namn). Leveransen räknade om deriveConfident på NewsItem med bevakningens stavning och dåtidens kod — oftast samma dom, inte alltid.",
  "Mejlformningen (rubrikspärr, dedup, klustring, tak per bolag, obekräftad-spärren, dedup över bolag, bakgrundstak) körs med dagens kod på båda sidor, så skillnaden mellan FÖRE och EFTER är filtret och minnet — inte äldre versioner av formningen. Den är en återgivning av composeSummary (inte exporterad), inte samma funktion.",
  "EFTER använder bevakningarnas nuvarande känslighetsnivå och matchningsläge, och dagens tystade källor (tystade efter morgonen ger avvisad:muted-source).",
  "Bedömd-status kommer från NewsItem.status/updatedAt (ArticleState som reserv). updatedAt är senaste ändringen, så en rad som bedömdes före morgonen och ändrades igen efteråt räknas som obedömd.",
  "Jobbannonser spelas inte upp. En morgon räknas som tom (SKIPPED, inget minne) bara om den saknar NYHETER och bakgrund och den riktiga leveransen hade noll annonser.",
  "Leveransminnet startar tomt vid inkörningens början (fönstret minus minnesdagarna) och fylls bara av simulerade morgnar. FÖRE har inget minne — det fanns inte före 2026-11-30.",
  "Bakgrundsregeln (ny bevakning) läser Company.createdAt när bevakningen har en Company-rad, annars Watch.createdAt.",
];
