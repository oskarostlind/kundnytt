import Link from "next/link";
import type { ReactNode } from "react";
import { BTN_PRIMARY } from "@/components/ui";
import {
  SEKTIONER,
  SEKTIONSORDNING,
  hubbSokvag,
  kortnamn,
  sidorI,
  sokvag,
} from "@/lib/innehall";
import { saljarradenEllerNull } from "@/lib/legal/saljare";
import { KONTAKT_MAILTO } from "@/lib/site";

/**
 * Sidramen för de publika sidorna: sidhuvud med sektionsmeny och en sidfot
 * som länkar till varje innehållssida.
 *
 * Serverkomponenter utan `auth()`: ett anrop till sessionen gör sidan
 * dynamisk, och innehållssidorna ska förrenderas. Startsidan och prissidan,
 * som redan är dynamiska, skickar in `inloggad` själva.
 *
 * Sidfoten är den interna länkningen. Varje publik sida når varje
 * innehållssida med en länk — så hittar crawlers dem utan sitemapen, och så
 * fördelas länkvärdet från startsidan, som är den sida andra länkar till.
 */

const LANK =
  "text-sm font-medium text-ink-mild transition-colors hover:text-ink";

/** Huvudmenyns poster — sektionerna i registrets ordning, sedan Priser. */
export const HUVUDMENY: { href: string; namn: string }[] = [
  ...SEKTIONSORDNING.map((s) => ({
    href: hubbSokvag(s),
    namn: SEKTIONER[s].namn,
  })),
  { href: "/priser", namn: "Priser" },
];

/**
 * Sidhuvudet. På bred skärm står menyn i raden; på smal skärm fälls den in
 * i en native `<details>` — ingen klientkod för något HTML redan kan.
 *
 * `inloggad` byter "Logga in" mot "Öppna Kundnytt". `provaKnapp` styr den
 * primära knappen: startsidan och prissidan har redan en primär handling i
 * sidan och ska inte ha två (en per vy, se designsystemet).
 */
export function PublikHuvud({
  inloggad = false,
  provaKnapp = true,
}: {
  inloggad?: boolean;
  provaKnapp?: boolean;
}) {
  const konto = inloggad
    ? { href: "/dashboard", namn: "Öppna Kundnytt" }
    : { href: "/login", namn: "Logga in" };
  const visaProva = provaKnapp && !inloggad;

  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-6 px-6 py-6">
      <Link href="/" className="text-lg font-semibold tracking-tight text-ink">
        Kundnytt<span className="text-hav">.</span>
      </Link>

      <nav aria-label="Huvudmeny" className="hidden lg:block">
        <ul className="flex items-center gap-5">
          {HUVUDMENY.map((post) => (
            <li key={post.href}>
              <Link href={post.href} className={LANK}>
                {post.namn}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="hidden items-center gap-4 lg:flex">
        <Link href={konto.href} className={LANK}>
          {konto.namn}
        </Link>
        {visaProva ? (
          <Link href="/registrera" className={`${BTN_PRIMARY} h-10`}>
            Prova gratis
          </Link>
        ) : null}
      </div>

      <details className="group relative lg:hidden">
        <summary className="inline-flex min-h-10 cursor-pointer select-none list-none items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-mild transition-colors hover:bg-falt hover:text-ink [&::-webkit-details-marker]:hidden">
          Meny
          <span
            aria-hidden="true"
            className="text-xs transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>
        <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl bg-ark p-2 shadow-lyft">
          <nav aria-label="Huvudmeny">
            <ul className="flex flex-col">
              {HUVUDMENY.map((post) => (
                <li key={post.href}>
                  <Link
                    href={post.href}
                    className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-falt"
                  >
                    {post.namn}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-2 flex flex-col gap-2 border-t border-linje-svag px-1 pt-3 pb-1">
            <Link
              href={konto.href}
              className="block rounded-lg px-2 py-2 text-sm font-medium text-ink-mild transition-colors hover:bg-falt hover:text-ink"
            >
              {konto.namn}
            </Link>
            {visaProva ? (
              <Link href="/registrera" className={`${BTN_PRIMARY} w-full`}>
                Prova gratis
              </Link>
            ) : null}
          </div>
        </div>
      </details>
    </header>
  );
}

const FOTLANK =
  "underline-offset-4 transition-colors hover:text-ink hover:underline";

/**
 * Sidfoten. Fem sektionskolumner plus en med Kundnytt självt.
 *
 * `nyheter` sätts av den som redan vet att det finns inlägg (startsidan och
 * nyhetssidorna). Den delade foten hämtar inte själv — det vore ett
 * CMS-anrop på varje statisk sida, och en tom nyhetssida i sidfoten är
 * sämre än ingen länk.
 */
export function PublikFot({ nyheter = false }: { nyheter?: boolean }) {
  const saljarrad = saljarradenEllerNull();
  const kundnytt: { href: string; namn: string; extern?: boolean }[] = [
    { href: "/om", namn: "Om Kundnytt" },
    { href: "/statistik", namn: "Statistik" },
    { href: "/priser", namn: "Priser" },
    ...(nyheter ? [{ href: "/nyheter", namn: "Nyheter" }] : []),
    { href: "/villkor", namn: "Villkor" },
    { href: "/integritetspolicy", namn: "Integritetspolicy" },
    { href: KONTAKT_MAILTO, namn: "Kontakt", extern: true },
    { href: "https://www.linkedin.com/company/kundnytt/", namn: "LinkedIn", extern: true },
    { href: "https://avyracards.se/u/kundnytt", namn: "Digitalt visitkort", extern: true },
  ];

  return (
    <footer className="border-t border-linje-svag py-12">
      <div className="mx-auto max-w-5xl px-6">
        <nav
          aria-label="Sidfot"
          className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6"
        >
          {SEKTIONSORDNING.map((sektion) => (
            <div key={sektion}>
              <h2 className="text-xs font-semibold text-ink">
                <Link href={hubbSokvag(sektion)} className={FOTLANK}>
                  {SEKTIONER[sektion].namn}
                </Link>
              </h2>
              <ul className="mt-3 space-y-2 text-xs text-ink-svag">
                {sidorI(sektion).map((sida) => (
                  <li key={sida.slug}>
                    <Link href={sokvag(sida)} className={FOTLANK}>
                      {kortnamn(sida)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h2 className="text-xs font-semibold text-ink">
              Kundnytt<span className="text-hav">.</span>
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-ink-svag">
              {kundnytt.map((post) => (
                <li key={post.href}>
                  {post.extern ? (
                    <a href={post.href} className={FOTLANK}>
                      {post.namn}
                    </a>
                  ) : (
                    <Link href={post.href} className={FOTLANK}>
                      {post.namn}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </nav>
        {/*
          Säljaruppgifterna, som e-handelslagen § 8 kräver att en besökare
          kan hitta "enkelt, direkt och stadigvarande". Raden renderas inte
          alls när uppgifterna saknas — en halv adress ser ut som fullständig
          information och är sämre än ingen.
        */}
        {saljarrad ? (
          <p className="mt-10 text-xs text-ink-svag">{saljarrad}</p>
        ) : null}
      </div>
    </footer>
  );
}

/**
 * Hela ramen för en statisk publik sida. `bredd` styr huvudytan: "smal" för
 * löptext (läsbar radlängd), "bred" för hubbar och listor.
 */
export function PublikSidram({
  children,
  bredd = "smal",
}: {
  children: ReactNode;
  bredd?: "smal" | "bred";
}) {
  return (
    <div className="flex min-h-full flex-col bg-papper">
      <PublikHuvud />
      <main
        id="innehall"
        className={`mx-auto w-full flex-1 px-6 pt-8 pb-16 sm:pt-12 ${bredd === "smal" ? "max-w-3xl" : "max-w-5xl"}`}
      >
        {children}
      </main>
      <PublikFot />
    </div>
  );
}
