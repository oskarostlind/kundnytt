"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { BTN_SECONDARY } from "@/components/ui";

/**
 * "Skicka igen"-knappen på `/verifiera`.
 *
 * Nedräkningen här är bara UX — den riktiga spärren är den tysta cooldownen i
 * `resendVerification` (se `resendCooldownRemainingMs`). Ett klick som
 * smiter förbi den här knappen, t.ex. utan JS, möts ändå av samma cooldown på
 * servern och ger bara samma kvitto utan att ett nytt mejl går. Knappen
 * existerar för att slippa be någon lita på att "inget hände" betydde att det
 * fungerade.
 *
 * **Ingen `Date.now()` i render.** Servern vet bara *att* ett mejl just gick
 * (`justSent`), inte exakt när klockan på klienten är — och att räkna ut
 * starttiden från en tidsstämpel satt vid serverrenderingen hade dessutom
 * gjort komponenten oren (React 19 flaggar `Date.now()` under render). I
 * stället börjar nedräkningen om i en effekt när komponenten monteras.
 */

const COOLDOWN_SECONDS = 30;

export function ResendCooldownButton({ justSent }: { justSent: boolean }) {
  const { pending } = useFormStatus();
  const [remaining, setRemaining] = useState(justSent ? COOLDOWN_SECONDS : 0);

  useEffect(() => {
    if (remaining <= 0) {
      return;
    }

    const interval = setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [remaining]);

  const disabled = pending || remaining > 0;

  return (
    <button
      type="submit"
      disabled={disabled}
      aria-busy={pending}
      className={`${BTN_SECONDARY} w-full disabled:cursor-not-allowed disabled:opacity-70`}
    >
      {remaining > 0
        ? `Skicka igen (${remaining}s)`
        : pending
          ? "Skickar..."
          : "Skicka igen"}
    </button>
  );
}
