import { deriveConfident } from "@/lib/backfill/backfillPolicy";
import { groupDuplicateNews } from "@/lib/news/groupDuplicates";
import { resolveNewsSource, sourceLabelFor } from "@/lib/news/newsSource";
import { isMutedUrl } from "@/lib/news/reportPolicy";
import { classifyNewsSignals } from "@/lib/signals/classify";

/**
 * Startsidans nyhetslista — "Senaste nyheter".
 *
 * Bara nyheter: säkra träffar (`deriveConfident`, samma dom som mejlet och
 * bolagssidan), dubbletter ihopslagna med `groupDuplicateNews`. Osäkra
 * träffar, avvisade poster och tystade källor visas inte. Rekrytering och
 * upphandlingar står i signalkorten ovanför listan (`lib/signals`) och
 * upprepas inte här. En nyhet om varsel eller konkurs står både i
 * varningskortet och här, med varningsetikett — samma som översikten och
 * inkorgen gjorde före omgörningen: kortet säger *vilka* bolag, listan
 * säger *vad* som hänt.
 *
 * Ren modul utan IO — databasfrågan bor i `queries.ts`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export type FeedKind = "nyhet" | "varning";

export interface FeedSource {
  url: string;
  /** Publicisten (se `resolveNewsSource`), eller null när den är okänd. */
  label: string | null;
  date: Date | null;
}

export interface FeedRow {
  key: string;
  kind: FeedKind;
  companyId: string;
  companyName: string;
  headline: string;
  /** Publicisten, aldrig en aggregator som news.google.com. */
  source: string | null;
  date: Date | null;
  /** Originalartikeln. */
  url: string;
  /** Samma nyhet från andra källor ("+ N källor till"). */
  otherSources: FeedSource[];
  /** När raden sparades hos oss — avgör om den hittades nyss. */
  foundAt: Date | null;
}

export interface FeedNewsInput {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
  createdAt: Date;
  /** Avvisade poster ska redan vara bortfiltrerade — men tål att finnas. */
  rejected?: boolean;
}

export interface BuildFeedInput {
  news: readonly FeedNewsInput[];
  mutedDomains: ReadonlySet<string>;
  now: Date;
  windowDays: number;
  limit: number;
  /**
   * Rader som sparats efter den här tidpunkten tas med även om de
   * publicerades före fönstret. Används direkt efter att bolag lagts till:
   * "Här är det senaste vi hittade" ska visa det som hittades, även när det
   * senaste om ett litet bolag är från i våras.
   */
  includeFoundSince?: Date | null;
}

function dateOf(item: { publishedAt: Date | null; createdAt: Date }): Date {
  return item.publishedAt ?? item.createdAt;
}

export function buildFeed(input: BuildFeedInput): FeedRow[] {
  const since = input.now.getTime() - input.windowDays * DAY_MS;
  const foundSince = input.includeFoundSince?.getTime() ?? null;
  const inWindow = (date: Date, foundAt?: Date) =>
    date.getTime() >= since ||
    (foundSince !== null && foundAt !== undefined && foundAt.getTime() >= foundSince);

  const confident = input.news.filter(
    (item) =>
      !item.rejected &&
      inWindow(dateOf(item), item.createdAt) &&
      !isMutedUrl(item.url, input.mutedDomains) &&
      deriveConfident(item, item.companyName),
  );

  const newsRows: FeedRow[] = groupDuplicateNews(confident).map(
    ({ lead, others }) => {
      const members = [lead, ...others];
      const kris = members.some((member) =>
        classifyNewsSignals(member.title, member.snippet).includes("kris"),
      );

      const display = resolveNewsSource(lead);

      return {
        key: `nyhet-${lead.id}`,
        kind: kris ? "varning" : "nyhet",
        companyId: lead.companyId,
        companyName: lead.companyName,
        headline: display.headline,
        source: display.source,
        // Gruppens senaste publicering, så att en nyhet som just plockats upp
        // av ännu en källa inte sjunker under äldre rader.
        date: new Date(
          Math.max(...members.map((member) => dateOf(member).getTime())),
        ),
        url: lead.url,
        otherSources: others.map((other) => ({
          url: other.url,
          label: sourceLabelFor(other),
          date: other.publishedAt ?? other.createdAt,
        })),
        foundAt: new Date(
          Math.max(...members.map((member) => member.createdAt.getTime())),
        ),
      };
    },
  );

  return newsRows
    .sort((a, b) => {
      const diff = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);

      return diff !== 0 ? diff : a.key.localeCompare(b.key);
    })
    .slice(0, input.limit);
}
