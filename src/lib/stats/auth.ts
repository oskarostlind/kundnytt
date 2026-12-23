import { timingSafeEqual } from "node:crypto";

/**
 * Bearer-kontroll för `/api/stats` (ARCHITECTURE.md §2).
 *
 * Egen hjälpare i stället för `verifyCronSecret`: den godtar också
 * `?secret=` och `x-cron-secret`, och Mission Controls token ska bara kunna
 * skickas i Authorization-huvudet — en hemlighet i en URL hamnar i loggar.
 * `STATS_TOKEN` är separat från `CRON_SECRET` så att portalens nyckel aldrig
 * kan trigga en körning.
 */

let warnedMissing = false;

export function tokensMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Sant bara när `Authorization: Bearer <STATS_TOKEN>` stämmer. Fail closed. */
export function verifyStatsToken(
  request: Request,
  expected: string | undefined = process.env.STATS_TOKEN,
): boolean {
  const token = expected?.trim();
  if (!token) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn("[stats] STATS_TOKEN saknas — /api/stats svarar 401.");
    }
    return false;
  }

  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;

  return tokensMatch(match[1].trim(), token);
}
