/**
 * Svenska organisationsnummer.
 *
 * Egen modul därför att numret här inte är en etikett utan en **nyckel**: det
 * är enda skälet till att vi vågar påstå att en upphandling gäller kundens
 * bolag. En felmatchning skickar ett mejl om att kundens kund vunnit ett
 * kontrakt de aldrig lagt anbud på, och det felet upptäcks av kunden, inte av
 * oss. Därför valideras numret innan det får bli en sökfråga.
 *
 * ## Varför två format, inte ett
 *
 * | fråga                          | träffar |
 * | ------------------------------ | ------- |
 * | `winner-identifier="556541-5097"` | 11   |
 * | `winner-identifier="5565415097"`  | 8    |
 *
 * Samma bolag, olika svar. Frågar vi bara ett format tappar vi tyst en tredjedel
 * av kontrakten — och tyst bortfall ser ut som att bolaget inte vunnit något.
 */

/** Organisationsnumret som tio siffror, utan bindestreck eller sekelprefix. */
export type NormalizedOrgNumber = string & { readonly __brand: unique symbol };

/**
 * Plockar ut de tio siffrorna, eller `null` om strängen inte kan vara ett
 * svenskt organisationsnummer.
 *
 * Accepterar bindestreck och det sekelprefix (`16`) som förekommer i register,
 * eftersom båda är samma nummer skrivet på olika sätt. Allt annat avvisas —
 * ett nummer vi inte förstår ska inte bli en gissning.
 */
export function normalizeOrgNumber(raw: string | null | undefined): NormalizedOrgNumber | null {
  if (!raw) {
    return null;
  }

  const digits = raw.replace(/\D/g, "");
  const withoutCenturyPrefix =
    digits.length === 12 && digits.startsWith("16") ? digits.slice(2) : digits;

  if (withoutCenturyPrefix.length !== 10) {
    return null;
  }

  if (!hasValidChecksum(withoutCenturyPrefix)) {
    return null;
  }

  return withoutCenturyPrefix as NormalizedOrgNumber;
}

/**
 * Luhn-kontroll, samma som Skatteverket använder.
 *
 * Kontrollsiffran fångar inte allt, men den fångar det vanligaste felet i den
 * här kedjan: en siffra som fallit bort eller kastats om på vägen från en
 * jobbannons. Ett sådant nummer skulle annars bli en sökfråga som antingen ger
 * noll träffar (ofarligt) eller **fel bolags** träffar (inte ofarligt).
 */
function hasValidChecksum(digits: string): boolean {
  let sum = 0;

  for (let i = 0; i < 10; i += 1) {
    const digit = digits.charCodeAt(i) - 48;

    if (digit < 0 || digit > 9) {
      return false;
    }

    // Varannan siffra dubbleras, med start på den första.
    const value = i % 2 === 0 ? digit * 2 : digit;
    sum += value > 9 ? value - 9 : value;
  }

  return sum % 10 === 0;
}

/**
 * Skrivsättet med bindestreck, `556541-5097`.
 */
export function formatOrgNumber(orgNumber: NormalizedOrgNumber): string {
  return `${orgNumber.slice(0, 6)}-${orgNumber.slice(6)}`;
}

/**
 * De skrivsätt en sökning måste pröva för att inte tappa träffar.
 *
 * Ordningen är inte godtycklig: bindestrecksvarianten gav flest träffar i
 * mätningen och står därför först, så att den som läser en trunkerad logg ser
 * den viktigaste frågan.
 */
export function orgNumberQueryVariants(orgNumber: NormalizedOrgNumber): string[] {
  return [formatOrgNumber(orgNumber), orgNumber];
}

/**
 * Jämför två organisationsnummer oavsett skrivsätt.
 *
 * Används för att avgöra om *vårt* bolag står bland vinnarna på en notis, där
 * TED kan ha skrivit numren i vilket format som helst — även olika format på
 * samma notis.
 */
export function isSameOrgNumber(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizeOrgNumber(a);
  const right = normalizeOrgNumber(b);

  return left !== null && right !== null && left === right;
}
