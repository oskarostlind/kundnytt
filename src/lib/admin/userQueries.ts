import { isCompActive } from "@/lib/admin/compPremium";
import {
  isActiveSubscription,
  isTrialActive,
  type PlanId,
} from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";

/**
 * Frågorna bakom adminpanelens användarlista.
 *
 * **Ingen behörighetskontroll här.** Modulen litar på att anroparen redan gått
 * genom `requireAdmin*`. Det är ett medvetet val och inte en glömska: en
 * kontroll både här och i anroparen ser säkrare ut men gör grinden svårare att
 * granska, eftersom det då finns två ställen att läsa och ett av dem kan bli
 * fel utan att någon märker det. Grinden sitter i `guard.ts`, och den sitter
 * där ensam. Filen exporterar därför bara läsningar — inga skrivningar — så att
 * ett förbiseende här som värst läcker, aldrig ändrar.
 */

/** Hur många konton en sida rymmer. */
export const PAGE_SIZE = 25;

/**
 * Statusfiltren i listan. Formulerade som frågor jag faktiskt ställer:
 * "vilka betalar", "vilka är på väg att falla ur", "vilka har jag kompat".
 */
export const USER_FILTERS = [
  "alla",
  "betalande",
  "trial",
  "komp",
  "utan-tillgang",
  "overifierade",
] as const;

export type UserFilter = (typeof USER_FILTERS)[number];

export const USER_FILTER_LABELS: Record<UserFilter, string> = {
  alla: "Alla",
  betalande: "Betalande",
  trial: "Provperiod",
  komp: "Gratis premium",
  "utan-tillgang": "Utan tillgång",
  overifierade: "Overifierade",
};

export function isUserFilter(value: unknown): value is UserFilter {
  return (
    typeof value === "string" &&
    (USER_FILTERS as readonly string[]).includes(value)
  );
}

/**
 * Where-klausulen per filter.
 *
 * `utan-tillgang` är avsiktligt formulerad som negationen av de positiva
 * vägarna och inte som en egen lista av statusar: skulle en ny väg till
 * tillgång tillkomma är det den här grenen som ska bli fel och synas, i
 * stället för att tyst börja räkna in konton som faktiskt fungerar.
 */
function filterWhere(filter: UserFilter, now: Date) {
  switch (filter) {
    case "betalande":
      return { subscriptionStatus: { in: ["active", "trialing", "past_due"] } };
    case "trial":
      return { trialEndsAt: { gt: now }, subscriptionStatus: null };
    case "komp":
      return {
        compPlan: { not: null },
        OR: [{ compUntil: null }, { compUntil: { gt: now } }],
      };
    case "utan-tillgang":
      return {
        subscriptionStatus: { notIn: ["active", "trialing", "past_due"] },
        OR: [{ trialEndsAt: null }, { trialEndsAt: { lte: now } }],
        compPlan: null,
        teamId: null,
      };
    case "overifierade":
      return { emailVerified: null };
    case "alla":
      return {};
  }
}

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
  emailVerified: Date | null;
  plan: PlanId | null;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
  compPlan: PlanId | null;
  compUntil: Date | null;
  teamId: string | null;
  teamName: string | null;
  companies: number;
  watches: number;
}

export interface AdminUserPage {
  rows: AdminUserRow[];
  total: number;
  page: number;
  pageCount: number;
}

/**
 * En sida konton, nyast först.
 *
 * Sökningen är ett skiftlägesokänsligt `contains` på mejl och namn. Ingen
 * fulltext och inget trigram-index: kundstocken ryms i en handfull hundra
 * rader, och en sekventiell genomsökning av den är billigare än apparaten som
 * skulle undvika den. När det inte stämmer längre är rätt åtgärd pg_trgm, inte
 * en till kolumn — se migrationen.
 */
export async function listUsers(options: {
  query?: string;
  filter?: UserFilter;
  page?: number;
  now?: Date;
}): Promise<AdminUserPage> {
  const now = options.now ?? new Date();
  const filter = options.filter ?? "alla";
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const query = options.query?.trim() ?? "";

  const where = {
    ...filterWhere(filter, now),
    ...(query.length > 0
      ? {
          // AND, så att sökningen begränsar filtret i stället för att ersätta
          // det. Egen AND-nyckel eftersom vissa filter redan äger `OR`.
          AND: [
            {
              OR: [
                { email: { contains: query, mode: "insensitive" as const } },
                { name: { contains: query, mode: "insensitive" as const } },
              ],
            },
          ],
        }
      : {}),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        emailVerified: true,
        plan: true,
        subscriptionStatus: true,
        trialEndsAt: true,
        compPlan: true,
        compUntil: true,
        teamId: true,
        team: { select: { name: true } },
        _count: { select: { companies: true, watches: true } },
      },
    }),
  ]);

  return {
    rows: users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      emailVerified: user.emailVerified,
      plan: user.plan,
      subscriptionStatus: user.subscriptionStatus,
      trialEndsAt: user.trialEndsAt,
      compPlan: user.compPlan,
      compUntil: user.compUntil,
      teamId: user.teamId,
      teamName: user.team?.name ?? null,
      companies: user._count.companies,
      watches: user._count.watches,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

/**
 * Var ett konto får sin tillgång ifrån, i en etikett.
 *
 * Ordningen speglar `getPortfolioCapacity`: team före plan, plan före komp,
 * komp före trial. Två uppfattningar om vad ett konto "är" hade varit värre än
 * ingen — panelen ska visa samma svar som tjänsten agerar på.
 */
export type AccessLabel = "team" | "betalande" | "komp" | "trial" | "ingen";

export function accessLabel(
  row: Pick<
    AdminUserRow,
    "teamId" | "subscriptionStatus" | "compPlan" | "compUntil" | "trialEndsAt"
  >,
  now: Date = new Date(),
): AccessLabel {
  if (row.teamId != null) {
    return "team";
  }

  if (isActiveSubscription(row.subscriptionStatus)) {
    return "betalande";
  }

  if (isCompActive(row.compPlan, row.compUntil, now)) {
    return "komp";
  }

  return isTrialActive(row.trialEndsAt, now) ? "trial" : "ingen";
}

export const ACCESS_LABEL_TEXT: Record<AccessLabel, string> = {
  team: "Team",
  betalande: "Betalande",
  komp: "Gratis premium",
  trial: "Provperiod",
  ingen: "Ingen tillgång",
};

/** Räkningarna på översikten. En fråga per tal, alla på index. */
export async function countUsersByAccess(now: Date = new Date()) {
  const [totalt, betalande, trial, komp, overifierade] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: filterWhere("betalande", now) }),
    prisma.user.count({ where: filterWhere("trial", now) }),
    prisma.user.count({ where: filterWhere("komp", now) }),
    prisma.user.count({ where: filterWhere("overifierade", now) }),
  ]);

  return { totalt, betalande, trial, komp, overifierade };
}

/** Ett konto med allt panelen visar om det. Null när id:t inte finns. */
export async function getUserDetail(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      emailVerified: true,
      plan: true,
      subscriptionStatus: true,
      currentPeriodEnd: true,
      stripeCustomerId: true,
      campaign: true,
      trialEndsAt: true,
      compPlan: true,
      compUntil: true,
      compGrantedAt: true,
      compGrantedBy: true,
      compNote: true,
      morningEmailOptOutAt: true,
      newsSensitivity: true,
      teamId: true,
      team: { select: { id: true, name: true, subscriptionStatus: true } },
      _count: {
        select: {
          companies: true,
          watches: true,
          sessions: true,
          reports: true,
          deliveries: true,
        },
      },
    },
  });
}

export type AdminUserDetail = NonNullable<
  Awaited<ReturnType<typeof getUserDetail>>
>;

/** De senaste bevakade bolagen. Räcker för att se om kontot kommit igång. */
export async function getUserCompanies(userId: string, take = 10) {
  return prisma.company.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, name: true, createdAt: true, lastCheckedAt: true },
  });
}
