import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { CmsText } from "@/components/CmsText";
import { KICKER } from "@/components/ui";
import { cmsText, hamtaInlagg, hamtaInnehall } from "@/lib/cms/content";
import { medCmsSeo } from "@/lib/cms/metadata";
import { datum, SidramNyheter } from "./SidramNyheter";

export const dynamic = "force-dynamic";

const metadata: Metadata = {
  title: "Nyheter",
  description: "Nytt i Kundnytt — omvärldsbevakning av kundbolag i svensk lokal- och branschpress.",
  alternates: { canonical: "/nyheter" },
};

export function generateMetadata(
  _props: unknown,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return medCmsSeo("nyheter", parent, metadata);
}

/**
 * Inläggen skrivs under "Inlägg" i sitecms. Listan och inläggen cachas och
 * töms av sitecms webhook när något sparas (se `lib/cms/content.ts`).
 */
export default async function NyheterPage() {
  const [innehall, inlagg] = await Promise.all([hamtaInnehall(), hamtaInlagg()]);
  const t = (nyckel: string) => cmsText(innehall, "nyheter", nyckel);

  return (
    <SidramNyheter>
      <p className={KICKER}>Kundnytt</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink">{t("rubrik")}</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-mild">
        <CmsText text={t("ingress")} />
      </p>

      {inlagg.length === 0 ? (
        <p className="mt-10 text-sm text-ink-svag">
          <CmsText text={t("tomt")} />
        </p>
      ) : (
        <ul className="mt-10 divide-y divide-linje-svag border-t border-linje-svag">
          {inlagg.map((post) => (
            <li key={post.slug} className="py-6">
              <Link href={`/nyheter/${post.slug}`} className="group block">
                {datum(post.publishedAt) ? (
                  <p className="text-xs text-ink-svag">{datum(post.publishedAt)}</p>
                ) : null}
                <h2 className="mt-1 text-lg font-semibold leading-snug tracking-tight text-ink group-hover:text-hav">
                  {post.title}
                </h2>
                {post.excerpt ? (
                  <p className="mt-2 text-sm leading-relaxed text-ink-mild">{post.excerpt}</p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SidramNyheter>
  );
}
