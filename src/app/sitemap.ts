import type { MetadataRoute } from "next";
import { hamtaInlagg } from "@/lib/cms/content";
import {
  SEKTIONSORDNING,
  allaSidor,
  hubbSokvag,
  sidorI,
  sokvag,
} from "@/lib/innehall";
import { SITE_URL } from "@/lib/site";

/**
 * Sitemap över de sidor som ska hamna i Googles index.
 *
 * Speglar `robots.ts` med flit: det som är disallowat där får inte stå här.
 * En sitemap som listar en blockerad URL är en motsägelse Google rapporterar
 * som fel i Search Console, och den sortens brus döljer de riktiga felen.
 *
 * Därför saknas `/login` — den är disallowad — och därför saknas
 * `/dashboard/*`, som ändå bara ger en omdirigering till inloggningen för den
 * som inte har ett konto.
 *
 * `lastModified` sätts till byggtidpunkten. Sidorna är statiskt renderade, så
 * det är faktiskt då innehållet senast kunde ändras. Att sätta `new Date()`
 * vid *anrop* hade sett flitigare ut och varit en lögn — en sitemap där allt
 * ändrades i morse lär Google att ignorera fältet.
 *
 * Innehållssidorna får sitt `uppdaterad` som `lastModified` —
 * det är ett datum som ändras för hand när texten ändras, alltså ett ärligt
 * besked. Hubbarna får det senaste datumet bland sina sidor.
 *
 * Nyhetsinläggen från sitecms läggs till med sitt publiceringsdatum, och
 * `/nyheter` står bara med när det finns inlägg. Svarar inte sitecms blir
 * listan tom — sitemapen ska aldrig fallera för att CMS:et gör det.
 */

// Sitemapen räknas om högst en gång i timmen, så nya inlägg kommer med utan
// ett nytt bygge.
export const revalidate = 3600;

const BYGGD = new Date();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const inlagg = await hamtaInlagg();
  const nyheter: MetadataRoute.Sitemap =
    inlagg.length === 0
      ? []
      : [
          {
            url: `${SITE_URL}/nyheter`,
            lastModified: inlagg[0].publishedAt
              ? new Date(inlagg[0].publishedAt)
              : BYGGD,
            changeFrequency: "weekly",
            priority: 0.6,
          },
          ...inlagg.map((post) => ({
            url: `${SITE_URL}/nyheter/${post.slug}`,
            lastModified: post.publishedAt ? new Date(post.publishedAt) : BYGGD,
            changeFrequency: "yearly" as const,
            priority: 0.5,
          })),
        ];

  const hubbar: MetadataRoute.Sitemap = SEKTIONSORDNING.map((sektion) => {
    const datum = sidorI(sektion)
      .map((sida) => sida.uppdaterad)
      .sort()
      .at(-1);
    return {
      url: `${SITE_URL}${hubbSokvag(sektion)}`,
      lastModified: datum ? new Date(datum) : BYGGD,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    };
  });

  const innehall: MetadataRoute.Sitemap = allaSidor().map((sida) => ({
    url: `${SITE_URL}${sokvag(sida)}`,
    lastModified: new Date(sida.uppdaterad),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  return [
    {
      url: SITE_URL,
      lastModified: BYGGD,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/priser`,
      lastModified: BYGGD,
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/registrera`,
      lastModified: BYGGD,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/villkor`,
      lastModified: BYGGD,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${SITE_URL}/integritetspolicy`,
      lastModified: BYGGD,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    ...hubbar,
    ...innehall,
    {
      url: `${SITE_URL}/om`,
      lastModified: BYGGD,
      changeFrequency: "yearly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/statistik`,
      lastModified: BYGGD,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    ...nyheter,
  ];
}
