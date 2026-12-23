/**
 * Vad rapporterna säger, skilt från frågan som hämtar dem.
 *
 * Sammanställningen är ren och testbar av samma skäl som `deliverPolicy`:
 * tröskeln för när något "är ett mönster" är ett omdöme, och ett omdöme som
 * bara existerar inuti en JSX-fil är ett omdöme ingen kan granska.
 *
 * **Vyn föreslår, den beslutar aldrig.** Ingen funktion här ändrar en regel i
 * `relevance.ts` — förslagen är text jag läser innan jag skriver koden för
 * hand. Skälet: med tre rapporter som automatisk gräns
 * räcker en irriterad användare för att göra Norran osynlig för hela
 * kundstocken, och den skadan syns inte som ett fel utan som tystnad.
 */

import type { ReportReasonValue } from "@/lib/news/reportPolicy";

export interface ReportRow {
  reason: ReportReasonValue;
  sourceDomain: string | null;
  subjectKey: string | null;
  companyName: string;
  articleTitle: string;
  articleUrl: string;
  note: string | null;
  userId: string;
  createdAt: Date;
  reviewedAt: Date | null;
}

export interface DomainDigest {
  /** Null-domänen samlas under den här etiketten i vyn. */
  domain: string;
  total: number;
  /** Antal per anledning, bara de som förekommer. */
  byReason: { reason: ReportReasonValue; count: number }[];
  /** Hur många olika konton. Det tal som skiljer ett mönster från en åsikt. */
  distinctUsers: number;
  /** Hur många olika bolag. Skiljer "namnet" från "domänen". */
  distinctSubjects: number;
  /** Rapporter som ännu inte markerats hanterade. */
  unreviewed: number;
  latestAt: Date;
  /** De senaste fritexterna, nyast först. Kapade i vyn. */
  notes: { note: string; companyName: string; createdAt: Date }[];
  /** Vad jag bör titta på. Ren text, ingen automatik. */
  suggestion: string;
}

export const UNKNOWN_DOMAIN_LABEL = "(okänd källa)";

/**
 * Trösklarna. Låga med flit — vyn ska visa mönster medan de fortfarande är
 * små, eftersom det är tidigt jag har råd att ändra filtret.
 *
 * `MIN_USERS` är den som gör arbetet. Ett konto som rapporterar samma domän
 * fem gånger har en åsikt; två konton som rapporterar den två gånger var har
 * hittat något.
 */
const MIN_REPORTS = 3;
const MIN_USERS = 2;

function dominantReason(
  byReason: { reason: ReportReasonValue; count: number }[],
): ReportReasonValue {
  return byReason.reduce((best, current) =>
    current.count > best.count ? current : best,
  ).reason;
}

/**
 * Förslaget för en domän.
 *
 * Ordningen är avsiktlig: det första villkoret som slår är det som skrivs ut,
 * och de är sorterade efter hur nära åtgärden ligger. En kandidat för
 * `BLOCKED_DOMAINS` är en rad kod; "namnmatchningen" är en eftermiddag.
 */
export function suggestAction(
  digest: Omit<DomainDigest, "suggestion">,
): string {
  const { domain, total, distinctUsers, distinctSubjects, byReason } = digest;
  const dominant = dominantReason(byReason);
  const brett = total >= MIN_REPORTS && distinctUsers >= MIN_USERS;

  if (domain === UNKNOWN_DOMAIN_LABEL) {
    return (
      "Adressen gick inte att tolka till en värd. Titta på länkarna själva — " +
      "det är oftast Google News krypterade artikel-ID som inte kunde avkodas."
    );
  }

  if (dominant === "SPAM_SOURCE" && brett) {
    return `Kandidat för BLOCKED_DOMAINS i relevance.ts (${total} rapporter, ${distinctUsers} konton).`;
  }

  if (dominant === "BROKEN_LINK" && brett) {
    return (
      "Betalvägg eller död sajt. Kandidat för BLOCKED_DOMAINS — en länk " +
      "mottagaren inte kan öppna är ingen nyhet, hur relevant den än är."
    );
  }

  if (dominant === "WRONG_COMPANY" && distinctSubjects >= 2) {
    return (
      "Namnmatchningen, inte domänen — samma sajt ger fel bolag för flera " +
      "bevakningar. Jämför mentionsOnlyAsSurname och looksLikeForeignMarketReport."
    );
  }

  if (dominant === "WRONG_COMPANY") {
    return (
      "Ett enskilt bolag. Troligen bevakningens namn snarare än filtret — " +
      "kolla significantNameTokens för just det namnet innan du rör en regel."
    );
  }

  if (dominant === "OLD_NEWS") {
    return (
      "Datumtolkningen eller en kurssida som sätter dagens datum varje dygn. " +
      "Jämför QUOTE_PAGE_PATTERNS och recency.ts."
    );
  }

  if (dominant === "NOT_RELEVANT" && brett) {
    return (
      "Rätt bolag, fel innehåll. Det här är känslighetsnivåernas område — " +
      "kolla om SIGNAL_STEMS_ANYWHERE saknar orden i rubrikerna nedan."
    );
  }

  return `För tidigt att dra slutsatser (${total} rapporter, ${distinctUsers} konton). Läs fritexterna.`;
}

/** Nyast först, och inom samma domän räknas det senaste som mest angeläget. */
export function summarizeReports(rows: readonly ReportRow[]): DomainDigest[] {
  const groups = new Map<string, ReportRow[]>();

  for (const row of rows) {
    const key = row.sourceDomain ?? UNKNOWN_DOMAIN_LABEL;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const digests: DomainDigest[] = [];

  for (const [domain, list] of groups) {
    const counts = new Map<ReportReasonValue, number>();
    const users = new Set<string>();
    // Bolag utan tolkbar nyckel räknas på sitt namn i stället för att alla
    // falla ihop till "null" — annars såg tio olika bolag ut som ett.
    const subjects = new Set<string>();

    for (const row of list) {
      counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
      users.add(row.userId);
      subjects.add(row.subjectKey ?? row.companyName.toLowerCase());
    }

    const byReason = [...counts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);

    const base = {
      domain,
      total: list.length,
      byReason,
      distinctUsers: users.size,
      distinctSubjects: subjects.size,
      unreviewed: list.filter((row) => row.reviewedAt === null).length,
      latestAt: list.reduce(
        (latest, row) => (row.createdAt > latest ? row.createdAt : latest),
        list[0].createdAt,
      ),
      notes: list
        .filter((row): row is ReportRow & { note: string } => row.note !== null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((row) => ({
          note: row.note,
          companyName: row.companyName,
          createdAt: row.createdAt,
        })),
    };

    digests.push({ ...base, suggestion: suggestAction(base) });
  }

  // Ohanterade först, sedan volym, sedan datum. Ordningen är arbetsordningen:
  // en domän jag redan tittat på ska inte ligga överst bara för att den är
  // vanlig.
  return digests.sort((a, b) => {
    if ((b.unreviewed > 0 ? 1 : 0) !== (a.unreviewed > 0 ? 1 : 0)) {
      return (b.unreviewed > 0 ? 1 : 0) - (a.unreviewed > 0 ? 1 : 0);
    }

    if (b.total !== a.total) {
      return b.total - a.total;
    }

    return b.latestAt.getTime() - a.latestAt.getTime();
  });
}
