"use client";

import { useState } from "react";
import { exportAccountData } from "@/lib/account/actions";
import { ALERT_ERROR, BTN_SECONDARY } from "@/components/ui";

/**
 * Dataportabilitet — GDPR artikel 20.
 *
 * Filen byggs i webbläsaren ur server-actionens svar i stället för att gå via
 * en nedladdningsendpoint. Skälet är att en endpoint som svarar med hela
 * kontots innehåll är en yta som måste skyddas separat, och server-actionen
 * har redan sessionskontrollen inbyggd.
 */
export function DataExportButton() {
  const [hamtar, setHamtar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);

  async function hamtaExport() {
    setHamtar(true);
    setFel(null);

    try {
      const data = await exportAccountData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const lank = document.createElement("a");

      lank.href = url;
      lank.download = `omvarldsbevakare-export-${new Date().toISOString().slice(0, 10)}.json`;
      lank.click();

      // Utan detta lever blobben kvar tills fliken stängs.
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Kunde inte exportera kontodata:", error);
      setFel("Exporten misslyckades. Försök igen.");
    } finally {
      setHamtar(false);
    }
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={hamtaExport}
        disabled={hamtar}
        className={`${BTN_SECONDARY} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {hamtar ? "Hämtar…" : "Ladda ner all min data (JSON)"}
      </button>
      {fel && (
        <p role="alert" className={`mt-3 ${ALERT_ERROR}`}>
          {fel}
        </p>
      )}
    </div>
  );
}
