/**
 * "3 tim sedan" i stället för en datumstämpel.
 *
 * Trappan är grov med flit: under en timme är "nyss" sannare än "43 min
 * sedan" för ett nyhetsflöde som fylls på en gång per natt, och över ett år
 * är exaktheten poänglös.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatRelativeSv(
  date: Date | null,
  now: Date = new Date(),
): string {
  if (!date) {
    return "okänt datum";
  }

  const diff = now.getTime() - date.getTime();

  // Klockskev mellan källa och server kan ge små negativa värden; en artikel
  // "om 3 minuter" är alltid fel besked.
  if (diff < HOUR_MS) {
    return "nyss";
  }

  if (diff < DAY_MS) {
    const hours = Math.floor(diff / HOUR_MS);

    return hours === 1 ? "1 tim sedan" : `${hours} tim sedan`;
  }

  if (diff < 2 * DAY_MS) {
    return "i går";
  }

  if (diff < 14 * DAY_MS) {
    return `${Math.floor(diff / DAY_MS)} dagar sedan`;
  }

  if (diff < 60 * DAY_MS) {
    return `${Math.floor(diff / (7 * DAY_MS))} v sedan`;
  }

  if (diff < 365 * DAY_MS) {
    return `${Math.floor(diff / (30 * DAY_MS))} mån sedan`;
  }

  const years = Math.floor(diff / (365 * DAY_MS));

  return years === 1 ? "1 år sedan" : `${years} år sedan`;
}
