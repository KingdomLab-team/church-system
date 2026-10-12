import { describe, expect, it } from "vitest";
import {
  canAssignRole,
  canManageGroup,
  canTakeAttendance,
  canViewMemberContact,
  canViewRoster,
  joinBlockReason,
  meetingLabel,
  slugify,
  type GroupAccess,
} from "./groups";

const staff: GroupAccess = { isStaff: true, membership: null };
const leader: GroupAccess = { isStaff: false, membership: { role: "leader", status: "active" } };
const coLeader: GroupAccess = {
  isStaff: false,
  membership: { role: "co_leader", status: "active" },
};
const member: GroupAccess = { isStaff: false, membership: { role: "member", status: "active" } };
const inactive: GroupAccess = {
  isStaff: false,
  membership: { role: "leader", status: "inactive" },
};
const outsider: GroupAccess = { isStaff: false, membership: null };

describe("roster visibility", () => {
  it("staff and active members may read the roster", () => {
    expect(canViewRoster(staff)).toBe(true);
    expect(canViewRoster(leader)).toBe(true);
    expect(canViewRoster(member)).toBe(true);
  });
  it("outsiders and inactive members may not", () => {
    expect(canViewRoster(outsider)).toBe(false);
    expect(canViewRoster(inactive)).toBe(false);
  });
});

describe("leader tools", () => {
  it("staff, leaders and co-leaders manage the group and take attendance", () => {
    for (const a of [staff, leader, coLeader]) {
      expect(canManageGroup(a)).toBe(true);
      expect(canTakeAttendance(a)).toBe(true);
      expect(canViewMemberContact(a)).toBe(true);
    }
  });
  it("plain members, inactive leaders and outsiders cannot", () => {
    for (const a of [member, inactive, outsider]) {
      expect(canManageGroup(a)).toBe(false);
      expect(canTakeAttendance(a)).toBe(false);
      expect(canViewMemberContact(a)).toBe(false);
    }
  });
  it("only staff may grant the leader role", () => {
    expect(canAssignRole(staff, "leader")).toBe(true);
    expect(canAssignRole(leader, "leader")).toBe(false);
    expect(canAssignRole(leader, "co_leader")).toBe(true);
    expect(canAssignRole(leader, "member")).toBe(true);
    expect(canAssignRole(member, "member")).toBe(false);
  });
});

describe("joinBlockReason", () => {
  const open = { is_public: true, is_open: true, capacity: 10 };
  it("allows an outsider to request an open public group with room", () => {
    expect(joinBlockReason(open, 3, outsider, false)).toBeNull();
  });
  it("blocks members, duplicate requests, private, closed and full groups", () => {
    expect(joinBlockReason(open, 3, member, false)).toBe("already_member");
    expect(joinBlockReason(open, 3, outsider, true)).toBe("already_requested");
    expect(joinBlockReason({ ...open, is_public: false }, 3, outsider, false)).toBe("not_public");
    expect(joinBlockReason({ ...open, is_open: false }, 3, outsider, false)).toBe("closed");
    expect(joinBlockReason(open, 10, outsider, false)).toBe("full");
    expect(joinBlockReason({ ...open, capacity: null }, 999, outsider, false)).toBeNull();
  });
  it("staff may join private groups", () => {
    expect(joinBlockReason({ ...open, is_public: false }, 0, staff, false)).toBeNull();
  });
});

describe("labels", () => {
  it("slugifies names", () => {
    expect(slugify("Tuesday Night Bible Study!")).toBe("tuesday-night-bible-study");
    expect(slugify("   ")).toBe("group");
  });
  it("formats structured and free-text schedules", () => {
    expect(meetingLabel({ meeting_schedule: null, meeting_day: 2, meeting_time: "19:00" })).toBe(
      "Tuesdays · 7:00 PM",
    );
    expect(
      meetingLabel({ meeting_schedule: "Every other week", meeting_day: 0, meeting_time: "09:30" }),
    ).toBe("Sundays · 9:30 AM · Every other week");
    expect(
      meetingLabel({ meeting_schedule: "Monthly", meeting_day: null, meeting_time: null }),
    ).toBe("Monthly");
    expect(meetingLabel({ meeting_schedule: null, meeting_day: null, meeting_time: "noon" })).toBe(
      "noon",
    );
  });
});
