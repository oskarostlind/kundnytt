"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { searchNewsForPortfolio } from "@/lib/companies/actions";
import { BTN_SECONDARY } from "@/components/ui";

/**
 * "Leta nyheter för alla" — hela portföljen i ett klick.
 *
 * Knappen lovar inte att allt hinns med. Serverfunktionen kör med samma
 * tidsbudget som morgonkörningen och rapporterar hur många bolag som inte
 * hanns med — och det står i beskedet, eftersom en tyst avkortning ser ut som
 * att bolagen saknar nyheter.
 */

function formatResult(
  searched: number,
  created: number,
  skippedForTime: number,
): string {
  if (searched === 0) {
    return "Alla bolag söktes nyss — inget nytt att hämta just nu.";
  }

  const bolag = searched === 1 ? "1 bolag" : `${searched} bolag`;
  const artiklar =
    created === 0
      ? "Inga nya artiklar"
      : created === 1
        ? "1 ny artikel"
        : `${created} nya artiklar`;

  const rest =
    skippedForTime > 0
      ? ` ${skippedForTime} bolag hanns inte med den här gången — de söks i morgonens körning, eller när du klickar igen.`
      : "";

  return `Sökte ${bolag}. ${artiklar}.${rest}`;
}

export function PortfolioSearchButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleSearch = (): void => {
    setMessage(null);
    setIsError(false);

    startTransition(async () => {
      const result = await searchNewsForPortfolio();

      if (result.success) {
        setIsError(false);
        setMessage(
          formatResult(result.searched, result.created, result.skippedForTime),
        );
        router.refresh();
        return;
      }

      setIsError(true);
      setMessage(result.error ?? "Sökningen misslyckades.");
    });
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={handleSearch}
        disabled={isPending}
        className={`${BTN_SECONDARY} h-10! disabled:cursor-not-allowed disabled:opacity-70`}
      >
        {isPending ? (
          <>
            <span
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
              aria-hidden="true"
            />
            Söker igenom alla bolag...
          </>
        ) : (
          "Leta nyheter för alla"
        )}
      </button>

      {isPending ? (
        <p className="text-xs text-ink-svag">
          Det tar en stund när du har många bolag. Lämna sidan öppen.
        </p>
      ) : null}

      {message ? (
        <p
          role="status"
          aria-live="polite"
          className={`max-w-prose text-sm ${isError ? "text-rost" : "text-ink-mild"}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
