import type { Metadata, ResolvingMetadata } from "next";
import { cmsSeo, hamtaInnehall } from "./content";

/**
 * Lägger SEO-fälten från sitecms (fliken SEO i panelen) ovanpå sidans egen
 * metadata. Tomma fält i panelen ändrar ingenting — då gäller det som står i
 * koden, precis som innan.
 *
 * Titeln från panelen skrivs i sin helhet (`absolute`): den som skriver en
 * titel i panelen ser hela titeln där, och mallen "%s — Kundnytt" hade
 * annars lagt till varumärket en gång till.
 *
 * Open Graph och Twitter slås ihop med förälderns värden, eftersom Next
 * ersätter de objekten helt i stället för att slå ihop dem — en ny
 * beskrivning hade annars tappat `siteName`, `locale` och kortformatet.
 */
export async function medCmsSeo(
  sida: string,
  parent: ResolvingMetadata,
  egen: Metadata = {},
): Promise<Metadata> {
  const s = cmsSeo(await hamtaInnehall(), sida);
  if (!s.title && !s.description && !s.ogImage) return egen;

  const forelder = await parent;
  const og = {
    ...(forelder.openGraph ?? {}),
    ...(egen.openGraph ?? {}),
  } as NonNullable<Metadata["openGraph"]>;
  const tw = {
    ...(forelder.twitter ?? {}),
    ...(egen.twitter ?? {}),
  } as NonNullable<Metadata["twitter"]>;

  return {
    ...egen,
    ...(s.title ? { title: { absolute: s.title } } : {}),
    ...(s.description ? { description: s.description } : {}),
    openGraph: {
      ...og,
      ...(s.title ? { title: s.title } : {}),
      ...(s.description ? { description: s.description } : {}),
      ...(s.ogImage ? { images: [{ url: s.ogImage }] } : {}),
    },
    twitter: {
      ...tw,
      ...(s.title ? { title: s.title } : {}),
      ...(s.description ? { description: s.description } : {}),
      ...(s.ogImage ? { images: [s.ogImage] } : {}),
    },
  };
}
