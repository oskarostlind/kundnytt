"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CompanyFilterBar } from "@/app/dashboard/companies/_components/CompanyFilterBar";
import {
  buildFilterOptions,
  filterCompanies,
  parseCompanyFilters,
  serializeCompanyFilters,
  type CompanyFilters,
} from "@/lib/companies/companyFilters";
import type { CompanyIndexRow } from "@/lib/companies/queries";
import { formatRelativeSv } from "@/lib/utils/relativeTime";
import { BYLINE, CARD, KICKER } from "@/components/ui";

/**
 * Mina bolag — alla bolag som en sökbar, sorterbar lista.
 */

function latestDate(company: CompanyIndexRow): Date | null {
  const item = company.latestItem;

  return item ? (item.publishedAt ?? item.createdAt) : null;
}

/** Skrivsättet med bindestreck. Databasen garanterar tio siffror (Luhn-
    validerat vid inläsning), men ett värde som ändå avviker skrivs ut som
    det är hellre än att stympas. */
function formatOrgnr(orgNumber: string): string {
  return orgNumber.length === 10
    ? `${orgNumber.slice(0, 6)}-${orgNumber.slice(6)}`
    : orgNumber;
}

type SortKey = "namn" | "orgnr" | "kommun" | "senaste";
type SortDir = "asc" | "desc";

/** Nyaste nyheten överst som förval — överblicken börjar där det hänt något. */
const DEFAULT_DIR: Record<SortKey, SortDir> = {
  namn: "asc",
  orgnr: "asc",
  kommun: "asc",
  senaste: "desc",
};

interface SortState {
  key: SortKey;
  dir: SortDir;
}

interface SortHeaderProps {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  className?: string;
}

function SortHeader({ label, sortKey, sort, onSort, className }: SortHeaderProps) {
  const active = sort.key === sortKey;

  return (
    <th
      scope="col"
      aria-sort={
        active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined
      }
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`${KICKER} inline-flex items-center gap-1 transition-colors hover:text-ink`}
      >
        {label}
        {/* Osynlig pil på inaktiva kolumner, så att rubriken inte hoppar i
            sidled när sorteringen byter kolumn. */}
        <span
          aria-hidden="true"
          className={active ? "text-hav" : "text-transparent"}
        >
          {active && sort.dir === "asc" ? "▲" : "▼"}
        </span>
      </button>
    </th>
  );
}

interface CompanyIndexProps {
  companies: CompanyIndexRow[];
  /** Serverns "nu" i millisekunder — de relativa datumen räknas en gång per
      sidvisning, inte per omrendering, och server- och klientrendering blir
      identiska (ingen hydreringsglipa). */
  now: number;
}

export function CompanyIndex({ companies, now }: CompanyIndexProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [sort, setSort] = useState<SortState>({ key: "senaste", dir: "desc" });

  const nowDate = new Date(now);

  // Filtren läses ur adressen och skrivs tillbaka dit — inget eget
  // tillstånd. Då överlever de omladdning, går att dela, och bakåtknappen
  // ångrar ett menyval. Next synkar `useSearchParams` med
  // `history.pushState`/`replaceState` utan ny serverrendering.
  const filters = useMemo(() => parseCompanyFilters(searchParams), [searchParams]);
  const options = useMemo(() => buildFilterOptions(companies), [companies]);

  const writeFilters = (next: CompanyFilters, mode: "push" | "replace") => {
    const query = serializeCompanyFilters(next);
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;

    // Fritexten ersätter historiken (ett steg per tangent vore oanvändbart),
    // menyval och knappar lägger till ett steg som bakåtknappen kan ångra.
    if (mode === "push") {
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(null, "", url);
    }
  };

  const visibleCompanies = useMemo(() => {
    const filtered = filterCompanies(companies, filters);

    const direction = sort.dir === "asc" ? 1 : -1;

    const sortValue = (company: CompanyIndexRow): string | number | null => {
      switch (sort.key) {
        case "namn":
          return company.name;
        case "orgnr":
          return company.orgNumber;
        case "kommun":
          return company.municipality;
        case "senaste":
          return latestDate(company)?.getTime() ?? null;
      }
    };

    return filtered.slice().sort((a, b) => {
      const aValue = sortValue(a);
      const bValue = sortValue(b);

      // Tomma värden sist oavsett riktning — "saknar org.nr" är inte ett
      // sorteringsvärde, det är frånvaron av ett.
      if (aValue === null && bValue === null) {
        return a.name.localeCompare(b.name, "sv");
      }
      if (aValue === null) {
        return 1;
      }
      if (bValue === null) {
        return -1;
      }

      const comparison =
        typeof aValue === "number" && typeof bValue === "number"
          ? aValue - bValue
          : String(aValue).localeCompare(String(bValue), "sv");

      return comparison !== 0
        ? direction * comparison
        : a.name.localeCompare(b.name, "sv");
    });
  }, [companies, filters, sort]);

  const toggleSort = (key: SortKey) => {
    setSort((previous) =>
      previous.key === key
        ? { key, dir: previous.dir === "asc" ? "desc" : "asc" }
        : { key, dir: DEFAULT_DIR[key] },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <CompanyFilterBar
        filters={filters}
        options={options}
        shown={visibleCompanies.length}
        total={companies.length}
        onText={(q) => writeFilters({ ...filters, q }, "replace")}
        onChange={(next) => writeFilters(next, "push")}
      />

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-linje">
              <SortHeader
                label="Bolag"
                sortKey="namn"
                sort={sort}
                onSort={toggleSort}
                className="py-3 pl-5 pr-4"
              />
              <SortHeader
                label="Org.nr"
                sortKey="orgnr"
                sort={sort}
                onSort={toggleSort}
                className="hidden px-4 py-3 sm:table-cell"
              />
              <SortHeader
                label="Kommun"
                sortKey="kommun"
                sort={sort}
                onSort={toggleSort}
                className="hidden px-4 py-3 sm:table-cell"
              />
              <SortHeader
                label="Senaste nyhet"
                sortKey="senaste"
                sort={sort}
                onSort={toggleSort}
                className="py-3 pl-4 pr-5"
              />
            </tr>
          </thead>
          <tbody>
            {visibleCompanies.map((company) => {
              const latest = latestDate(company);

              return (
                <tr
                  key={company.id}
                  onClick={() =>
                    router.push(`/dashboard/companies/${company.id}`)
                  }
                  className="cursor-pointer border-t border-linje-svag transition-colors first:border-t-0 hover:bg-hav-hinna"
                >
                  <td className="py-3 pl-5 pr-4">
                    <span className="flex items-center gap-2">
                      {/* Riktig länk i cellen, inte bara rad-klicket: den ger
                          tangentbordsväg, mittenklick och rätt semantik. */}
                      <Link
                        href={`/dashboard/companies/${company.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="font-medium text-ink transition-colors hover:text-hav"
                      >
                        {company.name}
                      </Link>
                    </span>
                  </td>
                  {/* Org.nr och kommun döljs på telefon: namn och senaste
                      nyhet är det man letar efter där, och fyra kolumner på
                      390 px klippte bort just den senaste nyheten. */}
                  <td className={`hidden whitespace-nowrap px-4 py-3 sm:table-cell ${BYLINE}`}>
                    {company.orgNumber ? (
                      formatOrgnr(company.orgNumber)
                    ) : (
                      <span className="text-ink-blek">—</span>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 text-sm text-ink-mild sm:table-cell">
                    {company.municipality ?? (
                      <span className="text-ink-blek">—</span>
                    )}
                  </td>
                  <td className="py-3 pl-4 pr-5">
                    {latest === null ? (
                      <span className="whitespace-nowrap font-mono text-xs text-ink-blek">
                        inga nyheter ännu
                      </span>
                    ) : (
                      <>
                        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-ink-svag">
                          {formatRelativeSv(latest, nowDate)}
                        </span>
                        {company.latestItem ? (
                          <span className="mt-0.5 block max-w-[24ch] truncate sm:max-w-[36ch] text-xs text-ink-svag">
                            {company.latestItem.title}
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {visibleCompanies.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-5 py-10 text-center text-sm text-ink-mild"
                >
                  Inga bolag matchar filtren.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
