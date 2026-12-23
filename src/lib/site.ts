/**
 * Tjänstens publika identitet — den adress sökmotorer och delningar ska peka på.
 *
 * Skild från `appUrl.ts` med flit. Den filen svarar på "var körs jag just nu",
 * härlett ur request och miljövariabler, och kan därför ge en förhandsdeploy
 * eller `kundnytt.vercel.app`. Det är rätt för en avregistreringslänk i ett
 * mejl, men fel för en canonical: en canonical som pekar på en deploy-URL ber
 * Google indexera fel domän, och en OG-bild som byter värd mellan deployer
 * cachas sönder hos LinkedIn.
 *
 * Här står i stället det värde som aldrig får variera.
 */

/**
 * Kanonisk värd, med `www`.
 *
 * Apex (`kundnytt.se`) 301:ar hit, så www-formen är den Google ska se. Att
 * välja den andra vägen hade fungerat lika bra — det som spelar roll är att
 * *en* av dem är sanningen, och att canonical och sitemap är eniga om vilken.
 * Är de oense delar länkvärdet sig på två adresser som Google tror är olika
 * sidor.
 */
export const SITE_URL = "https://www.kundnytt.se";

/**
 * Adressen en besökare skriver till.
 *
 * Egen konstant för att den ligger i footern på varje publik sida plus
 * integritetspolicyn och teamvyn — fem ställen som annars glider isär när
 * adressen byts. Att policyn skulle uppge en kontaktväg som inte längre tar
 * emot mejl är inte en kosmetisk bugg: den adressen är den registrerades enda
 * väg till sina rättigheter enligt GDPR.
 *
 * Notera att den här adressen måste kunna *ta emot* post. `notiser@` går ut
 * via Resend och är inte en brevlåda.
 */
export const KONTAKT_EPOST = "kontakt@kundnytt.se";

/** Färdig `mailto:` — sparar anropsställena från att bygga strängen själva. */
export const KONTAKT_MAILTO = `mailto:${KONTAKT_EPOST}`;

/**
 * Kundnytts profiler på andra webbplatser — blir `sameAs` i
 * Organization-schemat, så att sökmotorer och AI-assistenter kan knyta ihop
 * sajten med samma organisation på andra ställen.
 *
 * Tom tills vidare. **LinkedIn-företagssidans URL ska in här** när sidan
 * finns (t.ex. `https://www.linkedin.com/company/…`). Schemat sätter bara
 * `sameAs` när listan inte är tom — en tom array eller en påhittad profil är
 * sämre än inget fält alls.
 */
export const SOCIALA_PROFILER: string[] = [
  "https://www.linkedin.com/company/kundnytt/",
];

/**
 * IndexNow-nyckeln (Bing, Yandex m.fl. — se `scripts/indexnow.mjs`).
 *
 * Publik per design: protokollet bevisar ägarskap genom att samma nyckel
 * ligger som fil på `/<nyckel>.txt` i `public/`. Den som ser nyckeln kan
 * bara be sökmotorerna titta på våra egna adresser — den ger ingen
 * behörighet till något. Byts nyckeln måste filen i `public/` bytas samtidigt.
 */
export const INDEXNOW_NYCKEL = "644d515647f6017d1db7899360dd46fd";
