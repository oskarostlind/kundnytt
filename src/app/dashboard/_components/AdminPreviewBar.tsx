import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { setAdminPreviewAction } from "@/lib/admin/actions";
import {
  ADMIN_PREVIEW_LABELS,
  ADMIN_PREVIEWS,
  type AdminPreview,
} from "@/lib/admin/preview";

/**
 * Adminens "granska som"-list. Syns bara för admin-kontot, renderas av
 * dashboard-layouten före bannrarna — så att man ser väljaren OCH det den
 * väljer fram på samma skärm.
 *
 * Avsiktligt lite ful-funktionell (mono, tunn, mörk kant): det här är ett
 * verktyg, inte en del av produkten, och det ska aldrig gå att ta en
 * skärmdump av kundvyn utan att listen skvallrar om att den inte är äkta.
 */
export function AdminPreviewBar({ aktiv }: { aktiv: AdminPreview | null }) {
  return (
    <div className="border-b border-hav/40 bg-falt">
      <form
        action={setAdminPreviewAction}
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6"
      >
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-svag">
          Admin · granska som
        </span>
        <select
          name="granskaSom"
          defaultValue={aktiv ?? ""}
          className="h-8 rounded-md bg-ark px-2 font-mono text-xs text-ink shadow-[inset_0_0_0_1px_var(--linje-svag)] outline-none"
        >
          <option value="">Mig själv (av)</option>
          {ADMIN_PREVIEWS.map((preview) => (
            <option key={preview} value={preview}>
              {ADMIN_PREVIEW_LABELS[preview]}
            </option>
          ))}
        </select>
        <SubmitButton
          pendingLabel="Byter..."
          className="inline-flex h-8 items-center rounded-md bg-ark px-3 font-mono text-xs font-medium text-ink shadow-[inset_0_0_0_1px_var(--linje)] transition-colors hover:bg-papper"
        >
          Visa
        </SubmitButton>
        {aktiv ? (
          <span className="font-mono text-xs text-hav">
            ● {ADMIN_PREVIEW_LABELS[aktiv]}
          </span>
        ) : null}

        {/* Rapportvyn hör hemma i den här listen och inte bland flikarna:
            den är ett verktyg för mig, inte en del av produkten, och en
            fjärde flik som bara syns för ett konto är en flik som ingen
            annan kan felsöka. ml-auto skjuter den till kanten, borta från
            väljaren den inte har med att göra. */}
        <Link
          href="/dashboard/rapporter"
          className="ml-auto font-mono text-xs text-ink-mild underline-offset-4 transition-colors hover:text-ink hover:underline"
        >
          Rapporter →
        </Link>
      </form>
    </div>
  );
}
