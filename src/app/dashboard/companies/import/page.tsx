import Link from "next/link";
import { ImportWizard } from "@/app/dashboard/companies/import/_components/ImportWizard";
import { auth } from "@/lib/auth";

/**
 * "Kontrollera bolagsstorlek" kan hinna kontrollera upp till 150 namn i
 * grupper om tio — samma resonemang som `dashboard/companies/page.tsx`s
 * `maxDuration`, fast för ett enskilt formuläranrop i stället för hela
 * portföljsökningen.
 */
export const maxDuration = 120;

export default async function ImportCompaniesPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return null;
  }

  return (
    <>
      {/* Sidhuvudet ligger direkt på papperet; hårlinjen avslutar det. */}
      <header className="border-b border-linje-svag">
        <div className="mx-auto max-w-3xl px-6 py-6">
          <Link
            href="/dashboard/companies"
            className="inline-flex min-h-10 items-center text-sm font-medium text-ink-mild transition-colors hover:text-ink"
          >
            ← Mina bolag
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
            Importera bolag
          </h1>
          <p className="mt-1 text-sm text-ink-mild">
            Ladda upp kundlistan från Excel eller CRM — eller klistra in
            namnen, ett per rad. Du får se exakt vad som kommer att läggas till
            innan något sparas.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8">
        <ImportWizard />
      </main>
    </>
  );
}
