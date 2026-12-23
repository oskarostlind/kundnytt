import { hashTokenSecret } from "@/lib/auth/authTokenSecret";
import { teamCompanyLimit } from "@/lib/billing/plans";
import { teamHasAccess } from "@/lib/team/teamPolicy";
import { prisma } from "@/lib/prisma";

/**
 * Läsvägen för team: vad ett konto får via sitt team, och vad teamsidan
 * behöver visa. Skrivvägarna bor i `actions.ts`.
 */

export interface TeamAccess {
  teamId: string;
  teamName: string;
  isOwner: boolean;
  /** Sant när teamets prenumeration ger tillgång (inkl. past_due). */
  active: boolean;
  subscriptionStatus: string | null;
  seats: number;
  /** Pottens tak: seats × TEAM_BOLAG_PER_PLATS. */
  companyLimit: number;
  /** Bolag bevakade av hela teamet, alla medlemmar tillsammans. */
  companiesUsed: number;
}

/**
 * Teamrättigheten för ett konto, eller null när kontot inte hör till något
 * team. Ett medlemskap i ett team utan aktiv prenumeration returneras med
 * `active: false` — anroparen behöver skillnaden för att kunna visa "teamets
 * betalning behöver ses över" i stället för att låtsas att teamet inte finns.
 */
export async function resolveTeamAccess(
  userId: string,
): Promise<TeamAccess | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      teamId: true,
      team: {
        select: {
          id: true,
          name: true,
          ownerId: true,
          seats: true,
          subscriptionStatus: true,
        },
      },
    },
  });

  const team = user?.team;

  if (!team) {
    return null;
  }

  const companiesUsed = await prisma.company.count({
    where: { user: { teamId: team.id } },
  });

  return {
    teamId: team.id,
    teamName: team.name,
    isOwner: team.ownerId === userId,
    active: teamHasAccess(team.subscriptionStatus),
    subscriptionStatus: team.subscriptionStatus,
    seats: team.seats,
    companyLimit: teamCompanyLimit(team.seats),
    companiesUsed,
  };
}

export interface InviteLookup {
  teamName: string;
  email: string;
  expired: boolean;
}

export async function lookupInvite(
  secret: string,
): Promise<InviteLookup | null> {
  const invite = await prisma.teamInvite.findUnique({
    where: { tokenHash: hashTokenSecret(secret) },
    select: {
      email: true,
      expiresAt: true,
      team: { select: { name: true } },
    },
  });

  if (!invite) {
    return null;
  }

  return {
    teamName: invite.team.name,
    email: invite.email,
    expired: invite.expiresAt.getTime() < Date.now(),
  };
}

export interface TeamMemberRow {
  id: string;
  email: string;
  isOwner: boolean;
  /** Bolag den här medlemmen bevakar — ägarens underlag för att be om gallring. */
  companies: number;
}

export interface TeamView {
  id: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  seats: number;
  companyLimit: number;
  companiesUsed: number;
  subscriptionStatus: string | null;
  currentPeriodEnd: Date | null;
  collectionMethod: string | null;
  stripeCustomerId: string | null;
  members: TeamMemberRow[];
  pendingInvites: { id: string; email: string; expiresAt: Date }[];
}

/** Allt teamsidan visar, i en fråga per tabell. Null när kontot saknar team. */
export async function getTeamView(userId: string): Promise<TeamView | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { teamId: true },
  });

  if (!user?.teamId) {
    return null;
  }

  const team = await prisma.team.findUnique({
    where: { id: user.teamId },
    select: {
      id: true,
      name: true,
      ownerId: true,
      seats: true,
      subscriptionStatus: true,
      currentPeriodEnd: true,
      collectionMethod: true,
      stripeCustomerId: true,
      members: {
        select: {
          id: true,
          email: true,
          _count: { select: { companies: true } },
        },
        orderBy: { email: "asc" },
      },
      invites: {
        where: { expiresAt: { gt: new Date() } },
        select: { id: true, email: true, expiresAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!team) {
    return null;
  }

  const members: TeamMemberRow[] = team.members.map((member) => ({
    id: member.id,
    email: member.email,
    isOwner: member.id === team.ownerId,
    companies: member._count.companies,
  }));

  return {
    id: team.id,
    name: team.name,
    ownerId: team.ownerId,
    isOwner: team.ownerId === userId,
    seats: team.seats,
    companyLimit: teamCompanyLimit(team.seats),
    companiesUsed: members.reduce((sum, member) => sum + member.companies, 0),
    subscriptionStatus: team.subscriptionStatus,
    currentPeriodEnd: team.currentPeriodEnd,
    collectionMethod: team.collectionMethod,
    stripeCustomerId: team.stripeCustomerId,
    members,
    pendingInvites: team.invites,
  };
}
