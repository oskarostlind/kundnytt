/**
 * Tidsfönstren för morgonmejlet.
 *
 * Två frågor som är lätta att blanda ihop, och som har olika svar:
 *
 * Att i stället filtrera på "publicerad sedan förra körningen" vore sämre än
 * dedupliceringen: sökmotorernas flöden är inte kronologiska, publicister
 * backdaterar, och indexeringen släpar. Artikeln från i tisdags dyker upp i
 * flödet på fredag och skulle då sorteras bort som gammal — trots att ingen
 * sett den.
 *
 * Fönstren gäller **bara vad som mejlas**. Allt sparas fortfarande: dels för
 * att dashboardens historik är värdefull i sig, dels för att dedupliceringen
 * bygger på att artikeln finns lagrad. Filtrerade vi bort den före sparandet
 * skulle den upptäckas på nytt varje morgon och filtreras bort på nytt, i all
 * evighet.
 */

const DEFAULT_WINDOW_DAYS = 90;
const DEFAULT_MAIL_MAX_AGE_DAYS = 21;
const DEFAULT_BACKFILL_WINDOW_DAYS = 180;
const DEFAULT_BACKGROUND_PER_COMPANY = 3;
const DEFAULT_BACKGROUND_PER_EMAIL = 30;
const DEFAULT_POSSIBLE_PER_COMPANY = 2;
const DEFAULT_NEWS_PER_COMPANY = 2;

const MS_PER_DAY = 86_400_000;

function resolvePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);

  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

/**
 * Det löpande fönstret: hur gammal en artikel får vara för att mejlas som
 * nyhet på ett bolag vi redan bevakar.
 *
 * Generöst satt med flit. Cron-jobbet kan ha uteblivit — Vercel Hobby ger inga
 * garantier — publicister backdaterar, och indexeringen släpar. En
 * missad nyhet väger tyngre än en gammal.
 */
export function resolveWindowDays(
  raw: string | undefined = process.env.NEWS_WINDOW_DAYS,
): number {
  return resolvePositiveInt(raw, DEFAULT_WINDOW_DAYS);
}

/**
 * Hur gammal en artikel får vara för att stå under **NYHETER** i ett löpande
 * morgonmejl.
 *
 * ## Varför 21 och inte 14
 *
 * `AGE_LABEL_THRESHOLD_DAYS` i `articlePresentation.ts` är 14: där går gränsen
 * för när mejlet skriver ut åldern i klartext. Vore taket här också 14 skulle
 * etiketten aldrig kunna renderas för en löpande nyhet, och regeln som skrevs
 * för att vara ärlig om åldern hade tystats av regeln som skrevs för att
 * gallra på den.
 *
 * Gapet är alltså avsiktligt och betyder: 14–21 dagar gammal → mejlas, men med
 * åldern utskriven. Äldre än så → dashboarden. Etiketten behåller sitt jobb
 * även på bakgrundsposter, som har ett eget och mycket bredare fönster.
 *
 * Gäller **bara löpande bevakningar**. Första körningen på ett bolag är
 * historik med flit — se `splitFirstRun` — och där är en artikel från i mars
 * själva poängen.
 */
export function resolveMailMaxAgeDays(
  raw: string | undefined = process.env.NEWS_MAIL_MAX_AGE_DAYS,
): number {
  return resolvePositiveInt(raw, DEFAULT_MAIL_MAX_AGE_DAYS);
}

/**
 * Fönstret för ett bolags **första** körning.
 *
 * Aldrig kortare än det löpande fönstret. En konfiguration där första
 * körningen ser mindre än en vanlig morgon är alltid ett misstag, och att
 * tvinga upp värdet är billigare än att låta någon undra var artiklarna tog
 * vägen.
 */
export function resolveBackfillWindowDays(
  raw: string | undefined = process.env.NEWS_BACKFILL_WINDOW_DAYS,
  windowDays: number = resolveWindowDays(),
): number {
  return Math.max(
    resolvePositiveInt(raw, DEFAULT_BACKFILL_WINDOW_DAYS),
    windowDays,
  );
}

/** Tak per bolag i ett bakgrundsmejl. */
export function resolveBackgroundPerCompany(
  raw: string | undefined = process.env.NEWS_BACKGROUND_PER_COMPANY,
): number {
  return resolvePositiveInt(raw, DEFAULT_BACKGROUND_PER_COMPANY);
}

/**
 * Tak per mejl för bakgrundsposter.
 */
export function resolveBackgroundPerEmail(
  raw: string | undefined = process.env.NEWS_BACKGROUND_PER_EMAIL,
): number {
  return resolvePositiveInt(raw, DEFAULT_BACKGROUND_PER_EMAIL);
}

/**
 * Tak per bolag för "Kanske relevant" i ett löpande morgonmejl.
 *
 * Två och inte noll, därför att avvägningen täckning före precision står fast:
 * en osäker träff är inte skräp, den är obedömd. Taket flyttar inte bort
 * någonting — allt ligger kvar i dashboarden, och mejlet säger rakt ut hur
 * mycket som inte fick plats.
 *
 * Taket gäller per bolag och inte per mejl med flit. Ett tak per mejl hade
 * gjort att det bullrigaste bolaget åt upp utrymmet för alla andra, vilket är
 * exakt det problem som skulle lösas.
 */
export function resolvePossiblePerCompany(
  raw: string | undefined = process.env.NEWS_POSSIBLE_PER_COMPANY,
): number {
  return resolvePositiveInt(raw, DEFAULT_POSSIBLE_PER_COMPANY);
}

/**
 * Tak för säkra NYHETER-rader per bolag och utskick — se
 * `DEFAULT_NEWS_PER_COMPANY` för mätningen bakom. Samma form som taket för
 * "Kanske relevant": per bolag och inte per mejl, så att det bullrigaste
 * bolaget inte äter utrymmet för alla andra.
 */
export function resolveNewsPerCompany(
  raw: string | undefined = process.env.NEWS_MAX_PER_COMPANY,
): number {
  return resolvePositiveInt(raw, DEFAULT_NEWS_PER_COMPANY);
}

export interface DatedItem {
  publishedAt: Date | null;
}

/**
 * Artiklar utan publiceringsdatum släpps igenom.
 *
 * Ett saknat datum betyder att källan inte angav något, inte att artikeln är
 * gammal. Att tysta dem vore att välja precision framför täckning, vilket är
 * fel väg enligt principen täckning före precision.
 */
export function isWithinWindow(
  item: DatedItem,
  now: Date,
  windowDays: number,
): boolean {
  if (!item.publishedAt) {
    return true;
  }

  const ageMs = now.getTime() - item.publishedAt.getTime();

  // Negativ ålder = framtida datum. Förekommer när en publicist sätter fel
  // tidszon; det är inte skäl att undanhålla artikeln.
  return ageMs <= windowDays * MS_PER_DAY;
}

/**
 * Är artikeln värd att spara alls?
 *
 * Bakfyllnadsfönstret (180 dygn) är det **vidaste** fönster någon konsument
 * använder: den löpande morgonen tittar 21 dygn bakåt, första körningens
 * bakgrundsposter 180. En artikel som är äldre än så kan alltså aldrig nå ett
 * mejl, oavsett väg — den kan bara ligga i dashboarden och se ut som en nyhet
 * den inte är.
 *
 * **Regeln rör inte "Bakgrund på nya bolag".** Det är samma fönster som
 * `splitFirstRun` redan använder som sin horisont, så allt den funktionen kan
 * mejla sparas fortfarande — se `resolveBackfillWindowDays`. Det som faller
 * bort är bara det som ingen väg någonsin kunde visa.
 *
 * Datumlösa artiklar sparas, som överallt annars: ett saknat datum betyder att
 * källan inte angav något, inte att artikeln är gammal.
 */
export function isWithinBackfillWindow(
  item: DatedItem,
  now: Date = new Date(),
  backfillWindowDays: number = resolveBackfillWindowDays(),
): boolean {
  return isWithinWindow(item, now, backfillWindowDays);
}

export interface RecencySplit<T> {
  /** Inom fönstret — får mejlas. */
  fresh: T[];
  /** Utanför fönstret — sparas men mejlas inte. */
  archived: T[];
}

export function splitByRecency<T extends DatedItem>(
  items: T[],
  now: Date = new Date(),
  windowDays: number = resolveWindowDays(),
): RecencySplit<T> {
  const fresh: T[] = [];
  const archived: T[] = [];

  for (const item of items) {
    if (isWithinWindow(item, now, windowDays)) {
      fresh.push(item);
    } else {
      archived.push(item);
    }
  }

  return { fresh, archived };
}

export interface MailAgeSplit<T> {
  /** Färsk nog att stå under NYHETER. */
  current: T[];
  /** Inom fönstret, men för gammal för att kallas ny. Bara dashboarden. */
  stale: T[];
}

/**
 * Delar poster som redan passerat fönstret i "får kallas ny" och "för gammal".
 */
export function splitByMailAge<T extends DatedItem>(
  items: T[],
  now: Date = new Date(),
  maxAgeDays: number = resolveMailMaxAgeDays(),
): MailAgeSplit<T> {
  const current: T[] = [];
  const stale: T[] = [];

  for (const item of items) {
    if (isWithinWindow(item, now, maxAgeDays)) {
      current.push(item);
    } else {
      stale.push(item);
    }
  }

  return { current, stale };
}

export interface FirstRunSplit<T> {
  /** Får mejlas, märkt som bakgrund. */
  background: T[];
  /** Sparat men inte mejlat — för gammalt, eller över bolagets tak. */
  archived: T[];
}

/**
 * Första körningen på ett bolag: allt som hittas är bakgrund.
 *
 * Även det som ligger inom det löpande fönstret. En artikel från förra veckan
 * är inte "dagens nyhet" när bolaget lades till i går — den är lika mycket
 * historia som den från i mars, och att blanda in den bland de färska
 * artiklarna vore att påstå något som inte stämmer.
 *
 * Nyast först, sedan taket. Ordningen är hela poängen: träffar taket ska det
 * vara de äldsta som faller bort.
 */
export function splitFirstRun<T extends DatedItem>(
  items: T[],
  now: Date = new Date(),
  backfillWindowDays: number = resolveBackfillWindowDays(),
  perCompanyCap: number = resolveBackgroundPerCompany(),
): FirstRunSplit<T> {
  const withinWindow: T[] = [];
  const archived: T[] = [];

  for (const item of items) {
    if (isWithinWindow(item, now, backfillWindowDays)) {
      withinWindow.push(item);
    } else {
      archived.push(item);
    }
  }

  // Datumlösa poster sist. De släpps igenom fönstret av princip (se
  // `isWithinWindow`), men när det råder platsbrist ska en post med känt datum
  // gå före en där vi inte vet något.
  const byNewest = [...withinWindow].sort((a, b) => {
    const left = a.publishedAt?.getTime() ?? -Infinity;
    const right = b.publishedAt?.getTime() ?? -Infinity;

    return right - left;
  });

  return {
    background: byNewest.slice(0, perCompanyCap),
    archived: [...archived, ...byNewest.slice(perCompanyCap)],
  };
}

/**
 * Fördelar mejlets bakgrundsbudget mellan bolagen, ett varv i taget.
 *
 * Turordning och inte "först till kvarn": med 110 nya bolag och ett tak på 30
 * hade den enkla vägen gett tio bolag tre poster var och hundra bolag noll.
 * Ett varv i taget ger i stället trettio bolag en post var, vilket är den
 * fördelning en account manager har nytta av — bredden säger vilka kunder som
 * rör på sig, djupet kan hämtas i dashboarden.
 *
 * Ordningen inom varje grupp bevaras, så bolagets nyaste post är den som
 * kommer med när budgeten bara räcker till en.
 */
export function takeRoundRobin<T>(groups: readonly T[][], cap: number): T[] {
  if (cap <= 0) {
    return [];
  }

  const taken: T[] = [];
  const longest = groups.reduce((max, group) => Math.max(max, group.length), 0);

  for (let round = 0; round < longest; round += 1) {
    for (const group of groups) {
      if (round >= group.length) {
        continue;
      }

      taken.push(group[round]);

      if (taken.length === cap) {
        return taken;
      }
    }
  }

  return taken;
}
