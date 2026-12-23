import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Brodsmulor, CtaRuta } from "@/components/publik/Innehallsmall";
import { PublikSidram } from "@/components/publik/Sidram";
import { CARD, KICKER } from "@/components/ui";
import {
  SEKTIONER,
  SEKTIONSORDNING,
  arSektion,
  hubbSokvag,
  sidorI,
  sokvag,
} from "@/lib/innehall";
import { buildHubbJsonLd } from "@/lib/innehall/jsonld";
import { publikMetadata } from "@/lib/innehall/metadata";

/**
 * Hubbsidorna: /anvandning, /for, /signaler, /jamfor och /guide.
 *
 * Ett dynamiskt segment i roten i stället för fem kataloger, med
 * `dynamicParams = false`: bara sektionerna i `SIDPLAN` förrenderas, och
 * allt annat ger 404. Statiska rutter (/priser, /dashboard, /api …) har
 * alltid företräde framför ett dynamiskt segment på samma nivå, så de
 * påverkas inte.
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return SEKTIONSORDNING.map((sektion) => ({ sektion }));
}

interface Props {
  params: Promise<{ sektion: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sektion } = await params;
  if (!arSektion(sektion)) return {};
  const { h1, beskrivning } = SEKTIONER[sektion];
  return publikMetadata({
    sokvag: hubbSokvag(sektion),
    titel: h1,
    beskrivning,
    absolutTitel: h1.includes("Kundnytt"),
  });
}

export default async function HubbSida({ params }: Props) {
  const { sektion } = await params;
  if (!arSektion(sektion)) notFound();
  const { namn, h1, beskrivning } = SEKTIONER[sektion];
  const sidor = sidorI(sektion);

  return (
    <PublikSidram bredd="bred">
      {/* JSON-LD som rå JSON — se startsidan för varför det är säkert här. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildHubbJsonLd(sektion, sidor)),
        }}
      />
      <Brodsmulor sektion={sektion} />

      <header className="mt-8 max-w-3xl">
        <p className={KICKER}>{namn}</p>
        <h1 className="mt-3 text-3xl font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-4xl">
          {h1}
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-ink-mild">
          {beskrivning}
        </p>
      </header>

      <ul className="mt-12 grid gap-6 md:grid-cols-2">
        {sidor.map((sida) => (
          <li key={sida.slug} className={`${CARD} relative p-6`}>
            <p className={KICKER}>{sida.kicker}</p>
            <h2 className="mt-3 text-lg font-semibold leading-snug tracking-tight text-ink">
              {/* Hela kortet är klickbart via ::after, men länktexten är
                  rubriken — det är den en skärmläsare läser upp. */}
              <Link
                href={sokvag(sida)}
                className="after:absolute after:inset-0 after:rounded-xl hover:text-hav"
              >
                {sida.h1}
              </Link>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              {sida.beskrivning}
            </p>
          </li>
        ))}
      </ul>

      <div className="max-w-3xl">
        <CtaRuta />
      </div>
    </PublikSidram>
  );
}
