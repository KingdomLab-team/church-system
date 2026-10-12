// Pure permission helpers for the Groups module. The server functions in
// `utils/groups.functions.ts` and the app screens both use these so the UI
// and the authorization checks can never disagree. RLS enforces the same
// rules at the database; these mirror it for server-function reads that go
// through the service-role client.

export type GroupRole = "leader" | "co_leader" | "member";
export type MemberStatus = "active" | "inactive";

export interface GroupMembership {
  role: GroupRole;
  status: MemberStatus;
}

export interface GroupAccess {
  /** Church staff (admin or leader app role) manage every group. */
  isStaff: boolean;
  /** The caller's membership row in this group, if any. */
  membership: GroupMembership | null;
}

export const GROUP_ROLE_LABELS: Record<GroupRole, string> = {
  leader: "Leader",
  co_leader: "Co-leader",
  member: "Member",
};

export function isActiveMember(access: GroupAccess): boolean {
  return access.membership?.status === "active";
}

export function isGroupLeader(access: GroupAccess): boolean {
  return (
    access.membership?.status === "active" &&
    (access.membership.role === "leader" || access.membership.role === "co_leader")
  );
}

/** Who may see who is in the group: staff and active members. Never the public. */
export function canViewRoster(access: GroupAccess): boolean {
  return access.isStaff || isActiveMember(access);
}

/** Who may add/remove members, review requests, edit meetings: staff and leaders. */
export function canManageGroup(access: GroupAccess): boolean {
  return access.isStaff || isGroupLeader(access);
}

/** Who may take attendance for a meeting. */
export function canTakeAttendance(access: GroupAccess): boolean {
  return canManageGroup(access);
}

/** Who may read members' phone/email: leaders of that group and staff. */
export function canViewMemberContact(access: GroupAccess): boolean {
  return canManageGroup(access);
}

/**
 * Only staff may grant the `leader` role; leaders may promote to co-leader or
 * demote to member within their own group.
 */
export function canAssignRole(access: GroupAccess, role: GroupRole): boolean {
  if (access.isStaff) return true;
  if (!isGroupLeader(access)) return false;
  return role !== "leader";
}

export interface JoinableGroup {
  is_public: boolean;
  is_open: boolean;
  capacity: number | null;
}

export type JoinBlock = "already_member" | "already_requested" | "not_public" | "closed" | "full";

/** Why a person may not request to join right now, or null when they may. */
export function joinBlockReason(
  group: JoinableGroup,
  memberCount: number,
  access: GroupAccess,
  hasPendingRequest: boolean,
): JoinBlock | null {
  if (isActiveMember(access)) return "already_member";
  if (hasPendingRequest) return "already_requested";
  if (!group.is_public && !access.isStaff) return "not_public";
  if (!group.is_open) return "closed";
  if (group.capacity != null && memberCount >= group.capacity) return "full";
  return null;
}

export const JOIN_BLOCK_LABELS: Record<JoinBlock, string> = {
  already_member: "You're in this group",
  already_requested: "Request sent",
  not_public: "Private group",
  closed: "Not accepting new members",
  full: "This group is full",
};

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "group"
  );
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Tuesdays · 7:00 PM" from the structured day/time, else the free-text schedule. */
export function meetingLabel(group: {
  meeting_schedule: string | null;
  meeting_day: number | null;
  meeting_time: string | null;
}): string {
  const parts: string[] = [];
  if (group.meeting_day != null && group.meeting_day >= 0 && group.meeting_day <= 6) {
    parts.push(`${DAY_NAMES[group.meeting_day]}s`);
  }
  if (group.meeting_time) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(group.meeting_time.trim());
    if (m) {
      const h = Number(m[1]);
      const suffix = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 === 0 ? 12 : h % 12;
      parts.push(`${h12}:${m[2]} ${suffix}`);
    } else {
      parts.push(group.meeting_time.trim());
    }
  }
  const structured = parts.join(" · ");
  if (structured && group.meeting_schedule) return `${structured} · ${group.meeting_schedule}`;
  return structured || group.meeting_schedule || "";
}
