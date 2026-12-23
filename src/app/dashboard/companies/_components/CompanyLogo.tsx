"use client";

import { useState } from "react";

interface CompanyLogoProps {
  /** Proxyadressen (/api/logo?d=…), eller null när ingen domän är känd. */
  src: string | null;
  companyName: string;
}

/**
 * Logotypen med initialen som reserv.
 *
 * Klientkomponent enbart för `onError`: en trasig bild ska bli bolagets
 * initial, inte webbläsarens trasig-bild-glyf. Felet är ett normalfall —
 * gissad domän utan favicon, ikontjänst som inte hittar något — och
 * normalfall ska inte se trasiga ut.
 */
export function CompanyLogo({ src, companyName }: CompanyLogoProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-hav-hinna text-2xl font-semibold text-hav"
      >
        {companyName.charAt(0)}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={56}
      height={56}
      onError={() => setFailed(true)}
      className="h-14 w-14 shrink-0 rounded-xl bg-ark object-contain p-2 shadow-kort"
    />
  );
}
