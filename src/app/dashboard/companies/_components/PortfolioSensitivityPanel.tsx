"use client";

import { useEffect, useState, useTransition } from "react";
import {
  applySensitivityToAllCompanies,
  setAccountSensitivity,
} from "@/lib/companies/sensitivityActions";
import {
  SENSITIVITY_COPY,
  SENSITIVITY_LEVELS,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";
import { BTN_SECONDARY, CARD, SELECT } from "@/components/ui";

interface PortfolioSensitivityPanelProps {
  accountDefault: SensitivityLevel;
  /** Hur många bolag som har en egen nivå och alltså inte följer förvalet. */
  overriddenCount: number;
}

/**
 * Förvalet för hela portföljen, plus knappen som nollställer bolagens egna
 * nivåer.
 *
 * Knappen visas bara när den har något att göra. En knapp som säger "använd
 * för alla bolag" när alla bolag redan följer förvalet är en knapp som inte
 * gör något synligt — och en användare som klickar på den och inget händer
 * drar slutsatsen att inställningen är trasig.
 */
export function PortfolioSensitivityPanel({
  accountDefault,
  overriddenCount,
}: PortfolioSensitivityPanelProps) {
  const [level, setLevel] = useState<SensitivityLevel>(accountDefault);
  const [pending, startTransition] = useTransition();
  // Synligt kvitto: både förvalet och "använd för alla" sparar utan
  // spara-knapp, och utan besked går det inte att veta att ändringen tog.
  const [sparat, setSparat] = useState(false);

  useEffect(() => {
    if (!sparat) {
      return;
    }

    const timer = setTimeout(() => setSparat(false), 2000);

    return () => clearTimeout(timer);
  }, [sparat]);

  return (
    <section className={`${CARD} p-5`}>
      <h2 className="text-lg font-semibold tracking-tight text-ink">
        Filterkänslighet
      </h2>
      <p className="mt-1 text-sm text-ink-mild">
        Hur hårt vi sållar innan något hamnar i morgonmejlet. Gäller alla bolag
        som inte har en egen nivå (den ställs in på bolagets sida).
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex-1">
          <span className="sr-only">Förvald filternivå</span>
          <select
            value={level}
            disabled={pending}
            aria-busy={pending}
            onChange={(event) => {
              const next = event.target.value as SensitivityLevel;
              setLevel(next);
              setSparat(false);
              startTransition(async () => {
                await setAccountSensitivity(next);
                setSparat(true);
              });
            }}
            className={`${SELECT} w-full`}
          >
            {SENSITIVITY_LEVELS.map((option) => (
              <option key={option} value={option}>
                {SENSITIVITY_COPY[option].label}
              </option>
            ))}
          </select>
        </label>

        {overriddenCount > 0 ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setSparat(false);
              startTransition(async () => {
                await applySensitivityToAllCompanies(level);
                setSparat(true);
              });
            }}
            className={`${BTN_SECONDARY} tabular-nums disabled:cursor-not-allowed disabled:opacity-60`}
          >
            Använd för alla bolag ({overriddenCount})
          </button>
        ) : null}

        {/* Elementet står alltid i DOM: en statusregion som dyker upp först
            när den har något att säga läses inte alltid upp. */}
        <span role="status" className="text-sm font-medium text-gran">
          {sparat ? "Sparat" : ""}
        </span>
      </div>

      <p className="mt-3 text-sm text-ink-mild">
        {SENSITIVITY_COPY[level].description}
      </p>

      <p className="mt-3 text-xs text-ink-svag">
        Oavsett nivå slänger vi alltid kurssidor, bolagsregister, artiklar om
        likanamnade utländska bolag och artiklar vars enda koppling är att
        bolaget gav ut dem.
      </p>
    </section>
  );
}
