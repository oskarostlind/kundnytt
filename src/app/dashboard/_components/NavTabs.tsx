"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavTabsProps {
  /** Antal bolag — tyst siffra efter "Mina bolag". */
  companyCount: number;
}

/**
 * Dashboardens två flikar: Start (sök + senaste) och Mina bolag (listan).
 *
 * Aktiv flik markeras med trycksvärta och en 2px hav-linje under texten —
 * sektionsflikar i tidningens språk, inte knappar.
 */
export function NavTabs({ companyCount }: NavTabsProps) {
  const pathname = usePathname();

  const tabs = [
    { href: "/dashboard", label: "Start", count: null },
    { href: "/dashboard/companies", label: "Mina bolag", count: companyCount },
  ];

  return (
    <div className="flex items-center gap-5 sm:gap-6">
      {tabs.map((tab) => {
        // Start är dashboardens rot och får bara vara aktiv på exakt träff —
        // annars lyser båda flikarna på /dashboard/companies. Välkomstsidan
        // ("Lägg till bolag") hör till Mina bolag.
        const active =
          tab.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(tab.href) ||
              pathname.startsWith("/dashboard/valkommen");

        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`relative inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors ${
              active ? "text-ink" : "text-ink-mild hover:text-ink"
            }`}
          >
            {tab.label}
            {tab.count !== null ? (
              <span className="font-mono text-xs font-normal tabular-nums text-ink-svag">
                {tab.count}
              </span>
            ) : null}
            {active ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0.5 h-0.5 rounded-full bg-hav"
              />
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
