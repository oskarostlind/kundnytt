/**
 * Vad en rapport betyder, skilt från databasfrågorna som sparar den.
 *
 * Samma uppdelning som `deliverPolicy` och `ingestPolicy`, och av samma skäl:
 * besluten här — vilka anledningar som får erbjuda en tystad källa, vilken
 * domän en adress egentligen pekar på, hur lång en fritext får vara — är
 * testbara utan databas, och de är precis de beslut som annars hade legat
 * utspridda i en serverfunktion där ingen ser dem.
 */

export const REPORT_REASONS = [
  "WRONG_COMPANY",
  "NOT_RELEVANT",
  "OLD_NEWS",
  "BROKEN_LINK",
  "SPAM_SOURCE",
  "OTHER",
] as const;

export type ReportReasonValue = (typeof REPORT_REASONS)[number];

export interface ReportReasonCopy {
  /** Knapptexten. Skriven ur användarens synvinkel, inte filtrets. */
  label: string;
  /** Raden under, som avgränsar mot grannalternativet. */
  hint: string;
}

/**
 * Texterna, och de är en del av datakvaliteten och inte pynt.
 *
 * "Fel bolag" och "Inte relevant" är den enda gräns som spelar roll för vad
 * rapporten kan bli — den första pekar på namnmatchningen, den andra på
 * känslighetsnivåerna, och de leder till helt olika kod. Om texterna inte gör
 * skillnaden uppenbar blir bägge högarna blandade och ingen av dem går att
 * agera på.
 */
export const REPORT_REASON_COPY: Record<ReportReasonValue, ReportReasonCopy> = {
  WRONG_COMPANY: {
    label: "Fel bolag",
    hint: "Artikeln handlar om ett annat bolag med liknande namn.",
  },
  NOT_RELEVANT: {
    label: "Inte relevant",
    hint: "Rätt bolag, men inget jag vill bli väckt av.",
  },
  OLD_NEWS: {
    label: "Gammal nyhet",
    hint: "Artikeln är gammal fast den visas som färsk.",
  },
  BROKEN_LINK: {
    label: "Trasig länk",
    hint: "Länken går inte att läsa — död sida eller betalvägg.",
  },
  SPAM_SOURCE: {
    label: "Skräpkälla",
    hint: "Sajten publicerar inte riktiga nyheter.",
  },
  OTHER: {
    label: "Annat",
    hint: "Något annat är fel. Skriv gärna vad.",
  },
};

/**
 * Anledningar där det är meningsfullt att erbjuda "dölj allt från den här
 * källan för mig".
 *
 * `NOT_RELEVANT` och `OLD_NEWS` står medvetet utanför. Att en artikel var
 * ointressant säger ingenting om sajten — Norran skriver både om ett varsel
 * hos din största kund och om en hundutställning, och att tysta Norran för att
 * hundutställningen kom fram är att kasta nyheten med bruset. `OLD_NEWS` är på
 * samma sätt ett fel i datumtolkningen, inte hos publicisten.
 */
const MUTE_OFFERING_REASONS: ReadonlySet<ReportReasonValue> = new Set([
  "WRONG_COMPANY",
  "BROKEN_LINK",
  "SPAM_SOURCE",
]);

/**
 * Domäner som aldrig får erbjudas som tystbara.
 *
 * `news.google.com` är inte en källa utan en adress vi hamnat på när Googles
 * krypterade artikel-ID inte gick att avkoda (se `resolveGoogleNewsUrl`).
 * Bakom den ligger varje svensk tidning, så att tysta den vore att tysta hela
 * flödet — och användaren som klickade i rutan skulle inte ha någon möjlighet
 * att förstå varför nyheterna tog slut.
 */
const NEVER_MUTABLE_DOMAINS: readonly string[] = [
  "news.google.com",
  "bing.com",
  "www.bing.com",
];

/** Värden utan www, gemener. Null när adressen inte går att tolka. */
export function sourceDomainOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isMutableDomain(domain: string | null): domain is string {
  if (!domain) {
    return false;
  }

  return !NEVER_MUTABLE_DOMAINS.includes(domain);
}

/**
 * Ska panelen erbjuda kryssrutan för den här kombinationen?
 *
 * Två villkor, och båda måste hålla: anledningen ska peka på källan, och
 * källan ska vara en riktig sajt. Ett erbjudande som inte går att uppfylla är
 * värre än inget erbjudande — användaren kryssar i det och tror att något
 * hänt.
 */
export function offersMute(
  reason: ReportReasonValue,
  domain: string | null,
): boolean {
  return MUTE_OFFERING_REASONS.has(reason) && isMutableDomain(domain);
}

export function isReportReason(value: unknown): value is ReportReasonValue {
  return (
    typeof value === "string" &&
    (REPORT_REASONS as readonly string[]).includes(value)
  );
}

/**
 * Fritexten som den ska lagras.
 *
 * Tomt blir null och inte tom sträng: adminvyn frågar "finns det något att
 * läsa här", och `""` svarar ja på den frågan varje gång.
 *
 * Taket på 1000 tecken är inte ett integritetsskydd utan ett vettighetstak —
 * fältet är en textruta i ett formulär, och ett formulär som accepterar
 * obegränsad text accepterar också en inklistrad bok.
 */
export const NOTE_MAX_LENGTH = 1000;

export function normalizeNote(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed.length === 0 ? null : trimmed.slice(0, NOTE_MAX_LENGTH);
}

/**
 * Är adressen tystad för den här användaren?
 *
 * **Suffixmatchning, inte likhet.** Den som tystar `norran.se` menar tidningen
 * och inte värdnamnet: samma redaktion publicerar under `www.norran.se`,
 * `sport.norran.se` och vad de nu hittar på härnäst, och en användare som
 * fortsätter få träffar från en källa de tystat drar rimligen slutsatsen att
 * funktionen är trasig.
 *
 * Riktningen är enkelriktad med flit. Att tysta `sport.norran.se` tystar inte
 * `norran.se` — det smalare valet ska gå att göra utan att svepa med resten.
 */
export function isMutedUrl(
  url: string,
  mutedDomains: ReadonlySet<string>,
): boolean {
  if (mutedDomains.size === 0) {
    return false;
  }

  const host = sourceDomainOf(url);

  if (!host) {
    return false;
  }

  if (mutedDomains.has(host)) {
    return true;
  }

  for (const muted of mutedDomains) {
    if (host.endsWith(`.${muted}`)) {
      return true;
    }
  }

  return false;
}
