import type { ReactNode } from "react";
import { PublikFot, PublikHuvud } from "@/components/publik/Sidram";

/**
 * Sidhuvud och sidfot för nyhetssidorna — samma publika ram som
 * innehållssidorna. Nyhetslänken i sidfoten visas alltid här: den som läser
 * ett inlägg vet redan att det finns inlägg.
 */
export function SidramNyheter({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col bg-papper">
      <PublikHuvud />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14">{children}</main>

      <PublikFot nyheter />
    </div>
  );
}

export function datum(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Stockholm",
  });
}
