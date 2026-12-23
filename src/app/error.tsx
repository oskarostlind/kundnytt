"use client";

import { useEffect } from "react";
import Link from "next/link";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui";

/**
 * Uppfångare för fel som inte hanterats någon annanstans.
 *
 * Utan den visar Next.js en engelsk standardsida i produktion, utan väg
 * tillbaka. Sidan säger med flit inte *vad* som gick fel: felmeddelanden från
 * databasen eller en källa kan innehålla anslutningssträngar och nycklar, och
 * det är inget en användare ska se.
 *
 * `digest` däremot visas. Det är en hashad identifierare Next.js sätter i
 * produktion och som går att söka på i Vercels loggar — så en användare som
 * hör av sig kan säga vilket fel det gällde utan att avslöja något.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Ohanterat fel i gränssnittet:", error);
  }, [error]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-papper px-6 py-16">
      <main className="w-full max-w-md rounded-2xl bg-ark p-8 text-center shadow-lyft sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Något gick fel
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Felet är loggat. Dina bevakningar och sparade nyheter är oförändrade —
          det här påverkar bara den här sidan.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" onClick={reset} className={BTN_PRIMARY}>
            Försök igen
          </button>
          <Link href="/dashboard" className={BTN_SECONDARY}>
            Till inkorgen
          </Link>
        </div>

        {error.digest && (
          <p className="mt-6 text-xs text-ink-svag">
            Felreferens:{" "}
            <code className="font-mono tabular-nums">{error.digest}</code>
          </p>
        )}
      </main>
    </div>
  );
}
