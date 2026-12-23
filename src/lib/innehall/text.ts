/**
 * Textverktyg för innehållssidorna — rena funktioner utan Next-beroenden, så
 * att de går att enhetstesta med Nodes testkörare.
 *
 * Minimarkeringen (`**fet**`, `[text](/x)`) tolkas av samma `tolkaInline`
 * som `CmsText` använder. Det gör att den rena texten i JSON-LD, meta och
 * llms.txt alltid är exakt det besökaren läser på sidan — två tolkare hade
 * förr eller senare tolkat en kantfall olika.
 */

import { tolkaInline } from "@/lib/cms/text";

/** Texten utan markering: `**fet**` → fet, `[text](/x)` → text. */
export function renText(text: string): string {
  return tolkaInline(text)
    .map((del) => del.text)
    .join("");
}

/** Alla länkmål i en text, i den ordning de står. Bara tillåtna länkar. */
export function lankmal(text: string): string[] {
  return tolkaInline(text).flatMap((del) =>
    del.typ === "lank" ? [del.href] : [],
  );
}

/** Antal ord i den rena texten. Tankstreck och liknande räknas inte som ord. */
export function antalOrd(text: string): number {
  return renText(text)
    .split(/\s+/)
    .filter((ord) => /[\p{L}\p{N}]/u.test(ord)).length;
}

export function svensktDatum(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Stockholm",
  });
}
