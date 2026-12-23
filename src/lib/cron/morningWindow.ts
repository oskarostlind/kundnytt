/**
 * Vilken av dagens cron-körningar som faktiskt är morgonen.
 *
 * Därför står schemat på båda timmarna (`0 5,6 * * *` i vercel.json) och koden
 * avgör vilken som är rätt just idag. Den felaktiga returnerar innan något
 * arbete hunnit börja, så den kostar ingenting mätbart.
 */

export const MORGONTIMME = 7;

const TIDSZON = "Europe/Stockholm";

/**
 * `hourCycle: "h23"` och inte `hour12: false`: den senare ger "24" i stället
 * för "0" vid midnatt i flera lokaler, vilket är precis den sortens detalj som
 * bara syns en timme om dygnet.
 */
function formatteraTimme(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: TIDSZON,
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
}

/**
 * Timmen i Stockholm, eller `null` om körtidsmiljön saknar tidszonsdata.
 *
 * Null och inte ett kastat fel, därför att anroparen ska kunna välja att köra
 * ändå. En körning för mycket är en tyst no-op; en körning för lite är en
 * utebliven morgon.
 */
export function stockholmTimme(now: Date): number | null {
  try {
    const parsed = Number(formatteraTimme(now));

    return Number.isInteger(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Timmen efter morgonen: reservförsöket, se modulens inledning. */
export const RESERVTIMME = MORGONTIMME + 1;

export interface MorgonfonsterBeslut {
  /** Dagens morgonkörning. */
  run: boolean;
  /**
   * Reservförsöket timmen efter. Aldrig sant samtidigt som `run`, och aldrig
   * när timmen är okänd — då kör `run` redan.
   */
  reserve: boolean;
  stockholmHour: number | null;
}

/**
 * Ska den här cron-invokationen göra jobbet?
 *
 * Faller åt rätt håll när något är okänt: kan timmen inte avgöras körs jobbet.
 * Då blir följden att båda invokationerna kör, och den andra hittar ingenting
 * nytt eftersom dedupliceringen är permanent och URL-baserad — alltså ett
 * extra varv utan mejl, inte ett dubbelt mejl.
 */
export function beslutaMorgonfonster(
  now: Date,
  targetHour: number = MORGONTIMME,
): MorgonfonsterBeslut {
  const hour = stockholmTimme(now);
  const run = hour === null || hour === targetHour;

  return {
    run,
    reserve: !run && hour === targetHour + 1,
    stockholmHour: hour,
  };
}
