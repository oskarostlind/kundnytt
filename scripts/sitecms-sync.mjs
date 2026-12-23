#!/usr/bin/env node
/**
 * Synkar fälten i `sitecms.config.ts` till sitecms. Körs som `prebuild`.
 *
 * Ett tunt skal runt `sitecms-next sync`, av två skäl:
 *
 * 1. Nyckeln heter `SITECMS_API` i Vercel, CLI:t letar efter `CMS_API_KEY`.
 *    URL och slug är inte hemliga och har standardvärden här.
 * 2. **Ett nere sitecms får aldrig stoppa ett bygge.** CLI:t avslutar med
 *    kod 1 när synken misslyckas — det hade blockerat en brådskande
 *    buggfix i inkorgen för att en text-CMS inte svarade. Felet skrivs ut
 *    och bygget fortsätter; sidorna har ändå standardtexterna att falla
 *    tillbaka på. `--strict` återinför det hårda stoppet för den som vill.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const cli = path.join(path.dirname(require.resolve("sitecms-next/package.json")), "dist", "cli.js");

const env = { ...process.env };
const nyckel = env.CMS_API_KEY || env.SITECMS_API || env.sitecms_api;
if (nyckel) env.CMS_API_KEY = nyckel;
env.CMS_API_URL ||= "https://sitecms.se";
env.CMS_SITE ||= "kundnytt";

const args = process.argv.slice(2);
const kommando = args.find((a) => !a.startsWith("-")) ? args : ["sync", ...args];
const strikt = args.includes("--strict");

const r = spawnSync(process.execPath, [cli, ...kommando], { stdio: "inherit", env });
if (r.status !== 0) {
  if (strikt) process.exit(r.status ?? 1);
  console.warn("⚠ sitecms-synken misslyckades — bygget fortsätter med befintliga fält i sitecms.");
}
