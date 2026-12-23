"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOutAction } from "@/lib/auth/actions";

interface AccountMenuProps {
  /** Inloggad adress — visas som text överst, inte som länk. */
  userLabel: string;
}

const ITEM =
  "block rounded-lg px-3 py-2.5 text-sm text-ink transition-colors hover:bg-falt";

/**
 * "Konto ▾" — allt som inte är dagens ärende, samlat bakom en knapp.
 *
 * Native `<details>`: summary är redan en knapp för tangentbord och
 * skärmläsare och öppnar med Enter/mellanslag. Klientkoden finns bara för det
 * HTML inte gör själv — stänga vid klick utanför, på Escape och när man
 * navigerat vidare.
 */
export function AccountMenu({ userLabel }: AccountMenuProps) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    // En ny sida ska inte öppna med menyn kvar utfälld över sig.
    ref.current?.removeAttribute("open");
  }, [pathname]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) {
        ref.current.removeAttribute("open");
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.removeAttribute("open");
        ref.current.querySelector("summary")?.focus();
      }
    };

    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);

    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details ref={ref} className="group relative">
      <summary className="inline-flex h-10 cursor-pointer select-none list-none items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-mild shadow-[inset_0_0_0_1px_var(--linje)] transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
        Konto
        <span
          aria-hidden="true"
          className="text-xs transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>

      <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl bg-ark p-1.5 shadow-lyft">
        <p className="truncate px-3 pb-2 pt-1.5 text-xs text-ink-svag">
          {userLabel}
        </p>
        <div className="border-t border-linje-svag pt-1.5">
          <Link href="/dashboard/konto" className={ITEM}>
            Konto
          </Link>
          <Link href="/dashboard/team" className={ITEM}>
            Team
          </Link>
          <Link href="/priser" className={ITEM}>
            Priser och plan
          </Link>
        </div>
        <form action={signOutAction} className="mt-1.5 border-t border-linje-svag pt-1.5">
          <button type="submit" className={`${ITEM} w-full text-left text-ink-mild`}>
            Logga ut
          </button>
        </form>
      </div>
    </details>
  );
}
