import { prisma } from "@/lib/prisma";

export interface MutedSourceRow {
  domain: string;
  createdAt: Date;
}

/**
 * Källorna användaren valt bort, som en `Set` att slå i.
 *
 * De flesta konton har inga tystade källor alls, och en tom `Set` gör
 * `isMutedUrl` till en direkt retur. Den vanliga vägen kostar därför en
 * indexslagning och ingenting mer.
 */
export async function getMutedDomains(
  userId: string,
): Promise<ReadonlySet<string>> {
  const rows = await prisma.mutedSource.findMany({
    where: { userId },
    select: { domain: true },
  });

  return new Set(rows.map((row) => row.domain));
}

/** Listan som den visas på kontosidan — nyast tystad först. */
export async function getMutedSources(
  userId: string,
): Promise<MutedSourceRow[]> {
  return prisma.mutedSource.findMany({
    where: { userId },
    select: { domain: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}
