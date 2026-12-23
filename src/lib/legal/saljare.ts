/**
 * Vem som säljer, och på vilka skattemässiga villkor.
 *
 * ## Varför den här filen finns
 *
 * Uppgifterna ligger samlade här och inte inskrivna i sidorna, av samma skäl
 * som priserna bor i `billing/plans.ts`: de återges på fem ställen (footern,
 * villkoren, integritetspolicyn, kvittot och den strukturerade datan), och
 * fem kopior av en adress glider isär.
 */

export interface Saljare {
  /** Firmanamnet så som det står registrerat. */
  readonly namn: string;
  readonly orgnr: string | null;
  /**
   * Geografisk adress. Ska vara en riktig postadress — en boxadress duger
   * enligt praxis, en mejladress gör det inte.
   */
  readonly adress: string | null;
  readonly postnummer: string | null;
  readonly ort: string | null;
  readonly land: string;
  /** Momsregistreringsnummer, t.ex. `SE556036079301`. Null när momsfri. */
  readonly momsnummer: string | null;
}

/** Uppgifterna är tomma i den publika versionen av koden. */
export const SALJARE: Saljare = {
  namn: "Oskar Östlind",
  orgnr: null,
  adress: null,
  postnummer: null,
  ort: null,
  land: "Sverige",
  momsnummer: null,
};

/**
 * Är säljaren momsregistrerad?
 *
 * ## Varför det här är en flagga och inte ett antagande
 *
 * Sverige har sedan 2025 en omsättningsgräns på **120 000 kr** under vilken
 * en säljare kan vara undantagen från moms. Under gränsen får moms inte tas
 * ut och får inte anges på kvittot; över gränsen *måste* den tas ut, och 25 %
 * på ett pris som marknadsförts som slutpris tas ur den egna marginalen.
 *
 * Det är alltså inte ett val utan ett tillstånd, och tillståndet ändras en
 * dag mitt i driften. Flaggan finns för att den dagen ska vara en
 * miljövariabel och inte en utplacerad ändring i checkout, villkor och
 * prissida samtidigt.
 *
 * **Att slå på den:** sätt `MOMSREGISTRERAD=true` i Vercel, fyll i
 * `momsnummer` ovan, och sätt `tax_behavior` på priserna i Stripe (se
 * `scripts/stripe-setup.ts`). Checkouten aktiverar då Stripe Tax, som räknar
 * ut 25 % för svenska köpare och omvänd betalningsskyldighet för EU-företag
 * med giltigt VAT-nummer.
 *
 * ## Vad som *inte* är sant om moms
 *
 * Köparens typ avgör inte momsen inom Sverige. Ett svenskt aktiebolag och en
 * svensk privatperson betalar båda 25 %. Skillnaden mellan företag och
 * privatperson uppstår först vid försäljning till ett **annat EU-land**, där
 * ett giltigt VAT-nummer flyttar skattskyldigheten till köparen. Den
 * bedömningen kräver validering mot VIES och görs av Stripe Tax — inte av en
 * kryssruta i vår kassa.
 */
export const MOMSREGISTRERAD =
  process.env.MOMSREGISTRERAD?.trim().toLowerCase() === "true";

/**
 * Vad som ska stå intill priset.
 *
 * Prisinformationslagen kräver att priset mot konsument visas som det
 * slutliga beloppet. Är säljaren momsfri *är* 119 kr slutpriset, och då vore
 * "exkl. moms" direkt vilseledande. Är säljaren momsregistrerad måste det
 * framgå vad som ingår.
 */
export function momsbesked(): string {
  return MOMSREGISTRERAD
    ? "Priserna anges inklusive moms."
    : "Priserna är slutpriser. Ingen moms tillkommer — verksamheten omfattas av undantaget för beskattningsbara personer med liten omsättning.";
}

/** Kort variant för prislappar och kassan. */
export function momsetikett(): string {
  return MOMSREGISTRERAD ? "inkl. moms" : "ingen moms tillkommer";
}

/**
 * Säljarens uppgifter som en läsbar rad, med bara det som faktiskt är ifyllt.
 *
 * Returnerar `null` när ingenting utöver namnet finns. Anropsställena kan då
 * välja att inte rendera rubriken alls i stället för en rad som bara säger
 * ett namn — det senare ser ut som fullständig information och är det inte.
 */
export function saljarradenEllerNull(): string | null {
  const delar = [
    SALJARE.orgnr ? `org.nr ${SALJARE.orgnr}` : null,
    SALJARE.adress,
    [SALJARE.postnummer, SALJARE.ort].filter(Boolean).join(" ") || null,
    SALJARE.momsnummer ? `momsreg.nr ${SALJARE.momsnummer}` : null,
  ].filter((del): del is string => Boolean(del));

  return delar.length > 0 ? `${SALJARE.namn}, ${delar.join(", ")}` : null;
}

/**
 * Sant när allt som lagen kräver är ifyllt.
 *
 * Används av `npm run juridik:kontroll` för att kunna svara på frågan "får
 * jag ta betalt än?" utan att någon behöver läsa den här filen.
 */
export function saljaruppgifterKompletta(): boolean {
  return Boolean(
    SALJARE.orgnr &&
      SALJARE.adress &&
      SALJARE.postnummer &&
      SALJARE.ort &&
      (!MOMSREGISTRERAD || SALJARE.momsnummer),
  );
}
