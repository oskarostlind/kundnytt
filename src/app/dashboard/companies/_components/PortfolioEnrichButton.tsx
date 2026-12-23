"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  enrichPortfolioBatch,
  getPortfolioEnrichmentQueue,
} from "@/lib/enrichment/actions";
import { BTN_QUIET, BTN_SECONDARY } from "@/components/ui";

/**
 * "Leta bolagsuppgifter för alla" — registerberikningen för hela portföljen,
 * på begäran och med progress.
 *
 * Klienten betar av kön i småbatchar i stället för ett enda serveranrop:
 * en serveraktion får inte leva så länge som hela svepet tar, och batcharna
 * är dessutom det som gör progressvisningen sann — räknaren står för bolag
 * som faktiskt är klara, inte för en gissad andel av en tyst väntan.
 */

interface Totals {
  processed: number;
  failed: number;
  municipalitiesSet: number;
}

function formatDone(totals: Totals, queued: number): string {
  const bolag =
    totals.processed === 1 ? "1 bolag" : `${totals.processed} bolag`;
  const kommuner =
    totals.municipalitiesSet === 0
      ? "inga kommuner kunde fyllas i"
      : totals.municipalitiesSet === 1
        ? "1 fick kommun och registerdata"
        : `${totals.municipalitiesSet} fick kommun och registerdata`;
  const rest =
    totals.processed < queued
      ? ` Resterande ${queued - totals.processed} tas när du kör igen.`
      : "";
  const fel = totals.failed > 0 ? ` ${totals.failed} misslyckades.` : "";

  return `Klart: ${bolag} uppdaterade, ${kommuner}.${fel}${rest}`;
}

export function PortfolioEnrichButton() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  // Ref och inte state: avbrytningen läses inuti en pågående loop, och en
  // state-läsning där ser bara värdet från när loopen startade.
  const cancelled = useRef(false);

  const run = async (): Promise<void> => {
    setMessage(null);
    setIsError(false);
    cancelled.current = false;
    setRunning(true);

    try {
      const queue = await getPortfolioEnrichmentQueue();

      if (!queue.success) {
        setIsError(true);
        setMessage(queue.error ?? "Kunde inte läsa dina bolag.");
        return;
      }

      if (queue.companyIds.length === 0) {
        setMessage("Alla bolag har redan sina registeruppgifter.");
        return;
      }

      setProgress({ done: 0, total: queue.companyIds.length });

      const totals: Totals = { processed: 0, failed: 0, municipalitiesSet: 0 };
      const BATCH = 4;

      for (let i = 0; i < queue.companyIds.length; i += BATCH) {
        if (cancelled.current) {
          break;
        }

        const result = await enrichPortfolioBatch(
          queue.companyIds.slice(i, i + BATCH),
        );

        if (!result.success) {
          setIsError(true);
          setMessage(result.error ?? "Berikningen avbröts av ett fel.");
          return;
        }

        totals.processed += result.processed;
        totals.failed += result.failed;
        totals.municipalitiesSet += result.municipalitiesSet;
        setProgress({
          done: Math.min(i + BATCH, queue.companyIds.length),
          total: queue.companyIds.length,
        });
      }

      setMessage(
        cancelled.current
          ? `Avbrutet efter ${totals.processed} bolag — det som hann köras är sparat.`
          : formatDone(totals, queue.companyIds.length),
      );
      router.refresh();
    } finally {
      setRunning(false);
    }
  };

  const percent =
    progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={run}
          disabled={running}
          className={`${BTN_SECONDARY} h-10! disabled:cursor-not-allowed disabled:opacity-70`}
        >
          {running ? (
            <>
              <span
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
                aria-hidden="true"
              />
              Hämtar bolagsuppgifter...
            </>
          ) : (
            "Leta bolagsuppgifter för alla"
          )}
        </button>
        {running ? (
          <button
            type="button"
            onClick={() => {
              cancelled.current = true;
            }}
            className={BTN_QUIET}
          >
            Avbryt
          </button>
        ) : null}
      </div>

      {running && progress.total > 0 ? (
        <div className="w-full max-w-xs">
          <p className="font-mono text-xs tabular-nums text-ink-svag">
            {progress.done} av {progress.total} bolag
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            className="mt-1 h-1 overflow-hidden rounded-full bg-falt"
          >
            <div
              className="h-full rounded-full bg-hav transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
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
