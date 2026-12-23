/**
 * Läsningen av ett bolags jobbannonser.
 *
 * Sektionen lovar redan i ingressen att "flera annonser på samma ort är oftast
 * en expansion" — men sedan får läsaren räkna själv. Sju kort med ortnamn i
 * underrubriken är data, inte ett besked. Modulen här gör räkningen, så att
 * sidan kan säga vad korten visar i stället för att antyda det.
 *
 * Två gränser som formar hela modulen:
 *
 * **Den säger hellre ingenting.** En enda aktiv annons är inget mönster, och en
 * rad som alltid står där slutar läsas efter tredje bolaget. `null` är därför
 * ett fullgott svar, och det vanligaste för ett litet bolag.
 *
 * **Den påstår inte expansion.** Sex annonser i Umeå *är* sex annonser i Umeå;
 * att bolaget växer är en slutsats som kräver mer än en ögonblicksbild. Texten
 * håller sig till det räknebara och låter ingressen stå för tolkningen —
 * annars är det vi som har fel den dagen bolaget bara ersätter personal.
 */

export interface SummarizableJobAd {
  occupation: string | null;
  municipality: string | null;
  deadline: DateLike | null;
}

/**
 * Bara `getTime` behövs, och att kräva `Date` skulle tvinga varje anropare att
 * konstruera riktiga datum i tester som annars inte bryr sig om dem.
 */
interface DateLike {
  getTime(): number;
}

export interface JobAdSummary {
  /**
   * Meningen om var bolaget rekryterar. Alltid satt — finns det ingen
   * geografisk läsning att göra finns ingen sammanfattning alls.
   */
  headline: string;

  /**
   * Vanligaste yrket bland de aktiva annonserna, när samma yrkesbenämning
   * återkommer. `null` annars.
   *
   * Egen fält och inte inbakat i `headline`, därför att JobTechs benämningar
   * innehåller både kommatecken och snedstreck ("Undersköterska, hemtjänst och
   * äldreboende"). En sådan sträng mitt i en mening blir oläslig; som
   * etikett med värde efter kolon fungerar den.
   */
  focus: { occupation: string; count: number } | null;
}

/**
 * En annons vars sista ansökningsdag passerat säger inget om vad bolaget gör
 * just nu. Saknad deadline räknas som aktiv — JobTech utelämnar den för
 * löpande rekrytering, och att tolka det som "utgången" hade tystat just de
 * annonser som är mest aktuella.
 */
export function isJobAdActive(jobAd: SummarizableJobAd, now: DateLike): boolean {
  return jobAd.deadline === null || jobAd.deadline.getTime() >= now.getTime();
}

/**
 * Räknar förekomster och returnerar det vanligaste värdet — men bara om det är
 * ensamt vanligast.
 *
 * Oavgjort ger `null`, och det är hela poängen. "3 av 6 annonser ligger i Umeå"
 * är formellt sant även när Luleå också har tre, men läsaren hör "Umeå är där
 * det händer" och får en bild som är fel. Ett tvetydigt underlag ska ge ett
 * tystare påstående, inte ett godtyckligt.
 */
function dominant(values: readonly string[]): { value: string; count: number } | null {
  const counts = new Map<string, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  let best: { value: string; count: number } | null = null;
  let tied = false;

  for (const [value, count] of counts) {
    if (best === null || count > best.count) {
      best = { value, count };
      tied = false;
    } else if (count === best.count) {
      tied = true;
    }
  }

  return tied ? null : best;
}

/**
 * Sammanfattar de aktiva annonserna, eller `null` när det inte finns något
 * mönster att rapportera.
 */
export function summarizeJobAds(
  jobAds: readonly SummarizableJobAd[],
  now: DateLike,
): JobAdSummary | null {
  const active = jobAds.filter((jobAd) => isJobAdActive(jobAd, now));

  // Under två annonser finns inget att läsa ut som korten inte redan visar.
  if (active.length < 2) {
    return null;
  }

  const municipalities = active
    .map((jobAd) => jobAd.municipality?.trim())
    .filter((value): value is string => Boolean(value));

  const headline = buildHeadline(active.length, municipalities);

  if (headline === null) {
    return null;
  }

  const occupations = active
    .map((jobAd) => jobAd.occupation?.trim())
    .filter((value): value is string => Boolean(value));

  const topOccupation = dominant(occupations);

  return {
    headline,
    // Ett yrke som förekommer en gång är ingen tyngdpunkt, det är en annons.
    focus:
      topOccupation !== null && topOccupation.count >= 2
        ? { occupation: topOccupation.value, count: topOccupation.count }
        : null,
  };
}

function buildHeadline(
  activeCount: number,
  municipalities: readonly string[],
): string | null {
  const distinct = new Set(municipalities).size;

  // Utan en enda ort finns ingen geografisk läsning, och då är "5 aktiva
  // annonser" bara en upprepning av räknaren i rubriken.
  if (distinct === 0) {
    return null;
  }

  if (distinct === 1) {
    const only = municipalities[0]!;

    // "Samtliga" får bara sägas när det gäller samtliga. Saknar någon annons
    // ort är den obekant, inte belägen i den ort de andra delar.
    return municipalities.length === activeCount
      ? `Samtliga ${activeCount} aktiva annonser ligger i ${only}.`
      : `${municipalities.length} av ${activeCount} aktiva annonser ligger i ${only}.`;
  }

  const top = dominant(municipalities);

  if (top !== null && top.count >= 2) {
    return `${top.count} av ${activeCount} aktiva annonser ligger i ${top.value}.`;
  }

  return `De ${activeCount} aktiva annonserna är spridda över ${distinct} kommuner.`;
}
