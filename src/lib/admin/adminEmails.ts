/**
 * Vem som är admin.
 *
 * **En enda definition, för hela tjänsten.** Fram till adminpanelen fanns
 * frågan besvarad på två ställen med samma svar av en slump: `isAdminEmail` i
 * `admin/preview.ts` (som styrde granska-som-listen och rapportvyn) och
 * `resolveAdminEmail` i `billing/entitlement.ts` (som styrde att tjänstens eget
 * konto slipper prenumerera). Båda läste `ADMIN_EMAIL`, båda jämförde med en
 * enda adress, och ingen av dem visste om den andra. Med en panel som kan dela
 * ut gratis premium är "vem är admin" inte längre en detalj i två moduler —
 * den är tjänstens känsligaste gräns, och den ska bo på ett ställe.
 *
 * **Miljövariabel, inte en kolumn.** Alternativet var ett `isAdmin`-fält på
 * `User`. Det valdes bort med flit: en rad i databasen kan sättas av vad som
 * helst som råkar få skriva till `User`, medan en miljövariabel bara kan
 * ändras av den som redan kommer åt Vercel-projektet — alltså av någon som
 * ändå kan deploya kod. Behörigheten ska inte kunna eskalera genom en bugg i
 * en helt annan del av appen.
 *
 * Två variabler läses, och unionen gäller:
 *
 * - `ADMIN_EMAIL`  — den som redan finns i produktion. Rörs inte.
 * - `ADMIN_EMAILS` — kommaseparerad lista, för att kunna släppa in fler utan
 *                    att flytta på den första.
 *
 * `OWNER_EMAIL` ligger dessutom inbakad. Skälet är att panelen ska gå att nå
 * direkt efter första deployen, innan någon miljövariabel hunnit sättas — en
 * adminpanel som kräver rätt miljövariabel för att nås är en panel man låser
 * sig ute från vid exakt det tillfälle man behöver den. Adressen är ägarens
 * egen och kan inte registreras av någon annan, och den räcker ändå inte
 * ensam: det krävs en giltig session på ett verifierat konto med just den
 * adressen.
 */

/** Tjänstens ägare. Alltid admin, även utan miljövariabler. */
export const OWNER_EMAIL = "owner@example.com";

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Allowlistan, i normaliserad form. Ren funktion av miljön så att den går att
 * testa utan att röra `process.env`.
 *
 * Delar på komma, semikolon och blanksteg: den som klistrar in två adresser
 * ska inte behöva gissa avgränsaren. Poster utan `@` slängs — en halv rad
 * skräp i variabeln får inte bli en post som råkar matcha en tom adress.
 */
export function parseAdminEmails(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const emails = new Set<string>([OWNER_EMAIL]);

  for (const raw of `${env.ADMIN_EMAILS ?? ""},${env.ADMIN_EMAIL ?? ""}`.split(
    /[,;\s]+/,
  )) {
    const candidate = normalize(raw);

    if (candidate.length > 0 && candidate.includes("@")) {
      emails.add(candidate);
    }
  }

  return [...emails];
}

/**
 * Jämförelsen. Skiftläge spelar ingen roll — adressen i sessionen kommer från
 * det användaren skrev vid registreringen, inte från en normaliserad kolumn.
 *
 * Tar listan som argument i stället för att läsa miljön själv, så att
 * anropare som redan har listan (och tester) slipper en andra läsning.
 */
export function isAdminEmailIn(
  allowlist: readonly string[],
  email: string | null | undefined,
): boolean {
  if (typeof email !== "string") {
    return false;
  }

  const candidate = normalize(email);

  return candidate.length > 0 && allowlist.includes(candidate);
}

/** Bekvämlighetsformen: läser miljön och svarar. */
export function isAdminEmail(email: string | null | undefined): boolean {
  return isAdminEmailIn(parseAdminEmails(), email);
}
