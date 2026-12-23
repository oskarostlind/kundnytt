import { prisma } from "@/lib/prisma";
import type { OutcomeBackfillRepo, BackfillScope } from "@/lib/procurement/outcomeBackfill";
import { publishedSinceFor } from "@/lib/procurement/outcomeBackfill";

/**
 * Databasdelen av omklassningen, delad mellan API-rutten och adminknappen.
 *
 * Två villkor i varje läsning, och båda är skydd:
 *
 *  - `createdAt < mailableSince`: bara rader från före spärren, alltså rader
 *    morgonmejlet aldrig skickar. Omklassningen kan därmed aldrig göra något
 *    mejlbart. Nyare rader utan utfall klassas av nattens berikning.
 *  - `publishedAt >= since` (utom vid "all"): bara de senaste månaderna, så
 *    att en körning går att begränsa till det som spelar roll inför samtal.
 *
 * Skrivningen sätter bara `outcome`, och bara där det fortfarande är NULL —
 * att klicka igen gör ingenting med redan klassade rader.
 */
export function prismaOutcomeBackfillRepo(options: {
  mailableSince: Date | null;
  scope: BackfillScope;
  now: Date;
}): OutcomeBackfillRepo & { countPending(): Promise<number> } {
  const publishedSince = publishedSinceFor(options.scope, options.now);
  const where = {
    outcome: null,
    ...(options.mailableSince ? { createdAt: { lt: options.mailableSince } } : {}),
    ...(publishedSince ? { publishedAt: { gte: publishedSince } } : {}),
  };

  return {
    async listPending(limit, after) {
      const rows = await prisma.procurementNotice.findMany({
        where: { ...where, ...(after ? { id: { gt: after } } : {}) },
        select: {
          id: true,
          publicationNumber: true,
          company: { select: { profile: { select: { orgNumber: true } } } },
        },
        orderBy: { id: "asc" },
        take: limit,
      });

      return rows.map((row) => ({
        id: row.id,
        publicationNumber: row.publicationNumber,
        orgNumber: row.company.profile?.orgNumber ?? null,
      }));
    },
    async setOutcome(id, outcome) {
      const updated = await prisma.procurementNotice.updateMany({
        where: { id, outcome: null },
        data: { outcome },
      });

      return updated.count;
    },
    countPending() {
      return prisma.procurementNotice.count({ where });
    },
  };
}
