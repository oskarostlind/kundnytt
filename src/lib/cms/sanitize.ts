import * as cheerio from "cheerio";

/**
 * Tvättar inläggens HTML från sitecms innan den läggs på sidan.
 *
 * sitecms renderar markdown till HTML åt oss (`bodyHtml`), och det är den
 * enda främmande HTML kundnytt.se visar. CSP:n tillåter `unsafe-inline`
 * (se `next.config.ts`), så en `onerror=` i en bildtagg hade körts — och
 * sajten bär inloggade sessioner. Därför litar vi inte på källan, hur
 * betrodd den än är: ett kapat CMS-konto ska kunna ändra en text, inte köra
 * skript hos våra kunder.
 *
 * Vitlista, inte svartlista: bara taggarna nedan överlever, bara de
 * uppräknade attributen, och länkar/bilder bara med säkra scheman. Okända
 * taggar packas upp (texten blir kvar); farliga tas bort med innehåll.
 */

const TILLATNA = new Set([
  "p", "br", "hr", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s",
  "ul", "ol", "li", "blockquote", "code", "pre", "a", "img",
  "table", "thead", "tbody", "tr", "th", "td",
]);

const BORT_MED_INNEHALL = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math", "form",
  "input", "button", "textarea", "select", "template", "noscript", "link",
  "meta", "base", "frame", "frameset", "audio", "video", "source",
]);

const ATTRIBUT: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "width", "height"],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
};

function sakerLank(href: string): boolean {
  const h = href.trim();
  return (
    (h.startsWith("/") && !h.startsWith("//")) ||
    h.startsWith("#") ||
    /^https?:\/\//i.test(h) ||
    /^mailto:/i.test(h)
  );
}

function sakerBild(src: string): boolean {
  return /^https:\/\//i.test(src.trim());
}

export function tvattaHtml(html: string): string {
  const $ = cheerio.load(html, null, false);

  // `h1` blir `h2`: sidan har redan sin rubrik, och två h1:or förvirrar
  // både skärmläsare och Google.
  $("h1").each((_, el) => {
    el.tagName = "h2";
  });

  for (const el of $("*").toArray()) {
    // cheerio ger `<script>` och `<style>` egna nodtyper, inte "tag" — att
    // bara titta på "tag" släppte igenom skripten orörda.
    if (el.type !== "tag" && el.type !== "script" && el.type !== "style") continue;
    const namn = el.tagName.toLowerCase();

    if (BORT_MED_INNEHALL.has(namn)) {
      $(el).remove();
      continue;
    }
    if (!TILLATNA.has(namn)) {
      $(el).replaceWith($(el).contents());
      continue;
    }

    const tillatna = ATTRIBUT[namn] ?? [];
    for (const attr of Object.keys(el.attribs)) {
      if (!tillatna.includes(attr.toLowerCase())) delete el.attribs[attr];
    }

    if (namn === "a") {
      const href = el.attribs.href;
      if (!href || !sakerLank(href)) {
        delete el.attribs.href;
      } else if (/^https?:\/\//i.test(href)) {
        el.attribs.rel = "noopener noreferrer";
      }
    }
    if (namn === "img") {
      if (!el.attribs.src || !sakerBild(el.attribs.src)) {
        $(el).remove();
        continue;
      }
      el.attribs.loading = "lazy";
      el.attribs.alt ??= "";
    }
  }

  return $.html();
}
