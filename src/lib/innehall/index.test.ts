import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SIDOR_PER_FIL,
  SIDPLAN,
  SEKTIONSORDNING,
  allaSidor,
  hamtaSida,
  kandaRutter,
  sokvag,
} from "./index.ts";
import type { Innehallssida } from "./typer.ts";
import { antalOrd, lankmal, renText } from "./text.ts";

/**
 * Kontraktet i `typer.ts` och skrivreglerna för innehållet, prövade mot varje
 * sida. Ett fel säger alltid vilken adress det gäller — med arton sidor är
 * "en titel är för lång" ett meddelande ingen vill få.
 */

/** All löptext på en sida, med ett namn per fält för felmeddelandet. */
function allaTexter(sida: Innehallssida): [string, string][] {
  const ut: [string, string][] = [["svar", sida.svar]];
  sida.avsnitt.forEach((a, i) => {
    ut.push([`avsnitt[${i}].rubrik`, a.rubrik]);
    a.stycken?.forEach((s, j) => ut.push([`avsnitt[${i}].stycken[${j}]`, s]));
    a.punkter?.forEach((s, j) => ut.push([`avsnitt[${i}].punkter[${j}]`, s]));
    a.steg?.forEach((s, j) => {
      ut.push([`avsnitt[${i}].steg[${j}].rubrik`, s.rubrik]);
      ut.push([`avsnitt[${i}].steg[${j}].text`, s.text]);
    });
  });
  sida.faq.forEach((f, i) => {
    ut.push([`faq[${i}].fraga`, f.fraga]);
    ut.push([`faq[${i}].svar`, f.svar]);
  });
  const j = sida.jamforelse;
  if (j) {
    j.rader.forEach((r, i) => {
      ut.push([`jamforelse.rader[${i}].aspekt`, r.aspekt]);
      ut.push([`jamforelse.rader[${i}].kundnytt`, r.kundnytt]);
      ut.push([`jamforelse.rader[${i}].annan`, r.annan]);
    });
    j.valjAnnanNar.forEach((s, i) => ut.push([`jamforelse.valjAnnanNar[${i}]`, s]));
    j.valjKundnyttNar.forEach((s, i) =>
      ut.push([`jamforelse.valjKundnyttNar[${i}]`, s]),
    );
  }
  return ut;
}

/** Ett verkligt kundbolag som aldrig får stå som exempel. Ordet byggs ihop
    här så att inte heller testfilen själv innehåller det. */
const FORBJUDET_BOLAG = new RegExp(["pe", "ges"].join(""), "i");

const ISO_DATUM = /^\d{4}-\d{2}-\d{2}$/;

function giltigtIsoDatum(s: string): boolean {
  return ISO_DATUM.test(s) && !Number.isNaN(new Date(s).getTime());
}

test("registret täcker exakt SIDPLAN, i samma ordning", () => {
  const planerade = SEKTIONSORDNING.flatMap((s) =>
    SIDPLAN[s].map((slug) => `${s}/${slug}`),
  );
  assert.deepEqual(Object.keys(SIDOR_PER_FIL).sort(), [...planerade].sort());
  assert.deepEqual(
    allaSidor().map((s) => sokvag(s).slice(1)),
    planerade,
  );
});

test("hamtaSida ger null för okända adresser", () => {
  assert.equal(hamtaSida("signaler", "finns-inte"), null);
  assert.equal(hamtaSida("priser", "x"), null);
});

for (const [fil, sida] of Object.entries(SIDOR_PER_FIL)) {
  const adress = `/${fil}`;

  test(`${adress}: följer kontraktet`, () => {
    const [sektion, slug] = fil.split("/");
    const fel: string[] = [];
    const krav = (ok: boolean, text: string) => {
      if (!ok) fel.push(text);
    };

    krav(sida.sektion === sektion, `sektion "${sida.sektion}" ≠ filens katalog "${sektion}"`);
    krav(sida.slug === slug, `slug "${sida.slug}" ≠ filnamnet "${slug}"`);
    krav(/^[a-z0-9-]+$/.test(sida.slug), `slug "${sida.slug}" får bara ha a–z, 0–9 och -`);

    krav(sida.titel.length <= 55, `titel är ${sida.titel.length} tecken (max 55)`);
    krav(
      sida.beskrivning.length >= 120 && sida.beskrivning.length <= 155,
      `beskrivning är ${sida.beskrivning.length} tecken (120–155)`,
    );

    const ord = antalOrd(sida.svar);
    krav(ord >= 40 && ord <= 70, `svar är ${ord} ord (40–70)`);
    krav(renText(sida.svar).includes("Kundnytt"), `svar nämner inte "Kundnytt"`);

    krav(
      sida.faq.length >= 3 && sida.faq.length <= 6,
      `${sida.faq.length} faq-frågor (3–6)`,
    );
    krav(sida.avsnitt.length >= 3, `${sida.avsnitt.length} avsnitt (minst 3)`);

    const kanda = kandaRutter();
    krav(
      sida.relaterat.length >= 3 && sida.relaterat.length <= 5,
      `${sida.relaterat.length} relaterade (3–5)`,
    );
    for (const r of sida.relaterat) {
      krav(kanda.has(r), `relaterat pekar på okänd adress ${r}`);
      krav(r !== adress, `relaterat pekar på sidan själv`);
    }

    for (const [falt, text] of allaTexter(sida)) {
      for (const href of lankmal(text)) {
        if (!href.startsWith("/")) continue;
        const utanFragment = href.split(/[?#]/)[0];
        krav(kanda.has(utanFragment), `${falt} länkar till okänd adress ${href}`);
      }
    }

    if (sida.sektion === "jamfor") {
      const j = sida.jamforelse;
      krav(Boolean(j), "jamfor-sida saknar jamforelse");
      if (j) {
        krav(j.rader.length >= 5, `jämförelsen har ${j.rader.length} rader (minst 5)`);
        krav(
          j.kallor.length >= 1 && j.kallor.every((k) => k.url.startsWith("https://")),
          "jämförelsen behöver minst en källa, alla med https-URL",
        );
        krav(giltigtIsoDatum(j.kontrollerad), `kontrollerad "${j.kontrollerad}" är inte ett ISO-datum`);
        krav(j.valjAnnanNar.length > 0, "valjAnnanNar är tom");
        krav(j.valjKundnyttNar.length > 0, "valjKundnyttNar är tom");
      }
    }

    krav(giltigtIsoDatum(sida.uppdaterad), `uppdaterad "${sida.uppdaterad}" är inte ett ISO-datum`);

    const helaSidan = JSON.stringify(sida);
    krav(
      !FORBJUDET_BOLAG.test(helaSidan),
      "nämner ett verkligt kundbolag — exempel ska vara påhittade",
    );

    assert.deepEqual(fel, [], `${adress}:\n  - ${fel.join("\n  - ")}`);
  });
}
