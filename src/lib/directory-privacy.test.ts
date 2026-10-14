import { describe, it, expect } from "vitest";
import { canSeeMemberAddress, canSeeHouseholdAddress } from "./directory-privacy";

describe("canSeeMemberAddress", () => {
  it("shows an address the member chose to share", () => {
    expect(canSeeMemberAddress({ viewerIsStaff: false, subjectSharesAddress: true })).toBe(true);
  });

  it("hides an address the member kept private", () => {
    expect(canSeeMemberAddress({ viewerIsStaff: false, subjectSharesAddress: false })).toBe(false);
  });

  it("shows staff the address regardless: the office needs it to do its job", () => {
    expect(canSeeMemberAddress({ viewerIsStaff: true, subjectSharesAddress: false })).toBe(true);
  });
});

describe("canSeeHouseholdAddress", () => {
  it("shows the address when everyone on the household agreed", () => {
    expect(
      canSeeHouseholdAddress({ viewerIsStaff: false, memberSharePreferences: [true, true] }),
    ).toBe(true);
  });

  // The point of the whole fix. One household, one address, several residents:
  // a housemate cannot consent on someone else's behalf, and the person who
  // switched it off is the one most likely to have a reason.
  it("hides the address when any one resident said no", () => {
    expect(
      canSeeHouseholdAddress({ viewerIsStaff: false, memberSharePreferences: [true, false] }),
    ).toBe(false);
    expect(
      canSeeHouseholdAddress({
        viewerIsStaff: false,
        memberSharePreferences: [true, true, true, false],
      }),
    ).toBe(false);
  });

  it("treats a household with nobody on it as nobody having consented", () => {
    expect(canSeeHouseholdAddress({ viewerIsStaff: false, memberSharePreferences: [] })).toBe(
      false,
    );
  });

  it("shows staff the address even when a resident opted out", () => {
    expect(
      canSeeHouseholdAddress({ viewerIsStaff: true, memberSharePreferences: [false, false] }),
    ).toBe(true);
  });
});
