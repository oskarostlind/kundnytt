/**
 * Bolagsnamn som de ska läsas, inte som registret lagrar dem.
 *
 * SCB:s företagsregister svarar med versaler: "NORCON NORDIC AKTIEBOLAG".
 * Rakt av i en kandidatlista skriker varje rad lika högt, och versalgator
 * saknar ordbild — det är just ordbilden man skummar efter när nio namne-
 * bolag ska skiljas åt. Här sänks skiftläget för *visningen*.
 *
 * Organisationsnumret rörs aldrig. Det är numret valet sparar, och det som
 * förorenar alla efterföljande hämtningar om det blir fel; namnet är bara
 * det människan känner igen raden på.
 */

const VERSALORD = new Set([
  "AB",
  "HB",
  "KB",
  "EK",
  "IT",
  "VVS",
  "VA",
  "HVB",
  "AS",
  "A/S",
  "OY",
  "BV",
  "NV",
  "SA",
  "SL",
  "SP",
  "LLC",
  "LTD",
  "PLC",
  "INC",
  "II",
  "III",
  "IV",
]);

/** Kortformer med eget skiftläge. */
const SARSKILDA = new Map([
  ["GMBH", "GmbH"],
  ["AB:S", "AB:s"],
  ["PUBL", "publ"],
  ["(PUBL)", "(publ)"],
]);

/** Småord som inte inleder ett namn skrivs gement. */
const BINDEORD = new Set([
  "och",
  "i",
  "för",
  "av",
  "med",
  "på",
  "till",
  "the",
  "of",
  "de",
  "du",
]);

/**
 * Ger namnet ett läsbart skiftläge — eller lämnar det ifred.
 */
export function formatCompanyName(raw: string): string {
  const namn = raw.trim().replace(/\s+/gu, " ");

  // Finns en enda gemen bokstav är namnet redan skrivet av någon som menade
  // något med det. Då är vår gissning garanterat sämre.
  if (namn === "" || /\p{Ll}/u.test(namn)) {
    return namn;
  }

  let ordning = 0;

  return namn
    .split(" ")
    .map((ord) => formatOrd(ord, ordning++))
    .join(" ");
}

function formatOrd(ord: string, index: number): string {
  const sarskilt = SARSKILDA.get(ord);

  if (sarskilt !== undefined) {
    return sarskilt;
  }

  if (VERSALORD.has(ord)) {
    return ord;
  }

  // Siffror, bindestreck och tecken saknar skiftläge — lämna dem som de är.
  if (!/\p{L}/u.test(ord)) {
    return ord;
  }

  const gement = ord.toLocaleLowerCase("sv");

  if (index > 0 && BINDEORD.has(gement)) {
    return gement;
  }

  return gement.replace(
    /(^|[-/'’.&(])(\p{L})/gu,
    (_, fore: string, bokstav: string) => fore + bokstav.toLocaleUpperCase("sv"),
  );
}
