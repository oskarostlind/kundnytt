import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KICKER, TEXT_LINK } from "@/components/ui";
import { hamtaInlagget } from "@/lib/cms/content";
import { tvattaHtml } from "@/lib/cms/sanitize";
import { datum, SidramNyheter } from "../SidramNyheter";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await hamtaInlagget(slug);
  if (!post) return { title: "Nyheter" };
  return {
    title: post.title,
    description: post.excerpt ?? undefined,
    alternates: { canonical: `/nyheter/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.excerpt ?? undefined,
      url: `/nyheter/${post.slug}`,
      siteName: "Kundnytt",
      locale: "sv_SE",
      publishedTime: post.publishedAt ?? undefined,
      ...(post.coverImage ? { images: [{ url: post.coverImage, alt: post.coverImageAlt ?? "" }] } : {}),
    },
  };
}

export default async function InlaggPage({ params }: Props) {
  const { slug } = await params;
  const post = await hamtaInlagget(slug);

  // `undefined` = sitecms svarar inte. Då en ärlig sida i stället för en 404,
  // som hade fått Google att tappa en adress som finns.
  if (post === undefined) {
    return (
      <SidramNyheter>
        <p className="text-ink-mild">
          Inlägget kan inte visas just nu. Försök igen om en stund.
        </p>
      </SidramNyheter>
    );
  }
  if (!post) notFound();

  return (
    <SidramNyheter>
      <article>
        <p className={KICKER}>
          <Link href="/nyheter" className="hover:text-ink">
            Nyheter
          </Link>
        </p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
          {post.title}
        </h1>
        {datum(post.publishedAt) ? (
          <p className="mt-3 text-sm text-ink-svag">{datum(post.publishedAt)}</p>
        ) : null}
        {post.coverImage ? (
          // Vanlig <img>: bildvärden bestäms i sitecms och är inte kända vid
          // bygget, vilket `next/image` kräver. CSP:ns img-src styr vilka
          // värdar som faktiskt laddas (se next.config.ts).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.coverImage}
            alt={post.coverImageAlt ?? ""}
            className="mt-8 w-full rounded-xl"
          />
        ) : null}
        <div
          className="cms-brodtext mt-8 text-base leading-relaxed text-ink-mild"
          // Tvättad med vitlista i `tvattaHtml` — se kommentaren där.
          dangerouslySetInnerHTML={{ __html: tvattaHtml(post.bodyHtml) }}
        />
        <p className="mt-12 border-t border-linje-svag pt-6 text-sm">
          <Link href="/nyheter" className={TEXT_LINK}>
            ← Alla nyheter
          </Link>
        </p>
      </article>
    </SidramNyheter>
  );
}
