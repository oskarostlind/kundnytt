import { isActiveSubscription, teamCompanyLimit } from "@/lib/billing/plans";

/**
 * Teamets regler, skilda från databasfrågorna som tillämpar dem.
 *
 * Samma uppdelning som portfolioCapacity/portfolioLimit och av samma skäl:
 * reglerna är där buggarna skulle bo — en plats som räknas dubbelt, en
 * inbjudan som inte tar plats, en ägare som kan ta bort sig själv — och de
 * ska gå att verifiera utan databas.
 */

export interface TeamSeatUsage {
  /** Betalda platser (prenumerationens quantity). */
  seats: number;
  /** Medlemmar, inklusive ägaren. */
  members: number;
  /** Utestående, ej utgångna inbjudningar. */
  pendingInvites: number;
}

/**
 * Lediga platser. Inbjudningar räknas som upptagna — annars går det att
 * bjuda in fler än man betalar för och städa i efterhand, och den som får
 * städas bort är en människa som just tackat ja.
 */
export function seatsAvailable(usage: TeamSeatUsage): number {
  return Math.max(usage.seats - usage.members - usage.pendingInvites, 0);
}

export function canInvite(usage: TeamSeatUsage): boolean {
  return seatsAvailable(usage) > 0;
}

/**
 * Minsta antal platser prenumerationen kan sänkas till: alla som redan är
 * medlemmar eller inbjudna måste rymmas. Att sänka under det vore att sälja
 * stolen någon sitter på.
 */
export function minimumSeatsFor(usage: TeamSeatUsage): number {
  return usage.members + usage.pendingInvites;
}

export interface TeamPotUsage {
  seats: number;
  /** Bolag bevakade av teamets alla medlemmar tillsammans. */
  companiesUsed: number;
}

/** Potten är delad, först till kvarn. */
export function teamPotRemaining(usage: TeamPotUsage): number {
  return Math.max(teamCompanyLimit(usage.seats) - usage.companiesUsed, 0);
}

/**
 * Om teamets prenumeration ger tillgång just nu. Samma statusmängd som för
 * enskilda konton — `past_due` släpps igenom så att ett utgånget kort ger en
 * påminnelse, inte fem kollegor vars bevakning tyst dör samma morgon.
 */
export function teamHasAccess(
  subscriptionStatus: string | null | undefined,
): boolean {
  return isActiveSubscription(subscriptionStatus);
}

/**
 * Vem får ta bort vem. Ägaren tar bort medlemmar men aldrig sig själv —
 * vägen ut för en ägare är överlåtelse eller uppsägning, aldrig ett hål där
 * teamet står utan ägare.
 */
export function canRemoveMember(
  actorId: string,
  ownerId: string,
  targetId: string,
): boolean {
  return actorId === ownerId && targetId !== ownerId;
}

/** En medlem får lämna själv — utom ägaren, av samma skäl som ovan. */
export function canLeave(actorId: string, ownerId: string): boolean {
  return actorId !== ownerId;
}

/**
 * Överlåtelse: bara ägaren, bara till en befintlig medlem, aldrig till sig
 * själv (ett meningslöst byte som ändå skulle skriva historik).
 */
export function canTransferOwnership(
  actorId: string,
  ownerId: string,
  targetId: string,
  targetIsMember: boolean,
): boolean {
  return actorId === ownerId && targetId !== ownerId && targetIsMember;
}
