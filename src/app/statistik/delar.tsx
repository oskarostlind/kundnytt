import type { ReactNode } from "react";
import { CARD } from "@/components/ui";

/**
 * Byggstenarna på statistiksidan. Serverkomponenter utan klientkod: staplarna
 * är ren CSS och alltid dekoration bredvid en riktig tabell eller ett tal i
 * klartext — en skärmläsare får siffrorna, inte bredderna.
 */

export const H2 = "text-xl font-semibold tracking-tight text-ink sm:text-2xl";
export const BROD = "mt-4 text-base leading-relaxed text-ink-mild";

/** Liggande stapel. `andel` mellan 0 och 1. */
export function Stapel({ andel, ton = "hav" }: { andel: number; ton?: "hav" | "mild" }) {
  const bredd = `${Math.max(0, Math.min(1, andel)) * 100}%`;
  return (
    <span aria-hidden="true" className="block h-2 w-full overflow-hidden rounded-full bg-falt">
      <span
        className={`block h-full rounded-full ${ton === "hav" ? "bg-hav" : "bg-ink-blek"}`}
        style={{ width: bredd }}
      />
    </span>
  );
}

/**
 * Ett nyckeltal: talet, vad det är, och en mening som går att citera
 * fristående. Inuti en `<dl>` — talet är `<dd>`, etiketten `<dt>`.
 */
export function Nyckeltal({
  varde,
  etikett,
  children,
}: {
  varde: string;
  etikett: string;
  children: ReactNode;
}) {
  return (
    <div className={`${CARD} flex flex-col p-5`}>
      <dt className="text-sm font-medium text-ink-mild">{etikett}</dt>
      <dd className="order-first text-3xl font-semibold tracking-tight tabular-nums text-ink">
        {varde}
      </dd>
      <dd className="mt-3 text-sm leading-relaxed text-ink-mild">{children}</dd>
    </div>
  );
}

export interface Stapelrad {
  namn: string;
  /** Värdet staplen ritar och talet i tabellen. */
  varde: number;
  /** Andel av helheten (0–1), visas som procent. */
  andel: number | null;
  /** Antal unika bolag bakom raden, om det ska visas. */
  bolag?: number;
  /** Nedtonad rad, t.ex. Övriga. */
  tyst?: boolean;
  markering?: string;
}

/**
 * Tabell med en stapel per rad. `<caption>` bär rubriken så att tabellen
 * står på egna ben för den som hoppar mellan tabeller med skärmläsare.
 */
export function Stapeltabell({
  rubrik,
  kolumnNamn,
  kolumnVarde,
  rader,
  visaBolag = false,
  formatera,
  formateraAndel,
}: {
  rubrik: string;
  kolumnNamn: string;
  kolumnVarde: string;
  rader: Stapelrad[];
  visaBolag?: boolean;
  formatera: (n: number) => string;
  formateraAndel: (a: number | null) => string;
}) {
  const max = Math.max(1, ...rader.filter((r) => !r.tyst).map((r) => r.varde));

  return (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{rubrik}</caption>
        <thead>
          <tr className="border-b border-linje text-left">
            <th scope="col" className="py-2 pr-4 font-medium text-ink-svag">
              {kolumnNamn}
            </th>
            <th scope="col" className="hidden w-2/5 py-2 pr-4 font-medium text-ink-svag sm:table-cell">
              <span className="sr-only">Stapel</span>
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium text-ink-svag">
              {kolumnVarde}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium text-ink-svag">
              Andel
            </th>
            {visaBolag ? (
              <th scope="col" className="py-2 text-right font-medium text-ink-svag">
                Bolag
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rader.map((rad) => (
            <tr key={rad.namn} className="border-b border-linje-svag">
              <th
                scope="row"
                className={`py-2.5 pr-4 text-left font-medium ${rad.tyst ? "text-ink-svag" : "text-ink"}`}
              >
                {rad.namn}
                {rad.markering ? (
                  <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-svag">
                    {rad.markering}
                  </span>
                ) : null}
              </th>
              <td className="hidden py-2.5 pr-4 align-middle sm:table-cell">
                {rad.tyst ? null : <Stapel andel={rad.varde / max} />}
              </td>
              <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-ink">
                {formatera(rad.varde)}
              </td>
              <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-ink-mild">
                {formateraAndel(rad.andel)}
              </td>
              {visaBolag ? (
                <td className="py-2.5 text-right font-mono tabular-nums text-ink-mild">
                  {rad.bolag === undefined ? "–" : formatera(rad.bolag)}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
