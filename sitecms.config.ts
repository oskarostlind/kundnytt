/**
 * sitecms-schemat för kundnytt.se.
 *
 * `npm run sitecms:sync` (körs automatiskt före varje bygge) skickar det här
 * till sitecms: sidor och fält som saknas skapas, befintliga texter rörs inte.
 * Fälten själva står i `src/lib/cms/schema.ts`, där sidorna också hämtar sina
 * standardtexter.
 *
 * `prune` är av: ett fält som tas bort här rapporteras som föräldralöst i
 * stället för att raderas, så en felstavad nyckel kostar ingen redigerad text.
 */
import { CMS_SIDOR } from "./src/lib/cms/schema.ts";

const config = {
  version: 1,
  prune: false,
  pages: CMS_SIDOR,
};

export default config;
