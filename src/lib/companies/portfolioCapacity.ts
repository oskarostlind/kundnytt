/**
 * Kapacitetsbeskedet, skilt från databasfrågan som räknar fram det.
 *
 * Uppdelningen är gjord för att texten ska gå att testa. `portfolioLimit.ts`
 * importerar Prisma-klienten, och en modul som gör det går inte att ladda i en
 * testkörning utan databas — så länge formuleringen låg där gick den inte att
 * verifiera alls. Formuleringen är dessutom det enda användaren möter när hen
 * slår i taket, alltså precis den del som förtjänar ett test.
 */

export interface PortfolioCapacity {
  /** Vad körningen hinner med totalt, för alla användare tillsammans. */
  limit: number;
  /** Användarens egna bolag. */
  used: number;
  /** Andras bolag, som tar av samma budget. */
  usedByOthers: number;
  /** Vad användaren faktiskt kan lägga till nu — minsta av plan och kapacitet. */
  remaining: number;
  /**
   * Planens tak för det här kontot: 50 för Start, 200 för Proffs, 0 utan
   * aktiv prenumeration. `Infinity` för admin-kontot, som bara begränsas av
   * den delade kapaciteten. Under en aktiv provperiod är taket
   * provperiodens (samma som Start).
   */
  planLimit: number;
  /**
   * Varifrån rättigheten kommer: en betald plan, den kortfria provperioden,
   * ett team, gratis premium (`comp`, satt från adminpanelen), admin-kontot,
   * eller ingenting. Frivilligt för bakåtkompatibilitet — saknas fältet
   * formuleras texterna som för en plan.
   */
  access?: "admin" | "plan" | "trial" | "team" | "comp" | "none";
  /**
   * I ett team: hela teamets bevakade bolag, som är det som räknas mot
   * potten. `used` förblir användarens egna.
   */
  teamCompaniesUsed?: number;
}

/**
 * Formulerad som en mening en användare kan agera på, inte som ett felnummer.
 * Den som slår i taket har oftast just laddat upp en fil och behöver veta vad
 * som gick fel och vad som går att göra åt det.
 *
 * Fyra texter, eftersom orsakerna kräver olika handling: saknas prenumeration
 * är svaret en plan; är planen full är svaret att gallra eller uppgradera; är
 * den delade kapaciteten full finns inget kontot självt kan göra — och då är
 * det oärligt att föreslå det, eftersom användaren upptäcker det först efter
 * att ha följt rådet.
 */
export function describePortfolioLimit(capacity: PortfolioCapacity): string {
  if (capacity.planLimit <= 0) {
    if (capacity.access === "team") {
      return (
        "Teamets betalning behöver ses över innan fler bolag kan läggas " +
        "till — kontakta teamets ägare. Ingenting är raderat."
      );
    }

    if (capacity.access === "none") {
      return (
        "Din provperiod eller prenumeration har löpt ut — bevakningen är " +
        "pausad men ingenting är raderat. Välj en plan på prissidan så " +
        "återupptas den."
      );
    }

    return (
      "Att bevaka bolag kräver en prenumeration. Välj en plan på prissidan så är " +
      "du igång på en minut."
    );
  }

  // Teamets pott räknas mot hela teamets bolag, inte bara användarens egna.
  if (
    capacity.access === "team" &&
    Number.isFinite(capacity.planLimit) &&
    (capacity.teamCompaniesUsed ?? capacity.used) >= capacity.planLimit
  ) {
    return (
      `Teamets pott rymmer ${capacity.planLimit} bolag och ni bevakar redan ` +
      `${capacity.teamCompaniesUsed ?? capacity.used} tillsammans. Ta bort ` +
      `några bolag, eller be teamets ägare köpa fler platser.`
    );
  }

  if (
    Number.isFinite(capacity.planLimit) &&
    capacity.used >= capacity.planLimit
  ) {
    if (capacity.access === "trial") {
      return (
        `Provperioden rymmer ${capacity.planLimit} bolag och du bevakar ` +
        `redan ${capacity.used}. Ta bort några bolag, eller teckna en ` +
        `plan på prissidan för att fortsätta med fler.`
      );
    }

    // Gratis premium har inget att uppgradera till på prissidan — kontot
    // betalar inte, och att skicka det till kassan vore att be någon köpa
    // det den nyss blivit lovad. Rätt väg är att höra av sig.
    if (capacity.access === "comp") {
      return (
        `Din gratis premium rymmer ${capacity.planLimit} bolag och du ` +
        `bevakar redan ${capacity.used}. Ta bort några bolag, eller ` +
        `hör av dig så ser vi över nivån.`
      );
    }

    return (
      `Din plan rymmer ${capacity.planLimit} bolag och du bevakar redan ` +
      `${capacity.used}. Ta bort några bolag, eller uppgradera till en ` +
      `större plan på prissidan.`
    );
  }

  const total = capacity.used + capacity.usedByOthers;

  if (capacity.usedByOthers > capacity.used) {
    return (
      `Morgonkörningen hinner med ${capacity.limit} bolag totalt och ` +
      `${total} bevakas redan. Tjänsten är full — hör av dig så höjer vi ` +
      `kapaciteten.`
    );
  }

  // Ingen miljövariabel i användartext: DISCOVERY_CONCURRENCY är drift, inte
  // något en kund kan agera på.
  return (
    `Morgonkörningen hinner med ${capacity.limit} bolag och du bevakar redan ` +
    `${capacity.used}. Hör av dig så höjer vi kapaciteten.`
  );
}
