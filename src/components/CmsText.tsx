import Link from "next/link";
import { Fragment } from "react";
import { tolkaInline } from "@/lib/cms/text";
import { TEXT_LINK } from "@/components/ui";

/**
 * Renderar en CMS-text med `**fet**` och `[länk](/sökväg)`.
 *
 * Som React-noder, aldrig som HTML: panelen kan inte smyga in en tagg eller
 * ett skript på sidan, hur texten än ser ut. Se `tolkaInline`.
 */
export function CmsText({
  text,
  fetClassName = "font-semibold text-ink",
}: {
  text: string;
  fetClassName?: string;
}) {
  return (
    <>
      {tolkaInline(text).map((del, i) => {
        if (del.typ === "fet") {
          return (
            <strong key={i} className={fetClassName}>
              {del.text}
            </strong>
          );
        }
        if (del.typ === "lank") {
          return del.href.startsWith("/") ? (
            <Link key={i} href={del.href} className={TEXT_LINK}>
              {del.text}
            </Link>
          ) : (
            <a
              key={i}
              href={del.href}
              className={TEXT_LINK}
              rel="noopener noreferrer"
            >
              {del.text}
            </a>
          );
        }
        return <Fragment key={i}>{del.text}</Fragment>;
      })}
    </>
  );
}
