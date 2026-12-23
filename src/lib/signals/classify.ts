/**
 * Signalklassningen — nattens nyheter sorterade efter vad en säljare gör
 * med dem. Poängen med varje kategori är densamma: ett skäl att höra av sig
 * till kundbolaget just nu.
 *
 * Ren modul utan IO, så att reglerna går att testa med en tabell.
 */

export type SignalKey =
  | "rekryterar"
  | "upphandling"
  | "order"
  | "ledning"
  | "agarbyte"
  | "expansion"
  | "emission"
  | "tillvaxt"
  | "kris";

export interface SignalDefinition {
  key: SignalKey;
  title: string;
  /** En rad under rubriken som säger vad gruppen betyder för samtalet. */
  description: string;
  /** Varningssignal — visas avskilt och nedtonat, inte bland köpsignalerna. */
  warning?: boolean;
}

/** Ordningen är visningsordningen: köpsignaler först, varningar sist. */
export const SIGNAL_DEFINITIONS: SignalDefinition[] = [
  {
    key: "rekryterar",
    title: "Rekryterar nu",
    description: "Aktiva annonser på Platsbanken — verksamheten växer.",
  },
  {
    key: "upphandling",
    title: "Upphandlingar",
    description: "Avgjorda offentliga upphandlingar där bolaget lämnat anbud — vunna och förlorade.",
  },
  {
    key: "order",
    title: "Ny order eller stort avtal",
    description: "Kontrakt och affärer — pengar och projekt på väg in.",
  },
  {
    key: "ledning",
    title: "Nytt i ledningen",
    description: "Ny vd eller chef — ny person att bygga relation med.",
  },
  {
    key: "agarbyte",
    title: "Förvärv och ägarbyte",
    description: "Uppköp, fusioner och nya ägare — avtal kan omprövas.",
  },
  {
    key: "expansion",
    title: "Expanderar",
    description: "Investeringar, nya orter, kontor och etableringar.",
  },
  {
    key: "emission",
    title: "Nyemission och kapital",
    description: "Nytt kapital i bolaget — budget för att handla upp.",
  },
  {
    key: "tillvaxt",
    title: "Tillväxt och utmärkelser",
    description: "Gaseller, rekordår och priser — ett skäl att gratulera.",
  },
  {
    key: "kris",
    title: "Konkurs och rekonstruktion",
    description: "Obestånd, varsel och nedläggningar — bevaka exponeringen.",
    warning: true,
  },
];

/**
 * Mönstren matchas mot gemener av rubrik + ingress. `rekryterar` saknas med
 * flit: den signalen kommer ur Platsbankens annonser, inte ur nyhetstext —
 * annonsen är ett verifierat faktum medan en rubrik med "rekryterar" lika
 * gärna handlar om någon annan.
 */
const PATTERNS: Record<Exclude<SignalKey, "rekryterar">, RegExp> = {
  upphandling:
    /upphandling|tilldelningsbeslut|ramavtal|(vinner|vunnit|vann)\s.{0,30}upphandling/,
  order:
    /(vinner|vunnit|vann)\s+(kontrakt|order|avtal|affär)|stororder|miljonorder|miljardorder|rekordorder|(tecknar|tecknat|ingår)\s+(avtal|kontrakt)|order värd|avtal värt|storaffär/,
  // "utses/utsedd till" bara följt av en roll — utan avgränsningen slukade
  // mönstret även "utses till Gasellföretag", som är en tillväxtsignal.
  ledning:
    /ny vd|ny vice vd|blir vd|som ny vd|tillträder|(utses|utsedd) till (vd|tf |ny |chef|koncernchef|ordförande)|efterträder|avgår|lämnar vd-posten|vd lämnar|ny (ekonomichef|finanschef|försäljningschef|marknadschef|platschef|fabrikschef|hr-chef|teknisk chef|operativ chef|hållbarhetschef|inköpschef)|ny styrelseordförande|ledningsgrupp(en)? (förstärks|utökas|förändras)|generationsskifte/,
  agarbyte:
    /förvärv|köper upp|köps upp av|uppköp|säljs till|såld till|(ny|nya) ägare|ägarbyte|ägarskifte|fusion(erar|eras)?|går samman|slås samman|avyttrar|avyttrat|blir en del av|majoritetspost|tar över (bolaget|verksamheten|företaget|aktierna)/,
  expansion:
    /investerar|miljoninvestering|miljardinvestering|expanderar|expansion|bygger (nytt|ny|ut)|ny (fabrik|anläggning|produktionslinje|terminal|butik)|nya lokaler|större lokaler|etablerar|etablering|öppnar (nytt|ny|kontor|butik)|nytt kontor|ny ort|flyttar (in i|till större)|utökar (kapacitet|produktion|verksamhet)|dubblar (kapacitet|produktion)/,
  emission:
    /nyemission|företrädesemission|riktad emission|kapitalanskaffning|kapitaltillskott|kapitalrunda|tar in .{0,25}(miljoner|miljarder|kapital)|riskkapital|investeringsrunda|finansieringsrunda|såddrunda|serie [ab]-runda|reser kapital/,
  tillvaxt:
    /gasell|rekordår|rekordomsättning|rekordresultat|rekordvinst|kraftig tillväxt|snabbväxande|snabbast växande|fördubblar omsättningen|utmärkelse|prisas|vinner pris|tilldelas pris|årets företag|superföretag|mästargasell/,
  kris: /konkurs|rekonstruktion|likvidation|varsel|varslar|varslat|obestånd|lägger ner|lägger ned|nedläggning|stänger (fabriken|anläggningen|verksamheten|butiken)|ackord/,
};

/**
 * Vilka signaler en nyhet bär. Flera samtidigt är tillåtet — "förvärvar och
 * rekryterar ny vd" är två signaler, och att välja en åt läsaren vore att
 * gömma den andra. Tom lista betyder "ingen signal", och nyheten lever då
 * vidare i inkorg och bolagslista precis som förut.
 */
export function classifyNewsSignals(
  title: string,
  snippet: string | null,
): Exclude<SignalKey, "rekryterar">[] {
  const text = `${title} ${snippet ?? ""}`.toLowerCase();

  return (
    Object.entries(PATTERNS) as [
      Exclude<SignalKey, "rekryterar">,
      RegExp,
    ][]
  )
    .filter(([, pattern]) => pattern.test(text))
    .map(([key]) => key);
}
