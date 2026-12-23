/**
 * Ber IndexNow-sökmotorerna (Bing, Yandex, Seznam m.fl.) att hämta om alla
 * adresser i den publicerade sitemapen.
 *
 *   npm run indexnow
 *
 * Körs för hand efter en driftsättning som ändrat innehåll. Läser den
 * *publicerade* sitemapen, inte den lokala koden — det är bara adresser som
 * faktiskt svarar i produktion som är värda att anmäla.
 *
 * Nyckeln är publik per design och ligger både i `src/lib/site.ts`
 * (`INDEXNOW_NYCKEL`) och som fil i `public/<nyckel>.txt`, där sökmotorn
 * kontrollerar att vi äger domänen. Byts den ena måste den andra bytas.
 *
 * Inga beroenden utöver Node (fetch finns inbyggt från Node 18).
 */

const HOST = "www.kundnytt.se";
const NYCKEL = "644d515647f6017d1db7899360dd46fd";
const SITEMAP = `https://${HOST}/sitemap.xml`;
const SLUTPUNKT = "https://api.indexnow.org/indexnow";

async function main() {
  const svar = await fetch(SITEMAP);
  if (!svar.ok) {
    throw new Error(`Kunde inte hämta ${SITEMAP}: ${svar.status}`);
  }
  const xml = await svar.text();
  const adresser = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)]
    .map((m) => m[1].replaceAll("&amp;", "&"))
    .filter((url) => new URL(url).host === HOST);

  if (adresser.length === 0) {
    throw new Error("Sitemapen innehöll inga adresser på rätt värd.");
  }

  // Protokollet tar upp till 10 000 adresser per anrop — långt över vad
  // sajten har, så ett anrop räcker.
  const anmalan = await fetch(SLUTPUNKT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: HOST,
      key: NYCKEL,
      keyLocation: `https://${HOST}/${NYCKEL}.txt`,
      urlList: adresser,
    }),
  });

  console.log(
    `IndexNow: ${anmalan.status} ${anmalan.statusText} (${adresser.length} adresser)`,
  );
  // 200 = mottaget, 202 = mottaget men nyckeln kontrolleras ännu.
  if (anmalan.status !== 200 && anmalan.status !== 202) {
    console.log(await anmalan.text());
    process.exitCode = 1;
  }
}

main().catch((fel) => {
  console.error(fel instanceof Error ? fel.message : fel);
  process.exitCode = 1;
});
