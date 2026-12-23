import type { Metadata } from "next";

/**
 * Gemensam metadata för de publika innehållssidorna, hubbarna och Om-sidan.
 *
 * Varför bilden anges uttryckligen: metadata slås ihop *grunt* mellan
 * segment. En sida som sätter `openGraph` ersätter rotlayoutens `openGraph`
 * helt, och `app/opengraph-image.tsx` fylls bara i på det segment där filen
 * ligger (se `mergeStaticMetadata` i Next). Utan raden nedan hade varje
 * delad innehållssida blivit ett kort utan bild i LinkedIn. Samma sak för
 * `twitter`: sätts det inte här ärvs startsidans rubrik och beskrivning.
 */
export const OG_BILD = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Kundnytt — bevaka dina kundbolag i svensk lokal- och branschpress",
};

export function publikMetadata({
  sokvag,
  titel,
  beskrivning,
  typ = "website",
  andrad,
  absolutTitel = false,
}: {
  sokvag: string;
  /** Utan varumärke — layoutens mall lägger till "— Kundnytt". */
  titel: string;
  beskrivning: string;
  typ?: "website" | "article";
  /** ISO-datum, för artiklar. */
  andrad?: string;
  /** Sätt när titeln redan innehåller "Kundnytt" och mallen ska hoppas över. */
  absolutTitel?: boolean;
}): Metadata {
  const delningstitel = absolutTitel ? titel : `${titel} — Kundnytt`;
  return {
    title: absolutTitel ? { absolute: titel } : titel,
    description: beskrivning,
    alternates: { canonical: sokvag },
    openGraph: {
      type: typ,
      url: sokvag,
      title: delningstitel,
      description: beskrivning,
      siteName: "Kundnytt",
      locale: "sv_SE",
      images: [OG_BILD],
      ...(typ === "article" && andrad ? { modifiedTime: andrad } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: delningstitel,
      description: beskrivning,
      images: [OG_BILD.url],
    },
  };
}
