import type { ProcurementOutcomeValue } from "@/lib/signals/definitions";

/**
 * Vilka upphandlingar som får stå i morgonmejlet — och, lika viktigt, vilka
 * som aldrig får det.
 *
 * Samma mekanism som nyheterna och annonserna: fönstret
 * `sinceAt < createdAt <= coveredUntil` ur `Delivery`-bokföringen. Fönstren
 * ligger kant i kant och ett fönster täcks bara av en leverans (SENT eller
 * SKIPPED), så en rad med ett givet `createdAt` hamnar i exakt ett mejl.
 * `createdAt` skrivs bara när raden skapas — berikningen och
 * omklassningsrutten skriver aldrig om den — och därför kan en upphandling
 * mejlas högst en gång per användare.
 *
 * Utöver fönstret, fyra spärrar:
 *
 *  1. **Utfallet måste vara känt för raden** (`outcome` inte NULL). Äldre
 *     rader mejlas aldrig.
 *  2. **Raden måste vara sparad efter `mailableSince`** — tidpunkten då
 *     migrationen med `outcome` kördes. Allt äldre är historik, även om
 *     omklassningen just gav det ett utfall; omklassningen rör bara
 *     `outcome`, så den kan inte få en gammal rad att se ny ut.
 *  3. **Publicerad de senaste 30 dagarna.** TED:s första hämtning för ett
 *     bolag ger ett år bakåt, med färska `createdAt` — det är arkiv, inte
 *     nyheter. Saknas publiceringsdatum mejlas raden inte.
 *  4. **Inte för bolag som är "bakgrund"** (tillagda efter förra
 *     leveransen). Deras historik syns i appen; mejlets bakgrundsdel har
 *     redan ett tak som delas av artiklar och annonser, och tre års
 *     upphandlingar för ett nytt bolag hör inte hemma där.
 *
 * Ren modul utan IO.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export const PROCUREMENT_MAIL_MAX_AGE_DAYS = 30;

/** Rader per bolag i mejlet — resten blir "+ N till" på sista raden. */
export const PROCUREMENT_PER_COMPANY = 2;

/** Migrationen som införde `outcome`; dess körtid är spärr 2. */
export const PROCUREMENT_OUTCOME_MIGRATION = "20261130120000_procurement_outcome";

export interface ProcurementMailCandidate {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  buyerName: string | null;
  url: string;
  publishedAt: Date | null;
  createdAt: Date;
  outcome: ProcurementOutcomeValue | null;
}

export interface ProcurementMailItem extends ProcurementMailCandidate {
  outcome: ProcurementOutcomeValue;
  /** Fler upphandlingar för samma bolag som inte fick plats. */
  moreFromCompanyCount?: number;
}

export function selectProcurementForMail(input: {
  rows: readonly ProcurementMailCandidate[];
  sinceAt: Date;
  coveredUntil: Date;
  mailableSince: Date | null;
  now: Date;
  backgroundCompanyIds: ReadonlySet<string>;
  perCompany?: number;
}): ProcurementMailItem[] {
  if (!input.mailableSince) {
    return [];
  }

  const mailableSince = input.mailableSince.getTime();
  const oldest = input.now.getTime() - PROCUREMENT_MAIL_MAX_AGE_DAYS * DAY_MS;
  const perCompany = Math.max(input.perCompany ?? PROCUREMENT_PER_COMPANY, 1);

  const eligible = input.rows.filter(
    (row): row is ProcurementMailItem =>
      row.outcome !== null &&
      row.createdAt.getTime() > input.sinceAt.getTime() &&
      row.createdAt.getTime() <= input.coveredUntil.getTime() &&
      row.createdAt.getTime() >= mailableSince &&
      row.publishedAt !== null &&
      row.publishedAt.getTime() >= oldest &&
      !input.backgroundCompanyIds.has(row.companyId),
  );

  const byCompany = new Map<string, ProcurementMailItem[]>();

  for (const row of eligible) {
    const list = byCompany.get(row.companyId) ?? [];
    list.push(row);
    byCompany.set(row.companyId, list);
  }

  const result: ProcurementMailItem[] = [];

  for (const list of byCompany.values()) {
    // Vinster först, sedan nyast: om taket slår till är det vinsten som
    // ska synas.
    const rank = { WON: 0, LOST: 1, UNKNOWN: 2 } as const;
    const sorted = [...list].sort(
      (a, b) =>
        rank[a.outcome] - rank[b.outcome] ||
        b.publishedAt!.getTime() - a.publishedAt!.getTime() ||
        a.id.localeCompare(b.id),
    );
    const kept = sorted.slice(0, perCompany).map((row) => ({ ...row }));
    const overflow = sorted.length - kept.length;

    if (overflow > 0) {
      kept[kept.length - 1].moreFromCompanyCount = overflow;
    }

    result.push(...kept);
  }

  // Bolagen i bokstavsordning; inom bolaget behålls ordningen ovan
  // (sorteringen är stabil), så att sista raden bär "+ N till".
  return result.sort((a, b) => a.companyName.localeCompare(b.companyName, "sv"));
}
