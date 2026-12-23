"use client";

import { useEffect, useState, useTransition } from "react";
import { setCompanyMatchMode } from "@/lib/companies/matchModeActions";
import {
  MATCH_MODES,
  MATCH_MODE_COPY,
  type MatchMode,
} from "@/lib/search/matchMode";
import { SELECT } from "@/components/ui";

interface CompanyMatchModeSelectProps {
  companyId: string;
  value: MatchMode;
}

/**
 * Bred/Skärpt, direkt i portföljlistan. Samma mönster som
 * `CompanySensitivitySelect` — sparar vid ändring, inget kontoförval att
 * "följa" eftersom matchningsläget inte har något.
 */
export function CompanyMatchModeSelect({
  companyId,
  value,
}: CompanyMatchModeSelectProps) {
  const [pending, startTransition] = useTransition();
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
      <span className="sr-only sm:not-sr-only">Bredd</span>
      <select
        value={value}
        disabled={pending}
        aria-busy={pending}
        title={MATCH_MODE_COPY[value].description}
        onChange={(event) => {
          const next = event.target.value;

          setSparat(false);
          startTransition(async () => {
            await setCompanyMatchMode(companyId, next);
            setSparat(true);
          });
        }}
        className={SELECT}
      >
        {MATCH_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {MATCH_MODE_COPY[mode].label}
          </option>
        ))}
      </select>
      <span role="status" className="text-xs font-medium text-gran">
        {sparat ? "Sparat" : ""}
      </span>
    </label>
  );
}
