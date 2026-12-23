"use client";

import { useRouter } from "next/navigation";
import { useTransition, useState } from "react";
import { searchNewsForCompany } from "@/lib/companies/actions";
import { BTN_SECONDARY } from "@/components/ui";

/**
 * Manuell nyhetssökning för ett bolag.
 */

export interface NewsSearchState {
  search: () => void;
  isPending: boolean;
  message: string | null;
  isError: boolean;
}

/**
 * Beskeden talar om vad som hände för användaren, inte för utvecklaren.
 *
 * Den tidigare texten vid noll träffar bad användaren "kontrollera
 * GNEWS_API_KEY och SCRAPINGBEE_API_KEY" — namnen på våra miljövariabler, i en
 * vy som en kund betalar för. Ett tomt sökresultat är dessutom det normala
 * utfallet för ett bolag med tjugo anställda: de flesta morgnar händer
 * ingenting, och det ska låta lugnt.
 */
function formatResultMessage(created: number, found: number): string {
  if (created === 0 && found === 0) {
    return "Inga nyheter just nu. Vi letar igen varje morgon.";
  }

  if (created === 0) {
    return "Redan uppdaterad — inget nytt sedan förra sökningen.";
  }

  if (created === 1) {
    return "1 ny artikel sparad.";
  }

  return `${created} nya artiklar sparade.`;
}

export function useCompanyNewsSearch(companyId: string): NewsSearchState {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const search = (): void => {
    setMessage(null);
    setIsError(false);

    startTransition(async () => {
      const result = await searchNewsForCompany(companyId);

      if (result.success) {
        setIsError(false);
        setMessage(formatResultMessage(result.created, result.found));
        router.refresh();
        return;
      }

      setIsError(true);
      setMessage(result.error ?? "Sökningen misslyckades.");
    });
  };

  return { search, isPending, message, isError };
}

interface NewsSearchButtonProps {
  state: NewsSearchState;
  /** Läses upp av skärmläsare, där knappens text ensam inte säger vilket bolag. */
  companyName: string;
}

/**
 * Bara knappen. Sekundär, inte gran: grönt är reserverat för "Godkänn". `h-10!`
 * krävs för att vinna över konstantens `h-11` i den genererade CSS-ordningen.
 */
export function NewsSearchButton({
  state,
  companyName,
}: NewsSearchButtonProps) {
  return (
    <button
      type="button"
      onClick={state.search}
      disabled={state.isPending}
      aria-label={`Leta nyheter om ${companyName}`}
      className={`${BTN_SECONDARY} h-10! disabled:cursor-not-allowed disabled:opacity-70`}
    >
      {state.isPending ? (
        <>
          <span
            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
            aria-hidden="true"
          />
          Söker...
        </>
      ) : (
        "Leta nyheter nu"
      )}
    </button>
  );
}

interface CompanyNewsSearchButtonProps {
  companyId: string;
  companyName: string;
}

/** Knapp med beskedet under sig. Används på bolagets egen sida. */
export function CompanyNewsSearchButton({
  companyId,
  companyName,
}: CompanyNewsSearchButtonProps) {
  const state = useCompanyNewsSearch(companyId);

  return (
    <div className="flex flex-col items-start gap-2">
      <NewsSearchButton state={state} companyName={companyName} />

      {state.message ? (
        <p
          role="status"
          aria-live="polite"
          className={`text-sm ${state.isError ? "text-rost" : "text-ink-mild"}`}
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
