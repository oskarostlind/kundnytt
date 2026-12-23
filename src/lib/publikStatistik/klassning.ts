/**
 * Den publika statistiksidans regler — vad som räknas som riksmedia, när en
 * grupp är stor nog att visas, och hur talen skrivs.
 *
 * Ren modul utan IO. SQL-frågorna i `fragor.ts` får sina listor härifrån, så
 * att det som står på sidan under "Så har vi räknat" och det som faktiskt
 * räknades är samma lista — inte två som glider isär.
 */

/**
 * De rikstäckande nyhetsmedierna. Medvetet kort: bara redaktioner som är
 * rikstäckande utan diskussion. Göteborgs-Posten och Sydsvenskan är stora men
 * regionala; Placera, Affärsvärlden, EFN och Börsvärlden är rikstäckande men
 * finans- och branschmedier — de hamnar alla bland "andra källor", och sidan
 * säger det.
 *
 * `nyckel` är källans normaliserade nyckel (se `fragor.ts`): domänen utan
 * toppdomän för en riktig adress, publicistnamnet i gemener annars.
 */
export const RIKSMEDIA = [
  { nyckel: "di", namn: "Dagens industri", doman: "di.se" },
  { nyckel: "dn", namn: "Dagens Nyheter", doman: "dn.se" },
  { nyckel: "svd", namn: "Svenska Dagbladet", doman: "svd.se" },
  { nyckel: "aftonbladet", namn: "Aftonbladet", doman: "aftonbladet.se" },
  { nyckel: "expressen", namn: "Expressen", doman: "expressen.se" },
  { nyckel: "svt", namn: "SVT", doman: "svt.se" },
  { nyckel: "sverigesradio", namn: "Sveriges Radio", doman: "sverigesradio.se" },
  { nyckel: "tv4", namn: "TV4", doman: "tv4.se" },
] as const;

export const RIKSMEDIA_NYCKLAR: readonly string[] = RIKSMEDIA.map((m) => m.nyckel);

/**
 * Samma publicist under två namn. Google News anger publicisten som namn
 * ("Dagens industri", "SVT Nyheter"), en direktlänk ger domänen (di.se,
 * svt.se). Utan sammanslagning räknas samma tidning två gånger i topplistan
 * — och, värre, ett riksmedium under sitt fulla namn hade missats av
 * riksmedielistan.
 *
 * Vänsterledet är den normaliserade nyckeln som den ser ut efter SQL:ens
 * tvätt (gemener, utan https://, www. och .se/.nu/.com), högerledet nyckeln
 * den slås ihop med.
 */
export const KALLALIAS: readonly (readonly [string, string])[] = [
  ["dagens industri", "di"],
  ["dagens nyheter", "dn"],
  ["svenska dagbladet", "svd"],
  ["svt nyheter", "svt"],
  ["sveriges radio", "sverigesradio"],
  ["ekot", "sverigesradio"],
  ["tv4 nyheterna", "tv4"],
  ["tv4 play", "tv4"],
  ["tv4play", "tv4"],
  ["aftonbladet tv", "aftonbladet"],
  ["borsvarlden", "börsvärlden"],
  ["affarsvarlden", "affärsvärlden"],
  ["cision news", "cision"],
  ["investing.com sverige", "investing"],
  ["västerbotten | folkbladet", "folkbladet"],
  ["nya wermlands-tidningen", "nwt"],
  ["värmlands folkblad", "vf"],
  ["västerbottens-kuriren", "vk"],
  ["norrländska socialdemokraten", "nsd"],
  ["piteå-tidningen", "pt"],
  ["skaraborgs allehanda", "sla"],
];

/** Snygga namn för nycklar som annars bara hade haft en domän att visa. */
const VISNINGSNAMN: Record<string, string> = {
  ...Object.fromEntries(RIKSMEDIA.map((m) => [m.nyckel, m.namn])),
  "börsvärlden": "Börsvärlden",
  mynewsdesk: "Mynewsdesk",
  placera: "Placera",
  nwt: "Nya Wermlands-Tidningen",
  vf: "Värmlands Folkblad",
  vk: "Västerbottens-Kuriren",
  nsd: "Norrländska Socialdemokraten",
  pt: "Piteå-Tidningen",
  sla: "Skaraborgs Allehanda",
  folkbladet: "Folkbladet",
  yahoo: "Yahoo Finance",
  marketscreener: "MarketScreener",
  morningstar: "Morningstar",
  cision: "Cision News",
  investing: "Investing.com",
  "affärsvärlden": "Affärsvärlden",
  efn: "EFN",
};

export function arRiksmedium(nyckel: string): boolean {
  return RIKSMEDIA_NYCKLAR.includes(nyckel);
}

/**
 * Namnet att visa för en källa. Känd nyckel → vårt namn; annars den
 * vanligaste stavningen databasen hade (`ra`), tvättad från protokoll och
 * snedstreck så att "https://www.motormagasinet.se/" blir "motormagasinet.se".
 */
export function kallaNamn(nyckel: string, ra: string | null): string {
  const kant = VISNINGSNAMN[nyckel];
  if (kant) return kant;

  const tvattad = (ra ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "");

  return tvattad || nyckel;
}

// --- k-anonymitet ---------------------------------------------------------

/** Ingen rad som bygger på färre bolag än så här visas. */
export const K_MIN_BOLAG = 10;
/** …och ingen rad som bygger på färre händelser än så här. */
export const K_MIN_HANDELSER = 20;

export interface Grupprad {
  /** Gruppens namn, eller null för "Övriga" (allt som inte klarade regeln). */
  grupp: string | null;
  handelser: number;
  bolag: number;
}

export function klararK(rad: { handelser: number; bolag: number }): boolean {
  return rad.handelser >= K_MIN_HANDELSER && rad.bolag >= K_MIN_BOLAG;
}

export interface Redovisning {
  synliga: Grupprad[];
  /** Övriga som en egen rad — bara när den själv klarar regeln. */
  ovriga: Grupprad | null;
  /** Händelser som inte redovisas alls (övriga för små för att visas). */
  ejRedovisade: number;
}

/**
 * Sista spärren före sidan. SQL:en slår redan ihop små grupper till en
 * null-rad (med rätt antal *unika* bolag), men den här funktionen litar inte
 * på det: en namngiven rad som inte klarar regeln läggs till Övriga, och
 * Övriga visas bara om den också klarar regeln.
 *
 * När en namngiven rad flyttas hit går unika bolag inte att summera (samma
 * bolag kan finnas i båda). Vi tar det största av de två talen — ett
 * golv, aldrig en överskattning — så att spärren hellre döljer för mycket.
 */
export function redovisaGrupper(rader: readonly Grupprad[]): Redovisning {
  const synliga: Grupprad[] = [];
  let ovrHandelser = 0;
  let ovrBolag = 0;

  for (const rad of rader) {
    if (rad.grupp !== null && klararK(rad)) {
      synliga.push({ ...rad });
    } else {
      ovrHandelser += rad.handelser;
      ovrBolag = Math.max(ovrBolag, rad.bolag);
    }
  }

  synliga.sort(
    (a, b) => b.handelser - a.handelser || (a.grupp ?? "").localeCompare(b.grupp ?? "", "sv"),
  );

  const ovrigaRad: Grupprad = { grupp: null, handelser: ovrHandelser, bolag: ovrBolag };
  const visaOvriga = ovrHandelser > 0 && klararK(ovrigaRad);

  return {
    synliga,
    ovriga: visaOvriga ? ovrigaRad : null,
    ejRedovisade: visaOvriga ? 0 : ovrHandelser,
  };
}

// --- tal och procent ------------------------------------------------------

/** Andel som tal mellan 0 och 1, eller null när helheten är tom. */
export function andel(del: number, helhet: number): number | null {
  if (!Number.isFinite(del) || !Number.isFinite(helhet) || helhet <= 0) return null;
  return del / helhet;
}

/**
 * "96 %", "4,4 %". En decimal under tio procent, där en hel procentenhet är
 * en stor del av talet; heltal annars, där decimalen bara är brus.
 */
export function procent(a: number | null): string {
  if (a === null) return "–";
  const p = a * 100;
  const decimaler = p > 0 && p < 10 ? 1 : 0;
  return `${p.toLocaleString("sv-SE", {
    minimumFractionDigits: decimaler,
    maximumFractionDigits: decimaler,
  })} %`;
}

/** Heltal i svenskt format: 1 540 (med hårt mellanslag). */
export function tal(n: number): string {
  return n.toLocaleString("sv-SE");
}

export function langtDatum(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Stockholm",
  });
}

export function isoDag(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
}
