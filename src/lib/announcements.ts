// Pure audience logic for announcements, shared by the server fan-out and the
// tests. Mirrors `can_view_announcement()` in the database.

export type AudienceType = "everyone" | "groups" | "roles";

export interface AnnouncementAudience {
  audience_type: AudienceType;
  audience_group_ids: string[];
  audience_roles: string[];
  publish_at: string;
  expires_at: string | null;
}

export interface PersonAudienceContext {
  groupIds: string[];
  roles: string[];
}

export function isLive(
  a: { publish_at: string; expires_at: string | null },
  now = Date.now(),
): boolean {
  const pub = new Date(a.publish_at).getTime();
  if (Number.isNaN(pub) || pub > now) return false;
  if (a.expires_at) {
    const exp = new Date(a.expires_at).getTime();
    if (!Number.isNaN(exp) && exp <= now) return false;
  }
  return true;
}

/** Whether this person is in the announcement's audience (ignores timing). */
export function inAudience(a: AnnouncementAudience, person: PersonAudienceContext | null): boolean {
  if (a.audience_type === "everyone") return true;
  if (!person) return false;
  if (a.audience_type === "groups") {
    return a.audience_group_ids.some((g) => person.groupIds.includes(g));
  }
  return a.audience_roles.some((r) => person.roles.includes(r));
}

export const AUDIENCE_ROLE_OPTIONS = [
  { value: "member", label: "Members" },
  { value: "leader", label: "Leaders" },
  { value: "admin", label: "Admins" },
  { value: "editor", label: "Editors" },
] as const;

export function audienceLabel(
  a: Pick<AnnouncementAudience, "audience_type" | "audience_group_ids" | "audience_roles">,
  groupNames: Record<string, string> = {},
): string {
  if (a.audience_type === "everyone") return "Everyone";
  if (a.audience_type === "groups") {
    const names = a.audience_group_ids.map((id) => groupNames[id] ?? "a group");
    return names.length ? names.join(", ") : "No groups selected";
  }
  const labels = a.audience_roles.map(
    (r) => AUDIENCE_ROLE_OPTIONS.find((o) => o.value === r)?.label ?? r,
  );
  return labels.length ? labels.join(", ") : "No roles selected";
}
