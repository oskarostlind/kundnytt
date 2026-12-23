import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEAM_BOLAG_PER_PLATS, parseSeats } from "@/lib/billing/plans";
import {
  canInvite,
  canLeave,
  canRemoveMember,
  canTransferOwnership,
  minimumSeatsFor,
  seatsAvailable,
  teamHasAccess,
  teamPotRemaining,
} from "@/lib/team/teamPolicy";

describe("platser", () => {
  it("väntande inbjudningar tar plats — annars går det att överboka", () => {
    assert.equal(
      seatsAvailable({ seats: 5, members: 3, pendingInvites: 2 }),
      0,
    );
    assert.equal(canInvite({ seats: 5, members: 3, pendingInvites: 2 }), false);
    assert.equal(canInvite({ seats: 5, members: 3, pendingInvites: 1 }), true);
  });

  it("golvet för nedgradering är medlemmar plus inbjudningar", () => {
    assert.equal(
      minimumSeatsFor({ seats: 10, members: 4, pendingInvites: 2 }),
      6,
    );
  });

  it("parseSeats avvisar allt utanför 3–50 och icke-heltal", () => {
    assert.equal(parseSeats("5"), 5);
    assert.equal(parseSeats("3"), 3);
    assert.equal(parseSeats("2"), null);
    assert.equal(parseSeats("51"), null);
    assert.equal(parseSeats("4.5"), null);
    assert.equal(parseSeats("tre"), null);
  });
});

describe("potten", () => {
  it("delad och först till kvarn — resten är enkel aritmetik", () => {
    assert.equal(
      teamPotRemaining({ seats: 3, companiesUsed: 100 }),
      3 * TEAM_BOLAG_PER_PLATS - 100,
    );
    assert.equal(teamPotRemaining({ seats: 3, companiesUsed: 9999 }), 0);
  });
});

describe("roller", () => {
  it("ägaren tar bort medlemmar men aldrig sig själv", () => {
    assert.equal(canRemoveMember("agare", "agare", "medlem"), true);
    assert.equal(canRemoveMember("agare", "agare", "agare"), false);
    assert.equal(canRemoveMember("medlem", "agare", "annan"), false);
  });

  it("ägaren kan inte lämna — vägen ut är överlåtelse eller uppsägning", () => {
    assert.equal(canLeave("medlem", "agare"), true);
    assert.equal(canLeave("agare", "agare"), false);
  });

  it("överlåtelse kräver ägare, medlem som mål, och aldrig sig själv", () => {
    assert.equal(canTransferOwnership("agare", "agare", "medlem", true), true);
    assert.equal(
      canTransferOwnership("agare", "agare", "utomstaende", false),
      false,
    );
    assert.equal(canTransferOwnership("agare", "agare", "agare", true), false);
    assert.equal(
      canTransferOwnership("medlem", "agare", "medlem2", true),
      false,
    );
  });
});

describe("tillgång", () => {
  it("past_due släpps igenom — kortproblem ska ge påminnelse, inte tyst stopp", () => {
    assert.equal(teamHasAccess("active"), true);
    assert.equal(teamHasAccess("past_due"), true);
    assert.equal(teamHasAccess("canceled"), false);
    assert.equal(teamHasAccess(null), false);
  });
});
