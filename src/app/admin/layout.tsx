import Link from "next/link";
import { requireAdminPage } from "@/lib/admin/guard";

/**
 * Adminpanelens skal.
 *
 * **Layouten är inte skyddet.** `requireAdminPage()` här är ett bälte: en
 * layout körs före sina sidor, men Next garanterar inte att den körs om vid
 * varje navigering i alla renderingslägen, och en sida som råkar bli statisk
 * hade kunnat serveras utan den. Därför kallar varje sida under `/admin`
 * grinden själv också, och varje serveråtgärd en tredje gång. Skyddet ligger i
 * att kontrollen sitter närmast datan, inte i att den sitter högst upp.
 *
 * Visuellt medvetet skild från kunddelen: mörkare list, mono-vinjett, ingen
 * Kundnytt-logotyp i produktens form. Det ska aldrig gå att ta en skärmdump
 * här och tro att det är kundvyn — samma resonemang som `AdminPreviewBar`.
 */
export const dynamic = "force-dynamic";

const FLIKAR = [
  { href: "/admin", etikett: "Användare" },
  { href: "/admin/logg", etikett: "Logg" },
  { href: "/dashboard/rapporter", etikett: "Rapporter" },
] as const;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireAdminPage();

  return (
    <div className="min-h-full bg-papper">
      <header className="border-b border-hav/40 bg-falt">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-svag">
            Kundnytt · admin
          </span>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {FLIKAR.map((flik) => (
              <Link
                key={flik.href}
                href={flik.href}
                className="font-mono text-xs text-ink-mild underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                {flik.etikett}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="hidden max-w-[220px] truncate font-mono text-xs text-ink-svag sm:block">
              {actor.email}
            </span>
            <Link
              href="/dashboard"
              className="font-mono text-xs text-ink-mild underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              ← Tillbaka till tjänsten
            </Link>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
