/**
 * Gränsdragningen för inloggningens tak — utan databasberoende.
 *
 * Skild från `loginRateLimit.ts` med flit. Testet avslöjade problemet: så
 * länge policyn låg i samma modul som Prisma-klienten gick den inte att köra
 * utan `DATABASE_URL`, och en regel som bara kan provas mot en riktig databas
 * blir i praktiken oprovad.
 *
 * ## Två tak, inte ett
 *
 * Modulen hette länge "tak för inloggningsmejl" och räknade allt i en hög.
 * Det gav två fel som båda är värre än det taket skyddade mot:
 *
 * 1. **Utelåsning på begäran.** Lösenordsinloggning delade tak med
 *    mejlutskicken: fem försök per adress och timme. Den som känner till en
 *    kunds mejladress kunde alltså låsa ute hen i en timme genom att gissa
 *    fel fem gånger — och kunden fick beskedet "fel adress eller lösenord",
 *    vilket är både osant och omöjligt att felsöka.
 * 2. **Ett globalt tak som skalar fel.** Hundra i timmen *totalt* räknade in
 *    varje lyckad inloggning. Vid femton kunder som loggar in på morgonen är
 *    det inget problem; vid hundra är det ett driftstopp som ser ut som en
 *    attack.
 *
 * Nu finns två separata regelverk, och de skyddar mot olika saker:
 *
 * - `MEJL` — skyddar **tredje part och mejlkvoten**. Ett utskick går till en
 *   adress som inte bett om något, så taket måste vara snålt.
 * - `LOSENORD` — skyddar mot **gissning**. Kostar oss ingenting per försök,
 *   så taket kan vara generösare. Det avgörande är i stället att bara
 *   *misslyckade* försök räknas, och att räkningen nollställs när någon
 *   lyckas: den som till slut kommer ihåg sitt lösenord ska aldrig mötas av
 *   en låst dörr.
 */

export interface RateLimitPolicy {
  /** Tak per adress inom fönstret. */
  readonly maxPerIdentifier: number;
  /** Tak för hela tjänsten inom fönstret. */
  readonly maxGlobal: number;
}

/**
 * Utskick av verifierings-, återställnings- och registreringsmejl.
 *
 * Fem per adress räcker för den som stavar fel eller inte hittar mejlet.
 * Hundra totalt skyddar kvoten mot den som roterar adresser för att komma
 * runt taket per adress.
 */
export const MEJL_POLICY: RateLimitPolicy = {
  maxPerIdentifier: 5,
  maxGlobal: 100,
};

/**
 * Misslyckade lösenordsförsök.
 *
 * Tio per adress och timme: gott om marginal för en människa som provar sina
 * tre vanliga lösenord, och långt under vad som gör gissning meningsfull.
 * scrypt-hashen kostar dessutom ~100 ms per försök, vilket i sig är ett tak.
 *
 * Det globala taket är högt med flit. Det finns bara för att en distribuerad
 * gissningsattack mot många konton samtidigt ska gå att se och stoppa — inte
 * för att begränsa vanlig trafik. Ett globalt tak som riktiga kunder kan slå
 * i är ett självförvållat driftstopp.
 */
export const LOSENORD_POLICY: RateLimitPolicy = {
  maxPerIdentifier: 10,
  maxGlobal: 2_000,
};

/**
 * Gissning av verifieringskoden.
 *
 * Åtta per adress och timme: gott om marginal för den som fumlar med sex
 * siffror avskrivna för hand, långt under vad som gör gissning meningsfullt
 * mot en miljon möjliga koder — och koden hinner ändå gå ut (15 minuter, se
 * `EMAIL_VERIFICATION_TTL_MS`) långt innan taket ens är i närheten av att
 * spela roll. Globalt tak av samma skäl som `LOSENORD_POLICY`: högt, och bara
 * till för att se en spridd attack mot många konton samtidigt.
 */
export const KOD_POLICY: RateLimitPolicy = {
  maxPerIdentifier: 8,
  maxGlobal: 3_000,
};

export const WINDOW_MS = 60 * 60 * 1000;

export type RateLimitVerdict =
  | { allowed: true }
  /**
   * Taket per adress. För mejlvägen ska anroparen visa **samma kvitto som vid
   * framgång** — annars blir svaret ett sätt att ta reda på vilka adresser
   * som har konto.
   */
  | { allowed: false; reason: "per-identifier" }
  /** Taket för hela tjänsten. Ett driftläge, inte något användaren gjort. */
  | { allowed: false; reason: "global" };

export interface RateLimitDeps {
  countForIdentifier: (identifier: string, since: Date) => Promise<number>;
  countGlobal: (since: Date) => Promise<number>;
}

/**
 * Ren funktion, så att gränsdragningen går att testa utan databas. Den kan
 * inte verifieras skarpt — ett tak som slår till är per definition något man
 * inte vill utlösa i produktion.
 */
export async function evaluateRateLimit(
  identifier: string,
  now: Date,
  deps: RateLimitDeps,
  policy: RateLimitPolicy = MEJL_POLICY,
): Promise<RateLimitVerdict> {
  const since = new Date(now.getTime() - WINDOW_MS);

  // Globalt först: är tjänsten under attack spelar det ingen roll vilken
  // adress just den här begäran gäller.
  const global = await deps.countGlobal(since);

  if (global >= policy.maxGlobal) {
    return { allowed: false, reason: "global" };
  }

  const forIdentifier = await deps.countForIdentifier(identifier, since);

  if (forIdentifier >= policy.maxPerIdentifier) {
    return { allowed: false, reason: "per-identifier" };
  }

  return { allowed: true };
}

/**
 * Gamla namnet, kvar så att befintliga tester och anropsställen fortsätter
 * fungera. Betyder numera uttryckligen mejlvägen.
 */
export const evaluateLoginRateLimit = evaluateRateLimit;

/**
 * Normaliseras innan den räknas, annars kringgås taket med versaler.
 */
export function normalizeIdentifier(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Nyckeln misslyckade lösenordsförsök räknas under.
 *
 * **Ett prefix i stället för en kolumn.** Alternativet var ett `kind`-fält på
 * `LoginAttempt`, vilket hade krävt en migration. Migrationer körs av bygget
 * mot produktionsdatabasen, och en säkerhetsfix som måste ut i dag
 * ska inte behöva den risken. Prefixet är dessutom omöjligt att förväxla med
 * en riktig adress: `@` kan inte förekomma före `:` i en mejladress.
 */
export function losenordsNyckel(email: string): string {
  return `pw:${normalizeIdentifier(email)}`;
}

/**
 * Nyckeln felaktiga kodförsök räknas under. Samma resonemang och samma
 * begränsning som `losenordsNyckel`: ett prefix i `LoginAttempt`, inte en ny
 * tabell eller kolumn — se den funktionens kommentar.
 */
export function kodNyckel(email: string): string {
  return `code:${normalizeIdentifier(email)}`;
}
