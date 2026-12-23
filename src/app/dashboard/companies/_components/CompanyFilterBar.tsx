"use client";

import { useState } from "react";
import {
  hasActiveFilters,
  SHOW_ONLY_KEYS,
  SHOW_ONLY_LABELS,
  type CompanyFilterOptions,
  type CompanyFilters,
  type FilterOption,
  type ShowOnlyKey,
} from "@/lib/companies/companyFilters";
import { BTN_QUIET, INPUT, SELECT } from "@/components/ui";

interface CompanyFilterBarProps {
  filters: CompanyFilters;
  options: CompanyFilterOptions;
  /** Antal bolag som syns efter filtren, och totalt. */
  shown: number;
  total: number;
  onText: (q: string) => void;
  onChange: (next: CompanyFilters) => void;
}

function FilterSelect({
  id,
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  allLabel: string;
  value: string | null;
  options: FilterOption[];
  onChange: (value: string | null) => void;
}) {
  // En meny utan ett enda värde bland bolagen säger ingenting — den visas inte.
  if (options.length === 0) {
    return null;
  }

  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-ink-svag">{label}</span>
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        className={`${SELECT} h-10 w-full max-w-[16rem] sm:w-auto`}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Filterraden ovanför bolagslistan: fritext, kommun, län, bransch och
 * "Visa bara". Tillståndet bor i adressen (se `CompanyIndex`), så att ett
 * filtrerat urval går att ladda om, dela och backa till.
 *
 * På telefon fälls menyerna och knapparna ihop bakom "Filter" — fritexten
 * står alltid kvar, den är det man oftast använder.
 */
export function CompanyFilterBar({
  filters,
  options,
  shown,
  total,
  onText,
  onChange,
}: CompanyFilterBarProps) {
  const [open, setOpen] = useState(false);
  const active = hasActiveFilters(filters);
  const activeCount =
    (filters.kommun ? 1 : 0) +
    (filters.lan ? 1 : 0) +
    (filters.bransch ? 1 : 0) +
    filters.visa.length;

  const toggleShowOnly = (key: ShowOnlyKey) => {
    const visa = filters.visa.includes(key)
      ? filters.visa.filter((entry) => entry !== key)
      : SHOW_ONLY_KEYS.filter((entry) => entry === key || filters.visa.includes(entry));

    onChange({ ...filters, visa });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="bolagssok" className="sr-only">
          Sök på namn, ort, kommun eller organisationsnummer
        </label>
        <input
          id="bolagssok"
          type="search"
          value={filters.q}
          onChange={(event) => onText(event.target.value)}
          placeholder="Sök namn, ort eller org.nr …"
          autoComplete="off"
          className={`${INPUT} min-w-0 flex-1 sm:max-w-md`}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls="bolagsfilter"
          onClick={() => setOpen((value) => !value)}
          className={`${BTN_QUIET} h-11 shadow-[inset_0_0_0_1px_var(--linje)] sm:hidden`}
        >
          Filter{activeCount > 0 ? ` (${activeCount})` : ""}
          <span aria-hidden="true" className={open ? "rotate-180" : ""}>
            ▾
          </span>
        </button>
      </div>

      <div
        id="bolagsfilter"
        className={`${open ? "flex" : "hidden"} flex-col gap-3 sm:flex`}
      >
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <FilterSelect
            id="filter-kommun"
            label="Kommun"
            allLabel="Alla kommuner"
            value={filters.kommun}
            options={options.kommuner}
            onChange={(kommun) => onChange({ ...filters, kommun })}
          />
          <FilterSelect
            id="filter-lan"
            label="Län"
            allLabel="Alla län"
            value={filters.lan}
            options={options.lan}
            onChange={(lan) => onChange({ ...filters, lan })}
          />
          <FilterSelect
            id="filter-bransch"
            label="Bransch"
            allLabel="Alla branscher"
            value={filters.bransch}
            options={options.branscher}
            onChange={(bransch) => onChange({ ...filters, bransch })}
          />
        </div>

        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="mb-1.5 text-xs text-ink-svag">Visa bara</legend>
          {SHOW_ONLY_KEYS.map((key) => {
            const pressed = filters.visa.includes(key);

            return (
              <button
                key={key}
                type="button"
                aria-pressed={pressed}
                onClick={() => toggleShowOnly(key)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors ${
                  pressed
                    ? "bg-hav-hinna font-medium text-hav shadow-[inset_0_0_0_1px_var(--hav)]"
                    : "text-ink-mild shadow-[inset_0_0_0_1px_var(--linje)] hover:bg-falt hover:text-ink"
                }`}
              >
                {SHOW_ONLY_LABELS[key]}
                <span className="font-mono text-xs tabular-nums text-ink-svag">
                  {options.visa[key]}
                </span>
              </button>
            );
          })}
        </fieldset>
      </div>

      <p
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-baseline gap-x-3 text-sm text-ink-mild"
      >
        <span>
          Visar <span className="tabular-nums">{shown}</span> av{" "}
          <span className="tabular-nums">{total}</span> bolag
        </span>
        {active ? (
          <button
            type="button"
            onClick={() =>
              onChange({ q: "", kommun: null, lan: null, bransch: null, visa: [] })
            }
            className="font-medium text-hav underline decoration-hav/30 underline-offset-4 hover:decoration-hav"
          >
            Rensa filter
          </button>
        ) : null}
      </p>
    </div>
  );
}
