"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  searchOrgNumberCandidates,
  setCompanyOrgNumber,
  type CandidateState,
} from "@/lib/companies/orgNumberActions";
import { formatCompanyName } from "@/lib/companies/companyName";
import type { ScbCandidate } from "@/lib/enrichment/scb";
import { formatOrgNumber, normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, INPUT } from "@/components/ui";

/**
 * Peka ut rätt bolag hos SCB.
 *
 * Här är det en människa som väljer, och då är tvetydigheten inte ett problem
 * utan själva informationen — därför visas kommun och status per rad, så att
 * en avregistrerad namne går att skilja från det bolag man menar.
 *
 * En fråga i taget mot SCB, med en paus efter sista tangenttrycket. Tjänsten
 * tål tio anrop per tio sekunder, och en sökning per tecken hade ätit upp
 * takten på ett par ord.
 *
 * Panelen ligger i eget skikt över faktarutan och är precis så bred som
 * kortet. Den inbäddade varianten trängdes med värdet den hörde till: en
 * lista med kommunnamn och statusetiketter får inte plats i en tabellcell,
 * och gjorde raden "Org.nr" oläsbar just när den behövde läsas.
 */

const DEBOUNCE_MS = 450;

interface OrgNumberPickerProps {
  companyId: string;
  companyName: string;
  /** Satt när bolaget redan har ett nummer — då är det här ett byte. */
  currentOrgNumber: string | null;
}

export function OrgNumberPicker({
  companyId,
  companyName,
  currentOrgNumber,
}: OrgNumberPickerProps) {
  const router = useRouter();
  const listId = useId();
  const titleId = useId();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(companyName);
  // Svaret bär frågan det gäller. Utan den kopplingen skulle listan visa
  // föregående frågas träffar under pausen medan nästa skickas — och det ser
  // ut som ett fel just när användaren skriver om sig till rätt namn.
  const [result, setResult] = useState<{
    query: string;
    state: CandidateState;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  // Markeringen bär sin fråga, av samma skäl som svaret gör det: byter man
  // sökord ska markeringen börja om på första raden. Att i stället nollställa
  // den i en effekt vore ett synkront tillståndsbyte mitt i en rendering.
  const [markerad, setMarkerad] = useState({ query: "", index: 0 });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Räknare i stället för AbortController: serveråtgärder går inte att
  // avbryta, men ett svar som hunnit bli inaktuellt ska inte skriva över ett
  // nyare. Den som skriver fort ska se sista frågans svar, inte den snabbaste.
  const senaste = useRef(0);

  const trimmed = query.trim();
  const pasted = normalizeOrgNumber(trimmed);
  // Ett org.nr i rutan är ingen namnsökning — då är svaret redan givet.
  const shouldSearch = trimmed.length >= 3 && pasted === null;

  const stang = useCallback(() => {
    setOpen(false);
    setMessage(null);
    // Fokus tillbaka dit det kom ifrån. Annars hamnar tabbordningen överst på
    // sidan när panelen försvinner.
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const utanfor = (event: PointerEvent): void => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setMessage(null);
      }
    };

    const tangent = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        stang();
      }
    };

    document.addEventListener("pointerdown", utanfor);
    document.addEventListener("keydown", tangent);

    return () => {
      document.removeEventListener("pointerdown", utanfor);
      document.removeEventListener("keydown", tangent);
    };
  }, [open, stang]);

  useEffect(() => {
    // Ingen setState här. Att skriva state synkront i en effekt kedjar
    // renderingar; villkoren avgör i stället vad som *visas* längre ned.
    if (!open || !shouldSearch) {
      return;
    }

    const id = ++senaste.current;
    const timer = setTimeout(() => {
      setSearching(true);

      void searchOrgNumberCandidates(companyId, trimmed)
        .then((svar) => {
          if (id === senaste.current) {
            setResult({ query: trimmed, state: svar });
          }
        })
        .finally(() => {
          if (id === senaste.current) {
            setSearching(false);
          }
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [open, trimmed, shouldSearch, companyId]);

  const spara = (orgNr: string): void => {
    setMessage(null);

    startSaving(async () => {
      const svar = await setCompanyOrgNumber(companyId, orgNr);

      if (!svar.success) {
        setMessage(svar.error ?? "Något gick fel.");
        return;
      }

      setOpen(false);
      router.refresh();
    });
  };

  // Knappen ser likadan ut öppen som stängd — den är panelens ankare, och en
  // knapp som byter skepnad under handen känns som två knappar.
  const triggerKlass = currentOrgNumber
    ? `${BTN_QUIET} h-8! px-2.5! text-xs!`
    : `${BTN_SECONDARY} h-9! w-full text-sm`;
  const triggerText = currentOrgNumber
    ? "Byt bolag"
    : "Ange organisationsnummer";

  if (!open) {
    return (
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={false}
        onClick={() => setOpen(true)}
        className={triggerKlass}
      >
        {triggerText}
      </button>
    );
  }

  // Bara svaret som hör till frågan i rutan visas.
  const visat = shouldSearch && result?.query === trimmed ? result.state : null;
  const kandidater = visat?.state === "ok" && !searching ? visat.candidates : [];
  const aktiv =
    markerad.query === trimmed
      ? Math.min(markerad.index, Math.max(kandidater.length - 1, 0))
      : 0;

  const flytta = (steg: number): void => {
    if (kandidater.length === 0) {
      return;
    }

    setMarkerad({
      query: trimmed,
      index: (aktiv + steg + kandidater.length) % kandidater.length,
    });
  };

  const tangentbord = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      flytta(1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      flytta(-1);
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();

      // Ett inklistrat nummer behöver ingen lista — det är redan svaret.
      if (pasted) {
        spara(pasted);
        return;
      }

      const vald = kandidater[aktiv];

      if (vald) {
        spara(vald.orgNr);
      }
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={true}
        onClick={stang}
        className={`${triggerKlass} bg-falt`}
      >
        {triggerText}
      </button>

      <div
        role="dialog"
        aria-labelledby={titleId}
        className="absolute left-0 top-full z-30 mt-2 w-full min-w-[17rem] rounded-xl border border-linje-svag bg-ark p-4 shadow-lyft"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="text-sm font-semibold text-ink">
              Välj bolag hos SCB
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-mild">
              Numret styr vilka uppgifter som hämtas. Sök på namnet, eller
              klistra in organisationsnumret direkt.
            </p>
          </div>

          <button
            type="button"
            onClick={stang}
            aria-label="Stäng"
            className="-mr-1.5 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm leading-none text-ink-svag transition-colors hover:bg-falt hover:text-ink"
          >
            ✕
          </button>
        </div>

        <input
          type="search"
          role="combobox"
          aria-expanded={kandidater.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Sök bolag hos SCB"
          aria-activedescendant={
            kandidater.length > 0 ? `${listId}-${aktiv}` : undefined
          }
          value={query}
          autoFocus
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={tangentbord}
          placeholder="Bolagsnamn eller 556000-9994"
          className={`${INPUT} mt-3 h-10!`}
        />

        {pasted ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => spara(pasted)}
            className={`${BTN_PRIMARY} mt-3 h-10! w-full text-sm`}
          >
            {saving ? "Sparar..." : `Använd ${formatOrgNumber(pasted)}`}
          </button>
        ) : null}

        <div className="mt-3">
          {searching ? (
            <Laddar />
          ) : !shouldSearch && !pasted ? (
            <Besked>
              Skriv minst tre tecken av bolagsnamnet — eller klistra in
              organisationsnumret.
            </Besked>
          ) : visat?.state === "unavailable" ? (
            <Besked>
              Sökningen mot SCB är inte påslagen. Klistra in organisationsnumret
              så länge — det fungerar ändå.
            </Besked>
          ) : visat?.state === "error" ? (
            <Besked ton="fel">{visat.message}</Besked>
          ) : visat?.state === "ok" && visat.candidates.length === 0 ? (
            <Besked>
              Inga träffar. Prova ett kortare namn, eller klistra in
              organisationsnumret.
            </Besked>
          ) : kandidater.length > 0 ? (
            <>
              <ul
                id={listId}
                role="listbox"
                aria-label="Träffar hos SCB"
                className="-mx-1.5 max-h-64 overflow-y-auto px-1.5"
              >
                {kandidater.map((kandidat, index) => (
                  <Kandidatrad
                    key={kandidat.orgNr}
                    id={`${listId}-${index}`}
                    kandidat={kandidat}
                    basta={index === 0}
                    markerad={index === aktiv}
                    sparar={saving}
                    onHover={() => setMarkerad({ query: trimmed, index })}
                    onValj={() => spara(kandidat.orgNr)}
                  />
                ))}
              </ul>
              <p className="mt-2 px-2.5 font-mono text-[10px] text-ink-blek">
                ↑↓ bläddra · Enter väljer · Esc stänger
              </p>
            </>
          ) : null}
        </div>

        {message ? (
          <p role="alert" className="mt-3 text-xs leading-relaxed text-rost">
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Besked i stället för lista — samma yta som faktarutans väntetexter. */
function Besked({
  children,
  ton,
}: {
  children: React.ReactNode;
  ton?: "fel";
}) {
  return (
    <p
      className={`rounded-lg bg-falt px-3 py-2.5 text-xs leading-relaxed ${
        ton === "fel" ? "text-rost" : "text-ink-mild"
      }`}
    >
      {children}
    </p>
  );
}

/**
 * Väntan får samma form som svaret.
 *
 * Tre skuggrader i stället för en textrad: panelen hoppar inte till när
 * träffarna kommer, och det syns direkt att det som laddas *är* en lista.
 */
function Laddar() {
  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        Söker hos SCB
      </p>
      <ul aria-hidden="true" className="flex flex-col gap-1">
        {[0, 1, 2].map((rad) => (
          <li key={rad} className="animate-pulse px-2.5 py-2">
            <span className="block h-3 w-2/5 rounded bg-falt" />
            <span className="mt-1.5 block h-2.5 w-3/5 rounded bg-falt" />
          </li>
        ))}
      </ul>
    </>
  );
}

function Kandidatrad({
  id,
  kandidat,
  basta,
  markerad,
  sparar,
  onHover,
  onValj,
}: {
  id: string;
  kandidat: ScbCandidate;
  basta: boolean;
  markerad: boolean;
  sparar: boolean;
  onHover: () => void;
  onValj: () => void;
}) {
  return (
    <li role="presentation">
      <button
        id={id}
        role="option"
        aria-selected={markerad}
        tabIndex={-1}
        type="button"
        disabled={sparar}
        onMouseEnter={onHover}
        onClick={onValj}
        ref={(el) => {
          if (markerad) {
            el?.scrollIntoView({ block: "nearest" });
          }
        }}
        className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors disabled:opacity-60 ${
          markerad ? "bg-falt" : "hover:bg-falt"
        }`}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* SCB svarar med versaler. Namnet sänks för läsbarheten; numret
              under är oförändrat, och det är numret som sparas. */}
          <span className="text-sm font-medium leading-snug text-ink">
            {formatCompanyName(kandidat.namn)}
          </span>
          {basta ? (
            <span className="rounded-full bg-hav-hinna px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-hav">
              närmast
            </span>
          ) : null}
          {/* Statusen står ut när bolaget INTE är verksamt. En avregistrerad
              namne är den vanligaste fällan i en namnlista, och den ska synas
              utan att man läser finstilt. */}
          {kandidat.status && !kandidat.aktiv ? (
            <span className="rounded-full bg-rost-hinna px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-rost">
              {kandidat.status}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-ink-svag">
          {visaOrgNr(kandidat.orgNr)}
          {kandidat.kommun ? ` · ${kandidat.kommun}` : ""}
        </span>
      </button>
    </li>
  );
}

/**
 * SCB:s nummer är tio siffror utan bindestreck. Går det mot förmodan inte att
 * normalisera visas det oförändrat — en rad som inte går att formatera är
 * fortfarande en rad användaren kan känna igen.
 */
function visaOrgNr(raw: string): string {
  const normalized = normalizeOrgNumber(raw);

  return normalized ? formatOrgNumber(normalized) : raw;
}
