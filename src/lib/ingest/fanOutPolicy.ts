import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { DEFAULT_MATCH_MODE, type MatchMode } from "@/lib/search/matchMode";
import {
  filterAndRankHits,
  type RelevanceDecision,
  type ScoredHit,
} from "@/lib/search/relevance";
import {
  SENSITIVITY_LEVELS,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";
import type { SearchHit } from "@/lib/search/types";

/**
 * Dubbelskrivningens beslut: vad som blir `Article`-rader under bolaget, och
 * vad som blir `NewsItem`-rader hos var och en som bevakar det.
 *
 * Övergångsregel medan kö-arkitekturen införs. Dashboarden läser
 * fortfarande `NewsItem`, så varje ny artikel måste också landa där — per
 * användare, med användarens egen filternivå, precis som om dagens sökning hade
 * hittat den. När gränssnittet växlats till `Article` (steg D färdigt fullt ut)
 * tas fan-outen bort och bara `planArticleRows` blir kvar.
 *
 * Ren modul utan Prisma, av samma skäl som `backfillPolicy`: besluten här är
 * de som kan gå fel tyst — fel nivå för fel användare syns inte i någon logg,
 * bara som en artikel som saknas i någons mejl.
 */

/** En bevakares `Company`-rad, som fan-outen ser den. */
export interface FanOutTarget {
  companyId: string;
  /** Användarens egen stavning — det är den filtret matchar namn mot idag. */
  companyName: string;
  /** Effektiv nivå: bolagets egen, annars kontots förval. Redan upplöst. */
  sensitivity: SensitivityLevel;
  /** Bolagets egen matchningsbredd. Inget kontoförval att ärva, se `matchMode.ts`. */
  matchMode: MatchMode;
}

/**
 * Den bredaste nivån vinner. Nivåerna är strikt växande — allt som STRICT
 * behåller behåller också BALANCED, och allt BALANCED behåller behåller OPEN
 * — så den bredaste bevakarens urval är unionen av allas.
 */
export function widestSensitivity(
  levels: readonly SensitivityLevel[],
): SensitivityLevel {
  let widest: SensitivityLevel = SENSITIVITY_LEVELS[0];

  for (const level of levels) {
    if (SENSITIVITY_LEVELS.indexOf(level) > SENSITIVITY_LEVELS.indexOf(widest)) {
      widest = level;
    }
  }

  return widest;
}

/**
 * `BRED` vinner över `SKARPT`, av samma skäl som `widestSensitivity`: den
 * delade `Article`-raden får inte tystas för en bevakare som uttryckligen
 * bett om allt bara för att en annan bevakare av samma bolag valt `SKARPT`.
 */
export function widestMatchMode(
  modes: readonly MatchMode[],
): MatchMode {
  if (modes.length === 0) {
    return DEFAULT_MATCH_MODE;
  }

  return modes.some((mode) => mode === "BRED") ? "BRED" : "SKARPT";
}

export interface PlannedArticleRow {
  url: string;
  title: string;
  snippet: string;
  publishedAt: Date | null;
  confident: boolean;
}

/**
 * Vilka träffar som blir `Article`-rader under bolaget.
 *
 * Filtrerat på den bredaste nivån bland bevakarna: artikeln är gemensam, och
 * att spara vid den snävaste hade tystat den för användaren som uttryckligen
 * bett om allt. De hårda spärrarna — kurssidor, spärrade domäner, likanamnade
 * utländska bolag — gäller på alla nivåer och sållar därmed även här.
 *
 * `confident` härleds med `deriveConfident`, exakt som backfillen gjorde för
 * arkivet: bedömningen är per bolag, inte per bevakare, och lagras en gång.
 */
export interface PlannedArticles {
  rows: PlannedArticleRow[];
  rejected: RelevanceDecision["rejected"];
}

export function planArticleRows(
  hits: SearchHit[],
  subjectDisplayName: string,
  levels: readonly SensitivityLevel[],
  matchModes: readonly MatchMode[] = [],
): PlannedArticles {
  const { kept, rejected } = filterAndRankHits(
    hits,
    subjectDisplayName,
    widestSensitivity(levels),
    widestMatchMode(matchModes),
  );

  const rows = kept.map((hit) => ({
    url: hit.url,
    title: hit.title,
    snippet: hit.snippet,
    publishedAt: hit.publishedAt,
    confident: deriveConfident(
      {
        title: hit.title,
        snippet: hit.snippet,
        url: hit.url,
        publishedAt: hit.publishedAt,
      },
      subjectDisplayName,
    ),
  }));

  return { rows, rejected };
}

export interface FanOutPlan {
  companyId: string;
  kept: ScoredHit[];
}

/**
 * En sökning, en dom per bevakare.
 */
export function planNewsFanOut(
  hits: SearchHit[],
  targets: readonly FanOutTarget[],
): FanOutPlan[] {
  return targets.map((target) => ({
    companyId: target.companyId,
    kept: filterAndRankHits(
      hits,
      target.companyName,
      target.sensitivity,
      target.matchMode,
    ).kept,
  }));
}
