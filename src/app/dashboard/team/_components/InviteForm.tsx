"use client";

import { useRef, useState, useTransition } from "react";
import { INPUT } from "@/components/ui";
import { BTN_SECONDARY } from "@/components/ui";
import { inviteMemberAction } from "@/lib/team/actions";

/**
 * Inbjudningsfältet. Klientkomponent för att beskedet — skickat eller varför
 * inte — ska kunna visas utan sidladdning, och för att fältet ska tömmas
 * först när inbjudan faktiskt gått iväg.
 */
export function InviteForm({ disabled = false }: { disabled?: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMessage(null);

    const data = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await inviteMemberAction(data);

      if (result.ok) {
        setIsError(false);
        setMessage("Inbjudan är skickad — den gäller i sju dagar.");
        formRef.current?.reset();
        return;
      }

      setIsError(true);
      setMessage(result.error ?? "Inbjudan kunde inte skickas.");
    });
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-2">
      <label className="text-sm font-medium text-ink" htmlFor="invite-email">
        Bjud in en kollega
      </label>
      <div className="flex flex-wrap gap-3">
        <input
          id="invite-email"
          type="email"
          name="email"
          required
          placeholder="kollega@foretag.se"
          className={`${INPUT} min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={isPending || disabled}
          className={`${BTN_SECONDARY} disabled:cursor-not-allowed disabled:opacity-70`}
        >
          {isPending ? "Skickar..." : "Skicka inbjudan"}
        </button>
      </div>
      {message ? (
        <p
          role="status"
          aria-live="polite"
          className={`text-sm ${isError ? "text-rost" : "text-ink-mild"}`}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}
