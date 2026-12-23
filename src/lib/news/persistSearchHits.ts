import { NewsItemStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { isWithinBackfillWindow } from "@/lib/search/recency";
import type { SearchHit } from "@/lib/search/types";

export interface PersistedNewsItemRow {
  id: string;
  title: string;
  snippet: string | null;
  url: string;
  publishedAt: Date | null;
}

export interface PersistSearchHitsResult {
  created: number;
  skipped: number;
  createdItems: PersistedNewsItemRow[];
}

export async function persistSearchHitsAsPending(
  companyId: string,
  hits: SearchHit[],
): Promise<PersistSearchHitsResult> {
  if (hits.length === 0) {
    return { created: 0, skipped: 0, createdItems: [] };
  }

  // Arkivspärren. Träffar äldre än bakfyllnadsfönstret sparas inte alls: de
  // kan aldrig nå ett mejl (se `isWithinBackfillWindow`) och skulle bara ligga
  // i bolagets flöde och se ut som nyheter. Filtret sitter här, i den enda
  // väg som skriver `NewsItem`, så att nattvågen, den manuella sökningen och
  // upptäcktskörningen får samma regel utan att var och en behöver minnas den.
  const fresh = hits.filter((hit) => isWithinBackfillWindow(hit));

  if (fresh.length === 0) {
    return { created: 0, skipped: hits.length, createdItems: [] };
  }

  const urls = fresh.map((hit) => hit.url);

  // Dedupliceringen är avgränsad till bolaget. Samma artikel kan mycket väl
  // vara en nyhet för två olika bevakningar — en artikel om ett förvärv rör
  // både köparen och den köpta — och ska då sparas för båda.
  const existing = await prisma.newsItem.findMany({
    where: { companyId, url: { in: urls } },
    select: { url: true },
  });
  const existingUrls = new Set(existing.map((item) => item.url));
  const newHits = fresh.filter((hit) => !existingUrls.has(hit.url));

  if (newHits.length === 0) {
    return { created: 0, skipped: hits.length, createdItems: [] };
  }

  await prisma.newsItem.createMany({
    data: newHits.map((hit) => ({
      companyId,
      title: hit.title,
      snippet: hit.snippet,
      url: hit.url,
      publishedAt: hit.publishedAt,
      status: NewsItemStatus.PENDING,
    })),
  });

  const createdItems = await prisma.newsItem.findMany({
    where: {
      companyId,
      url: { in: newHits.map((hit) => hit.url) },
    },
    select: {
      id: true,
      title: true,
      snippet: true,
      url: true,
      publishedAt: true,
    },
  });

  return {
    created: createdItems.length,
    skipped: hits.length - createdItems.length,
    createdItems,
  };
}
