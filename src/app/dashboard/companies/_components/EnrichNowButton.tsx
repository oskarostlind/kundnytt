"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { enrichCompanyNow } from "@/lib/enrichment/actions";
import { BTN_SECONDARY } from "@/components/ui";

interface EnrichNowButtonProps {
  companyId: string;
}

/**
 * "Hämta bolagsfakta nu" — berikningen utan att vänta på nattkörningen.
 *
 * Beskedet vid saknat organisationsnummer förklarar *varför* rutan förblir
 * gles: registerkällorna söker på org.nr, och det får vi i dag bara via
 * bolagets jobbannonser. Utan förklaringen ser knappen trasig ut för precis
 * de små bolag där den oftast inte kan göra mer.
 */
export function EnrichNowButton({ companyId }: EnrichNowButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const run = (): void => {
    setMessage(null);
    setIsError(false);

    startTransition(async () => {
      const result = await enrichCompanyNow(companyId);

      if (!result.success) {
        setIsError(true);
        setMessage(result.error ?? "Något gick fel.");
        return;
      }

      setMessage(
        result.orgNumberMissing
          ? "Klart — men bolagets organisationsnummer är inte känt ännu, så " +
              "registeruppgifterna väntar. Det hittas automatiskt när bolaget " +
              "annonserar på Platsbanken."
          : "Klart — uppgifterna är uppdaterade.",
      );
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={run}
        disabled={isPending}
        className={`${BTN_SECONDARY} h-10! disabled:cursor-not-allowed disabled:opacity-70`}
      >
        {isPending ? (
          <>
            <span
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
              aria-hidden="true"
            />
            Hämtar...
          </>
        ) : (
          "Hämta bolagsfakta nu"
        )}
      </button>

      {message ? (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs ${isError ? "text-rost" : "text-ink-mild"}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
