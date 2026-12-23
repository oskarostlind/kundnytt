import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Innehallsmall } from "@/components/publik/Innehallsmall";
import { PublikSidram } from "@/components/publik/Sidram";
import { allaSidor, hamtaSida, sokvag } from "@/lib/innehall";
import { buildSidaJsonLd } from "@/lib/innehall/jsonld";
import { publikMetadata } from "@/lib/innehall/metadata";

/**
 * En innehållssida, t.ex. /signaler/konkurs.
 *
 * Alla sidor i `SIDPLAN` förrenderas vid bygget; `dynamicParams = false` gör
 * att en adress utanför planen blir 404 i stället för att renderas på
 * begäran. Innehållet kommer ur `lib/innehall` — sidan själv är bara mallen.
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return allaSidor().map((sida) => ({ sektion: sida.sektion, slug: sida.slug }));
}

interface Props {
  params: Promise<{ sektion: string; slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sektion, slug } = await params;
  const sida = hamtaSida(sektion, slug);
  if (!sida) return {};
  return publikMetadata({
    sokvag: sokvag(sida),
    titel: sida.titel,
    beskrivning: sida.beskrivning,
    typ: "article",
    andrad: sida.uppdaterad,
  });
}

export default async function InnehallsSida({ params }: Props) {
  const { sektion, slug } = await params;
  const sida = hamtaSida(sektion, slug);
  if (!sida) notFound();

  return (
    <PublikSidram>
      {/* JSON-LD som rå JSON — se startsidan för varför det är säkert här. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildSidaJsonLd(sida)),
        }}
      />
      <Innehallsmall sida={sida} />
    </PublikSidram>
  );
}
