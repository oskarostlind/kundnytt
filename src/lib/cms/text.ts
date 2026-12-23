/**
 * Ren textbehandling för CMS-fälten — inga Next-beroenden, så den går att
 * enhetstesta med Nodes testkörare.
 */

import { CMS_SIDOR } from "./schema.ts";

/** Standardtexten för ett fält, eller "" om fältet inte är deklarerat. */
export function standardtext(sida: string, nyckel: string): string {
  return (
    CMS_SIDOR.find((s) => s.slug === sida)?.blocks.find((b) => b.key === nyckel)
      ?.default ?? ""
  );
}

/**
 * Byter `{namn}` mot värdet i `varden`. Okända platshållare lämnas orörda —
 * en synlig `{felstavad}` på sidan upptäcks, en tyst tom lucka gör det inte.
 */
export function fyllIn(
  text: string,
  varden: Record<string, string | number>,
): string {
  return text.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (hel, namn: string) =>
    Object.hasOwn(varden, namn) ? String(varden[namn]) : hel,
  );
}

export type InlineDel =
  | { typ: "text"; text: string }
  | { typ: "fet"; text: string }
  | { typ: "lank"; text: string; href: string };

/**
 * Tolkar den lilla markering som CMS-texterna får använda: `**fet**` och
 * `[text](href)`. Allt annat är vanlig text.
 *
 * Resultatet är data, inte HTML — det renderas som React-noder, så en `<`
 * i panelen blir ett mindre-än-tecken och aldrig en tagg. Länkar tillåts bara
 * till egna sökvägar (`/…`), `https:` och `mailto:`; en `javascript:`-länk
 * blir vanlig text.
 */
export function tolkaInline(text: string): InlineDel[] {
  const delar: InlineDel[] = [];
  const monster = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let senast = 0;
  for (const m of text.matchAll(monster)) {
    const start = m.index ?? 0;
    if (start > senast) delar.push({ typ: "text", text: text.slice(senast, start) });
    if (m[1] !== undefined) {
      delar.push({ typ: "fet", text: m[1] });
    } else if (tillatenLank(m[3])) {
      delar.push({ typ: "lank", text: m[2], href: m[3] });
    } else {
      delar.push({ typ: "text", text: m[2] });
    }
    senast = start + m[0].length;
  }
  if (senast < text.length) delar.push({ typ: "text", text: text.slice(senast) });
  return delar;
}

function tillatenLank(href: string): boolean {
  return (
    (href.startsWith("/") && !href.startsWith("//")) ||
    href.startsWith("https://") ||
    href.startsWith("mailto:")
  );
}

/** Ett fält med en punkt per rad → listan, utan tomma rader. */
export function rader(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
}
