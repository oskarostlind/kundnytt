"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { CompanyNameRow } from "@/lib/companies/queries";
import { addPastedCompanies } from "@/lib/import/actions";
import { EMPTY_PASTE_STATE } from "@/lib/import/importState";
import { ALERT_ERROR, INPUT, TEXT_LINK } from "@/components/ui";

interface CompanySearchProps {
  companies: CompanyNameRow[];
  /**
   * `stor` är Starts huvudsak: stor ruta, träfflistan i flödet under och en
   * rad för att lägga till bolaget som inte finns. `liten` är bolagssidans
   * hopp till ett annat bolag: kompakt ruta, listan som en rullgardin.
   */
  size: "stor" | "liten";
  /** Bolaget som visas just nu — tas bort ur träffarna på bolagssidan. */
  currentId?: string;
}

const MAX_SUGGESTIONS = 8;

/**
 * Träffar på delsträng, med de som *börjar* på frågan först: den som skriver
 * "elm" menar Ekens Byggnadsfirma före Helmia, även om båda innehåller det.
 */
function matchCompanies(
  companies: CompanyNameRow[],
  query: string,
  currentId?: string,
): CompanyNameRow[] {
  const q = query.trim().toLocaleLowerCase("sv");

  if (!q) {
    return [];
  }

  const starts: CompanyNameRow[] = [];
  const contains: CompanyNameRow[] = [];

  for (const company of companies) {
    if (company.id === currentId) {
      continue;
    }

    const name = company.name.toLocaleLowerCase("sv");

    if (name.startsWith(q)) {
      starts.push(company);
    } else if (name.includes(q)) {
      contains.push(company);
    }
  }

  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

/**
 * Sökrutan — "vilket bolag ska du ringa?".
 *
 * En combobox över användarens egna bolag (ARIA 1.2-mönstret: fokus stannar
 * i rutan, `aria-activedescendant` pekar ut raden). Pil upp/ned flyttar,
 * Enter öppnar bolagets sida, Escape stänger. Ersätter bolagshoppet
 * (`CompanyQuickNav`) och är samma komponent på Start och på bolagssidan,
 * så att den beter sig likadant på båda ställena.
 *
 * Ingen träff på Start: en knapp lägger till bolaget direkt, genom samma
 * serverfunktion som välkomstsidan (`addPastedCompanies`). Enter gör det
 * inte — ett felstavat namn ska inte bli ett nytt bolag av ett tangenttryck.
 */
export function CompanySearch({ companies, size, currentId }: CompanySearchProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const listId = `${baseId}-lista`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [addState, addAction] = useActionState(addPastedCompanies, EMPTY_PASTE_STATE);

  const stor = size === "stor";
  const matches = matchCompanies(companies, query, currentId);
  const trimmed = query.trim();
  const showList = (stor || open) && matches.length > 0;
  const showAdd = stor && trimmed.length >= 2 && matches.length === 0;

  // Autofokus bara på desktop: på en telefon fäller fokus upp tangentbordet
  // över halva Start innan man ens sett flödet.
  useEffect(() => {
    if (stor && window.matchMedia("(min-width: 640px)").matches) {
      inputRef.current?.focus();
    }
  }, [stor]);

  useEffect(() => {
    if (stor || !open) {
      return;
    }

    const close = (event: MouseEvent) => {
      if (!holderRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", close);

    return () => document.removeEventListener("mousedown", close);
  }, [open, stor]);

  const goTo = (companyId: string) => {
    setOpen(false);
    router.push(`/dashboard/companies/${companyId}`);
  };

  const optionId = (index: number) => `${baseId}-rad-${index}`;
  const active = Math.min(activeIndex, Math.max(matches.length - 1, 0));

  const input = (
    <input
      ref={inputRef}
      id={`${baseId}-sok`}
      type="text"
      role="combobox"
      aria-expanded={showList}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={showList ? optionId(active) : undefined}
      value={query}
      onChange={(event) => {
        setQuery(event.target.value);
        setOpen(true);
        setActiveIndex(0);
      }}
      onFocus={() => setOpen(true)}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setOpen(true);
          setActiveIndex(Math.min(active + 1, matches.length - 1));
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setActiveIndex(Math.max(active - 1, 0));
        } else if (event.key === "Enter" && matches[active]) {
          event.preventDefault();
          goTo(matches[active].id);
        } else if (event.key === "Escape") {
          if (stor) {
            setQuery("");
          }
          setOpen(false);
        }
      }}
      placeholder={stor ? "Börja skriva ett bolagsnamn …" : "Sök annat bolag …"}
      autoComplete="off"
      spellCheck={false}
      className={
        stor
          ? "block w-full bg-transparent px-5 py-4 text-lg text-ink placeholder:text-ink-blek outline-none sm:text-xl"
          : `${INPUT} h-10 w-full sm:w-60`
      }
    />
  );

  const list = (
    <ul
      id={listId}
      role="listbox"
      aria-label="Dina bolag"
      className={
        stor
          ? "border-t border-linje-svag py-1"
          : "absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl bg-ark py-1 shadow-lyft"
      }
    >
      {matches.map((company, index) => (
        <li
          key={company.id}
          id={optionId(index)}
          role="option"
          aria-selected={index === active}
          // mousedown och inte click: en click hinner blura rutan först, och
          // på bolagssidan stänger blurren listan innan klicket landar.
          onMouseDown={(event) => {
            event.preventDefault();
            goTo(company.id);
          }}
          onMouseEnter={() => setActiveIndex(index)}
          className={`flex cursor-pointer items-baseline gap-3 transition-colors ${
            stor ? "px-5 py-3" : "px-3.5 py-2"
          } ${index === active ? "bg-hav-hinna" : ""}`}
        >
          <span
            className={`min-w-0 truncate font-medium text-ink ${
              stor ? "text-base" : "text-sm"
            }`}
          >
            {company.name}
          </span>
          {company.municipality ? (
            <span className="shrink-0 text-sm text-ink-svag">
              {company.municipality}
            </span>
          ) : null}
          {stor && index === active ? (
            <span
              aria-hidden="true"
              className="ml-auto hidden shrink-0 font-mono text-xs text-hav sm:inline"
            >
              ↵
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );

  if (!stor) {
    return (
      <div ref={holderRef} className="relative w-full sm:w-auto">
        <label htmlFor={`${baseId}-sok`} className="sr-only">
          Hoppa till ett annat bolag
        </label>
        {input}
        {showList ? list : null}
      </div>
    );
  }

  return (
    <div ref={holderRef} className="flex flex-col gap-3">
      <label htmlFor={`${baseId}-sok`} className="text-sm text-ink-mild sm:text-base">
        Skriv namnet så får du det senaste om bolaget — nyheter,
        rekryteringar och upphandlingar.
      </label>
      {/* Rutan och träfflistan är ett ark: listan hör till rutan, inte till
          sidan under den. Hav-ringen markerar att det här är sidans enda
          inmatning. */}
      <div className="overflow-hidden rounded-xl bg-ark shadow-[0_0_0_1.5px_var(--hav),var(--skugga-lyft)]">
        {input}
        {showList ? list : null}
        {showAdd ? (
          <form
            action={addAction}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-linje-svag px-5 py-3 text-sm text-ink-mild"
          >
            <input type="hidden" name="namn" value={trimmed} />
            <span>Hittar du inte bolaget?</span>
            <SubmitButton
              pendingLabel="Lägger till och letar nyheter …"
              className={`${TEXT_LINK} min-h-10 text-left`}
            >
              Lägg till «{trimmed}»
            </SubmitButton>
          </form>
        ) : null}
      </div>
      {addState.status === "error" && addState.error ? (
        <p role="alert" className={ALERT_ERROR}>
          {addState.error}
        </p>
      ) : null}
    </div>
  );
}
