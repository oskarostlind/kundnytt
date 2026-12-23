import Link from "next/link";
import { BTN_PRIMARY, BTN_SECONDARY, KICKER } from "@/components/ui";

/**
 * Utan den här filen visar Next.js sin egen 404 — på engelska, osvept, utan
 * väg tillbaka. Det är den sida en användare mest sannolikt möter av misstag,
 * till exempel genom en gammal länk i ett morgonmejl till ett bolag som
 * hunnit tas bort.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-papper px-6 py-16">
      <main className="w-full max-w-md rounded-2xl bg-ark p-8 text-center shadow-lyft sm:p-10">
        <p className={KICKER}>404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
          Sidan finns inte
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Länken kan vara gammal, eller så har bevakningen tagits bort.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/dashboard" className={BTN_PRIMARY}>
            Till inkorgen
          </Link>
          <Link href="/" className={BTN_SECONDARY}>
            Startsidan
          </Link>
        </div>
      </main>
    </div>
  );
}
