import Link from "next/link";
import { CmsText } from "@/components/CmsText";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  BYLINE,
  CARD,
  KICKER,
  TEXT_LINK,
} from "@/components/ui";
import { TRIAL_BOLAG, TRIAL_DAGAR } from "@/lib/billing/plans";
import { SEKTIONER, hubbSokvag, rubrikFor } from "@/lib/innehall";
import { svensktDatum } from "@/lib/innehall/text";
import type {
  Avsnitt,
  Fraga,
  Innehallssida,
  Jamforelse,
  Sektion,
} from "@/lib/innehall/typer";

/**
 * Mallen för de publika innehållssidorna. Alla arton sidor ser likadana ut
 * och har samma ordning — en läsare (och en crawler) lär sig var svaret,
 * frågorna och nästa steg står.
 *
 * Ordningen är vald för citerbarhet: direkt efter h1 kommer `svar`, det
 * fristående stycke en AI-assistent ska kunna återge ordagrant. Frågorna
 * står öppna (h3 + stycke, inte hopfällda) så att den som inte kör
 * JavaScript eller inte klickar ser svaren.
 *
 * All text går genom `CmsText`: samma minimarkering som i CMS-fälten, och
 * aldrig som HTML.
 */

const H2 = "text-xl font-semibold tracking-tight text-ink sm:text-2xl";
const H3 = "text-base font-semibold leading-snug tracking-tight text-ink";
const BROD = "text-base leading-relaxed text-ink-mild";

export function Brodsmulor({
  sektion,
  sida,
}: {
  sektion: Sektion;
  sida?: Innehallssida;
}) {
  const leden = [
    { href: "/", namn: "Kundnytt" },
    { href: hubbSokvag(sektion), namn: SEKTIONER[sektion].namn },
    ...(sida ? [{ href: null, namn: sida.h1 }] : []),
  ];
  return (
    <nav aria-label="Brödsmulor" className="text-xs text-ink-svag">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {leden.map((led, i) => {
          const sista = i === leden.length - 1;
          return (
            <li key={led.namn} className="flex items-center gap-1.5">
              {sista ? (
                <span aria-current="page" className="text-ink-mild">
                  {led.namn}
                </span>
              ) : (
                <Link
                  href={led.href ?? "/"}
                  className="underline-offset-4 transition-colors hover:text-ink hover:underline"
                >
                  {led.namn}
                </Link>
              )}
              {sista ? null : <span aria-hidden="true">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Punktlista i samma språk som prissidans "ingår"-lista. */
function Punkter({ punkter }: { punkter: string[] }) {
  return (
    <ul className={`mt-4 space-y-2.5 ${BROD}`}>
      {punkter.map((punkt) => (
        <li key={punkt} className="flex gap-3">
          <span aria-hidden="true" className="text-ink-svag">
            –
          </span>
          <span>
            <CmsText text={punkt} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function AvsnittVy({ avsnitt }: { avsnitt: Avsnitt }) {
  return (
    <section className="mt-12">
      <h2 className={H2}>{avsnitt.rubrik}</h2>
      {avsnitt.stycken?.map((stycke) => (
        <p key={stycke} className={`mt-4 ${BROD}`}>
          <CmsText text={stycke} />
        </p>
      ))}
      {avsnitt.punkter?.length ? <Punkter punkter={avsnitt.punkter} /> : null}
      {avsnitt.steg?.length ? (
        <ol className="mt-6 space-y-6">
          {avsnitt.steg.map((steg, i) => (
            <li key={steg.rubrik} className="flex gap-4">
              <span
                aria-hidden="true"
                className="mt-0.5 font-mono text-sm font-medium tabular-nums text-hav"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className={H3}>{steg.rubrik}</h3>
                <p className={`mt-1.5 ${BROD}`}>
                  <CmsText text={steg.text} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function JamforelseVy({ j }: { j: Jamforelse }) {
  const kontrollerad = svensktDatum(j.kontrollerad) ?? j.kontrollerad;
  return (
    <section className="mt-12">
      <h2 className={H2}>Kundnytt och {j.annan} sida vid sida</h2>
      {/* Tabellen får scrolla i sidled på telefon i stället för att klämma
          ihop kolumnerna till oläsbarhet. tabIndex + etikett så att den går
          att scrolla med tangentbordet. */}
      <div
        className="mt-6 overflow-x-auto rounded-xl bg-ark shadow-kort"
        tabIndex={0}
        role="region"
        aria-label={`Jämförelse mellan Kundnytt och ${j.annan}`}
      >
        <table className="w-full min-w-[36rem] text-left text-sm">
          <caption className="sr-only">
            Kundnytt jämfört med {j.annan}
          </caption>
          <thead>
            <tr className="border-b border-linje-svag">
              <th scope="col" className="px-4 py-3 font-semibold text-ink">
                Aspekt
              </th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">
                Kundnytt
              </th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">
                {j.annan}
              </th>
            </tr>
          </thead>
          <tbody>
            {j.rader.map((rad) => (
              <tr
                key={rad.aspekt}
                className="border-b border-linje-svag align-top last:border-b-0"
              >
                <th scope="row" className="px-4 py-3 font-medium text-ink">
                  <CmsText text={rad.aspekt} />
                </th>
                <td className="px-4 py-3 leading-relaxed text-ink-mild">
                  <CmsText text={rad.kundnytt} />
                </td>
                <td className="px-4 py-3 leading-relaxed text-ink-mild">
                  <CmsText text={rad.annan} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-10 grid gap-8 sm:grid-cols-2">
        <div>
          <h3 className={H3}>Välj {j.annan} när …</h3>
          <Punkter punkter={j.valjAnnanNar} />
        </div>
        <div>
          <h3 className={H3}>Välj Kundnytt när …</h3>
          <Punkter punkter={j.valjKundnyttNar} />
        </div>
      </div>

      <p className="mt-8 text-xs leading-relaxed text-ink-svag">
        Uppgifterna om {j.annan} kontrollerades{" "}
        <time dateTime={j.kontrollerad}>{kontrollerad}</time> mot:{" "}
        {j.kallor.map((kalla, i) => (
          <span key={kalla.url}>
            {i > 0 ? ", " : null}
            <a
              href={kalla.url}
              rel="nofollow noopener"
              className="underline decoration-linje underline-offset-4 transition-colors hover:text-ink"
            >
              {kalla.namn}
            </a>
          </span>
        ))}
        .
      </p>
    </section>
  );
}

/**
 * Vanliga frågor som synlig text. Används också på startsidan och
 * prissidan; FAQPage-schemat byggs av samma lista (`faqNod`).
 */
export function VanligaFragor({
  faq,
  className = "mt-14",
}: {
  faq: Fraga[];
  className?: string;
}) {
  return (
    <section aria-labelledby="vanliga-fragor" className={className}>
      <h2 id="vanliga-fragor" className={H2}>
        Vanliga frågor
      </h2>
      <div className="mt-6 divide-y divide-linje-svag border-t border-linje-svag">
        {faq.map((f) => (
          <div key={f.fraga} className="py-5">
            <h3 className={H3}>{f.fraga}</h3>
            <p className={`mt-2 ${BROD}`}>
              <CmsText text={f.svar} />
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Nästa steg: provperioden, och priserna för den som vill se dem först. */
export function CtaRuta({
  rubrik = "Prova Kundnytt på dina egna kunder",
}: {
  rubrik?: string;
}) {
  return (
    <section className={`mt-14 ${CARD} p-6 sm:p-8`}>
      <h2 className="text-lg font-semibold tracking-tight text-ink">
        {rubrik}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-mild">
        {TRIAL_DAGAR} dagars provperiod utan kort, upp till {TRIAL_BOLAG}{" "}
        bolag. Provperioden startar när du skapar kontot och övergår aldrig
        automatiskt i en betald prenumeration.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link href="/registrera" className={`${BTN_PRIMARY} px-6`}>
          Skapa konto
        </Link>
        <Link href="/priser" className={`${BTN_SECONDARY} px-6`}>
          Se priser
        </Link>
      </div>
    </section>
  );
}

export function Innehallsmall({ sida }: { sida: Innehallssida }) {
  const uppdaterad = svensktDatum(sida.uppdaterad) ?? sida.uppdaterad;
  const relaterade = sida.relaterat.flatMap((href) => {
    const rubrik = rubrikFor(href);
    return rubrik ? [{ href, rubrik }] : [];
  });

  return (
    <article>
      <Brodsmulor sektion={sida.sektion} sida={sida} />

      <header className="mt-8">
        <p className={KICKER}>{sida.kicker}</p>
        <h1 className="mt-3 text-3xl font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-4xl">
          {sida.h1}
        </h1>
      </header>

      {/* Svaret först — det fristående stycket som ska gå att citera. */}
      <p className="mt-6 border-l-2 border-hav pl-5 text-lg leading-relaxed text-ink">
        <CmsText text={sida.svar} />
      </p>

      {sida.avsnitt.map((avsnitt) => (
        <AvsnittVy key={avsnitt.rubrik} avsnitt={avsnitt} />
      ))}

      {sida.jamforelse ? <JamforelseVy j={sida.jamforelse} /> : null}

      <VanligaFragor faq={sida.faq} />

      {relaterade.length > 0 ? (
        <nav aria-labelledby="las-ocksa" className="mt-14">
          <h2 id="las-ocksa" className={H2}>
            Läs också
          </h2>
          <ul className="mt-4 space-y-2.5">
            {relaterade.map((r) => (
              <li key={r.href} className="text-base">
                <Link href={r.href} className={TEXT_LINK}>
                  {r.rubrik}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <CtaRuta />

      <p className={`mt-10 ${BYLINE}`}>
        Uppdaterad <time dateTime={sida.uppdaterad}>{uppdaterad}</time>
      </p>
    </article>
  );
}
