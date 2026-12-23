/**
 * Slår ihop samma annons utlyst på flera orter till ett kort.
 *
 * Och de sa dessutom fel sak. Sektionens egen ingress lyder "Flera annonser på
 * samma ort är oftast en expansion" — samma yrke på fyra orter *är* signalen,
 * men uppdelad på fyra kort läser den som fyra oberoende notiser. Ett kort med
 * fyra orter är både kortare och sannare.
 */

export interface GroupableJobAd {
  id: string;
  headline: string;
  occupation: string | null;
  municipality: string | null;
  url: string;
  companyName: string;
}

export interface JobAdPlace {
  /** Ortens namn, eller annonsens rubrik när orten saknas. */
  label: string;
  url: string;
}

export interface GroupedJobAd<T extends GroupableJobAd> {
  /** Den första annonsen i gruppen — bär rubrik, bolag och yrke. */
  lead: T;
  /** En post per annons i gruppen, i ursprunglig ordning. */
  places: JobAdPlace[];
}

/**
 * Nyckeln som avgör om två annonser är "samma annons".
 *
 * Bolag + yrke, inte bolag + rubrik. Orefields skrev "…nästa kranbilsförare i
 * Kiruna!" på en av de fyra och "…nästa kranbilsförare!" på de tre andra — en
 * rubriknyckel hade delat gruppen på mitten och lämnat kvar precis det problem
 * grupperingen finns för.
 */
function groupKey(ad: GroupableJobAd): string {
  const occupation = ad.occupation?.trim().toLowerCase();

  return occupation
    ? `${ad.companyName.toLowerCase()}::${occupation}`
    : `id::${ad.id}`;
}

export function groupJobAdsByRole<T extends GroupableJobAd>(
  ads: readonly T[],
): GroupedJobAd<T>[] {
  const groups = new Map<string, GroupedJobAd<T>>();

  for (const ad of ads) {
    const key = groupKey(ad);
    const place: JobAdPlace = {
      label: ad.municipality?.trim() || ad.headline,
      url: ad.url,
    };
    const existing = groups.get(key);

    if (existing) {
      // Samma ort två gånger är samma tjänst omannonserad, inte två tjänster.
      if (!existing.places.some((entry) => entry.label === place.label)) {
        existing.places.push(place);
      }

      continue;
    }

    groups.set(key, { lead: ad, places: [place] });
  }

  return [...groups.values()];
}

/**
 * Antalet annonser som faktiskt renderas, summerat över grupperna.
 *
 * Räknar orter och inte grupper: en annons utlyst på tre orter renderas som
 * ett kort med tre länkar, och *är* tre annonser.
 */
export function countRenderedJobAds(
  ads: readonly GroupableJobAd[],
): number {
  return groupJobAdsByRole(ads).reduce(
    (total, group) => total + group.places.length,
    0,
  );
}
