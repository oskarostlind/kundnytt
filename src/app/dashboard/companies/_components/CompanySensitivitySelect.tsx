"use client";

import { useEffect, useState, useTransition } from "react";
import { setCompanySensitivity } from "@/lib/companies/sensitivityActions";
import {
  INHERIT_VALUE,
  SENSITIVITY_COPY,
  SENSITIVITY_LEVELS,
  type SensitivityLevel,
} from "@/lib/search/sensitivity";
import { SELECT } from "@/components/ui";

interface CompanySensitivitySelectProps {
  companyId: string;
  /** Bolagets egen nivå. Null betyder att kontots förval gäller. */
  value: SensitivityLevel | null;
  /** Kontots förval, så att "Följ förvalet" kan säga vilket förval det är. */
  accountDefault: SensitivityLevel;
}

/**
 * Filternivån för ett enskilt bolag, direkt i portföljlistan.
 *
 * Sparar vid ändring i stället för att kräva en knapp. En portfölj med
 * hundratals bolag ställs in genom att bläddra igenom den, och ett extra klick
 * per rad är då inte en detalj — det är skillnaden mellan att inställningen
 * används och att den inte gör det.
 */
export function CompanySensitivitySelect({
  companyId,
  value,
  accountDefault,
}: CompanySensitivitySelectProps) {
  const [pending, startTransition] = useTransition();
  // Synligt kvitto: en select som sparar vid ändring har ingen knapp som
  // trycks ned, så utan besked går det inte att veta om något hände alls.
  const [sparat, setSparat] = useState(false);

  useEffect(() => {
    if (!sparat) {
      return;
    }

    const timer = setTimeout(() => setSparat(false), 2000);

    return () => clearTimeout(timer);
  }, [sparat]);

  return (
    <label className="flex items-center gap-2 text-xs text-ink-svag">
      <span className="sr-only sm:not-sr-only">Filter</span>
      <select
        value={value ?? INHERIT_VALUE}
        disabled={pending}
        aria-busy={pending}
        onChange={(event) => {
          const next = event.target.value;

          setSparat(false);
          startTransition(async () => {
            await setCompanySensitivity(companyId, next);
            setSparat(true);
          });
        }}
        className={SELECT}
      >
        <option value={INHERIT_VALUE}>
          Följ förvalet ({SENSITIVITY_COPY[accountDefault].label})
        </option>
        {SENSITIVITY_LEVELS.map((level) => (
          <option key={level} value={level}>
            {SENSITIVITY_COPY[level].label}
          </option>
        ))}
      </select>
      {/* Elementet står alltid i DOM: en statusregion som dyker upp först
          när den har något att säga läses inte alltid upp. */}
      <span role="status" className="text-xs font-medium text-gran">
        {sparat ? "Sparat" : ""}
      </span>
    </label>
  );
}
