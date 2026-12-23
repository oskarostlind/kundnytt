"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { addPastedCompanies } from "@/lib/import/actions";
import { EMPTY_PASTE_STATE } from "@/lib/import/importState";
import { ALERT_ERROR, BTN_PRIMARY, TEXT_LINK } from "@/components/ui";

interface AddCompaniesFormProps {
  /** Raden om vad som ingår — räknad på servern ur planen, aldrig hårdkodad. */
  capacityNote: string | null;
}

function countLines(text: string): number {
  return text.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
}

/**
 * Ett namn per rad, en knapp. Samma formulär för första gången och för
 * "Lägg till bolag" — skillnaden är bara rubriken runt det.
 *
 * Antalet i knappen räknas live: "Börja bevaka 3 bolag" säger vad som
 * kommer att hända innan man trycker, och en tom ruta ger en knapp som inte
 * går att trycka på i stället för ett felmeddelande efteråt.
 *
 * Väntläget är långt med flit: efter sparningen söks bolagen direkt (se
 * `addPastedCompanies`), och för en lista på tjugo bolag tar det en stund.
 * Texten säger vad som pågår, så att väntan inte ser ut som ett fel.
 */
export function AddCompaniesForm({ capacityNote }: AddCompaniesFormProps) {
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState(
    addPastedCompanies,
    EMPTY_PASTE_STATE,
  );
  const count = countLines(text);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="bolagsnamn" className="text-sm font-semibold text-ink">
        Dina bolag
      </label>
      <textarea
        id="bolagsnamn"
        name="namn"
        rows={7}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={"Ekens Byggnadsfirma AB\nFjällbyns Buss AB\nMaskinservice i Exempelby AB"}
        aria-describedby="bolagsnamn-hjalp"
        disabled={pending}
        className="block w-full resize-y rounded-xl bg-ark px-4 py-3.5 text-base leading-relaxed text-ink shadow-[0_0_0_1.5px_var(--hav),var(--skugga-lyft)] outline-none placeholder:text-ink-blek disabled:opacity-70 sm:text-[17px]"
      />

      {state.status === "error" && state.error ? (
        <p role="alert" className={ALERT_ERROR}>
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button
          type="submit"
          disabled={count === 0 || pending}
          aria-busy={pending}
          className={`${BTN_PRIMARY} h-12 px-6 text-base disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {pending ? (
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : null}
          {count === 0
            ? "Börja bevaka"
            : `Börja bevaka ${count} bolag`}
        </button>
        <Link
          href="/dashboard/companies/import"
          className={`${TEXT_LINK} inline-flex min-h-11 items-center text-[15px]`}
        >
          eller ladda upp kundlistan från Excel
        </Link>
      </div>

      <p role="status" aria-live="polite" className="text-sm text-ink-mild">
        {pending ? "Letar nyheter om dina bolag … det tar oftast under en minut." : ""}
      </p>

      <p id="bolagsnamn-hjalp" className="text-[13px] text-ink-svag">
        Du kan lägga till och ta bort bolag när du vill.
        {capacityNote ? ` ${capacityNote}` : ""}
      </p>
    </form>
  );
}
