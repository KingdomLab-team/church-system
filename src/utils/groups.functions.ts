import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  canAssignRole,
  canManageGroup,
  canViewMemberContact,
  canViewRoster,
  joinBlockReason,
  slugify,
  type GroupAccess,
  type GroupRole,
  type MemberStatus,
} from "@/lib/groups";

// Lazy so `web-push` (Node-only) stays out of the client bundle. See the same
// note in announcements.functions.ts.
type PushArgs = Parameters<typeof import("@/utils/push.server").sendPushToUsers>;
async function sendPushToUsers(...args: PushArgs) {
  const mod = await import("@/utils/push.server");
  return mod.sendPushToUsers(...args);
}

// Every mutation and every privileged read for the Groups module. Reads for
// rosters/contact info deliberately go through here (service-role client +
// the pure `lib/groups` predicates) so leaders never get a raw profiles read.

/* ------------------------------- helpers -------------------------------- */

const uuid = z.string().uuid();

export interface GroupRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  group_type: string | null;
  meeting_schedule: string | null;
  meeting_day: number | null;
  meeting_time: string | null;
  location: string | null;
  is_public: boolean;
  is_open: boolean;
  capacity: number | null;
  image_url: string | null;
  created_at: string;
  /** Multi-site: null means church-wide. */
  campus_id?: string | null;
}

const GROUP_COLUMNS =
  "id, name, slug, description, group_type, meeting_schedule, meeting_day, meeting_time, location, is_public, is_open, capacity, image_url, created_at";

async function isStaffUser(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}

async function loadAccess(userId: string | null, groupId: string): Promise<GroupAccess> {
  if (!userId) return { isStaff: false, membership: null };
  const [staff, { data: m }] = await Promise.all([
    isStaffUser(userId),
    supabaseAdmin
      .from("group_members")
      .select("role, status")
      .eq("group_id", groupId)
      .eq("person_id", userId)
      .maybeSingle(),
  ]);
  return {
    isStaff: staff,
    membership: m ? { role: m.role as GroupRole, status: m.status as MemberStatus } : null,
  };
}

async function memberCounts(groupIds: string[]): Promise<Record<string, number>> {
  if (groupIds.length === 0) return {};
  const { data } = await supabaseAdmin
    .from("group_members")
    .select("group_id")
    .eq("status", "active")
    .in("group_id", groupIds);
  const out: Record<string, number> = {};
  for (const r of data ?? []) out[r.group_id] = (out[r.group_id] ?? 0) + 1;
  return out;
}

async function leaderIds(groupId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("group_members")
    .select("person_id")
    .eq("group_id", groupId)
    .eq("status", "active")
    .in("role", ["leader", "co_leader"]);
  return (data ?? []).map((r) => r.person_id);
}

async function profileName(userId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("first_name, last_name")
    .eq("id", userId)
    .maybeSingle();
  return `${data?.first_name ?? ""} ${data?.last_name ?? ""}`.trim() || "Someone";
}

/* ------------------------------ public reads ----------------------------- */

/** Browse: every public group with its member count. */
export const listPublicGroups = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await supabaseAdmin
    .from("groups")
    .select(GROUP_COLUMNS)
    .eq("is_public", true)
    .order("name");
  const groups = (data ?? []) as GroupRow[];
  const counts = await memberCounts(groups.map((g) => g.id));
  return { groups: groups.map((g) => ({ ...g, member_count: counts[g.id] ?? 0 })) };
});

/* ------------------------------ member reads ----------------------------- */

/** Group detail for the caller: the row, counts, and the caller's standing. */
export const getGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: g } = await supabaseAdmin
      .from("groups")
      .select(GROUP_COLUMNS)
      .eq("id", data.group_id)
      .maybeSingle();
    if (!g) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, g.id);
    if (!g.is_public && !canViewRoster(access))
      return { ok: false as const, reason: "not_found" as const };
    const [counts, { data: pending }] = await Promise.all([
      memberCounts([g.id]),
      supabaseAdmin
        .from("group_join_requests")
        .select("id")
        .eq("group_id", g.id)
        .eq("person_id", context.userId)
        .eq("status", "pending")
        .maybeSingle(),
    ]);
    const memberCount = counts[g.id] ?? 0;
    return {
      ok: true as const,
      group: g as GroupRow,
      member_count: memberCount,
      access,
      has_pending_request: Boolean(pending),
      join_block: joinBlockReason(g, memberCount, access, Boolean(pending)),
      can_view_roster: canViewRoster(access),
      can_manage: canManageGroup(access),
    };
  });

/** The caller's groups and pending requests (the "My groups" strip). */
export const myGroups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: memberships }, { data: requests }] = await Promise.all([
      supabaseAdmin
        .from("group_members")
        .select("group_id, role, status")
        .eq("person_id", context.userId)
        .eq("status", "active"),
      supabaseAdmin
        .from("group_join_requests")
        .select("group_id, status, created_at")
        .eq("person_id", context.userId)
        .eq("status", "pending"),
    ]);
    const ids = Array.from(
      new Set([
        ...(memberships ?? []).map((m) => m.group_id),
        ...(requests ?? []).map((r) => r.group_id),
      ]),
    );
    const { data: groups } = ids.length
      ? await supabaseAdmin.from("groups").select(GROUP_COLUMNS).in("id", ids).order("name")
      : { data: [] as GroupRow[] };
    const counts = await memberCounts(ids);
    const roleByGroup = new Map((memberships ?? []).map((m) => [m.group_id, m.role as GroupRole]));
    const pendingSet = new Set((requests ?? []).map((r) => r.group_id));
    return {
      groups: ((groups ?? []) as GroupRow[]).map((g) => ({
        ...g,
        member_count: counts[g.id] ?? 0,
        my_role: roleByGroup.get(g.id) ?? null,
        pending: pendingSet.has(g.id),
      })),
    };
  });

/**
 * Roster. Members see names; leaders and staff also get phone/email so they
 * can reach their people. Nobody else gets anything.
 */
export const getRoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canViewRoster(access)) return { ok: false as const, reason: "forbidden" as const };
    const withContact = canViewMemberContact(access);
    const { data: rows } = await supabaseAdmin
      .from("group_members")
      .select("id, person_id, role, status, joined_at")
      .eq("group_id", data.group_id)
      .order("role")
      .order("joined_at");
    const ids = (rows ?? []).map((r) => r.person_id);
    const { data: profs } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email, phone, photo_url")
          .in("id", ids)
      : { data: [] };
    const byId = new Map((profs ?? []).map((p) => [p.id, p]));
    const members = (rows ?? []).map((r) => {
      const p = byId.get(r.person_id);
      return {
        id: r.id,
        person_id: r.person_id,
        role: r.role as GroupRole,
        status: r.status,
        joined_at: r.joined_at,
        first_name: p?.first_name ?? null,
        last_name: p?.last_name ?? null,
        photo_url: p?.photo_url ?? null,
        email: withContact ? (p?.email ?? null) : null,
        phone: withContact ? (p?.phone ?? null) : null,
      };
    });
    return { ok: true as const, members, can_manage: canManageGroup(access), access };
  });

/* ------------------------------ member actions --------------------------- */

const JoinInput = z.object({ group_id: uuid, message: z.string().max(500).optional() });

export const requestToJoin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => JoinInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: g } = await supabaseAdmin
      .from("groups")
      .select("id, name, is_public, is_open, capacity")
      .eq("id", data.group_id)
      .maybeSingle();
    if (!g) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, g.id);
    const [counts, { data: pending }] = await Promise.all([
      memberCounts([g.id]),
      supabaseAdmin
        .from("group_join_requests")
        .select("id")
        .eq("group_id", g.id)
        .eq("person_id", context.userId)
        .eq("status", "pending")
        .maybeSingle(),
    ]);
    const block = joinBlockReason(g, counts[g.id] ?? 0, access, Boolean(pending));
    if (block) return { ok: false as const, reason: block };
    const { error } = await supabaseAdmin.from("group_join_requests").insert({
      group_id: g.id,
      person_id: context.userId,
      message: data.message?.trim() || null,
    });
    if (error) return { ok: false as const, reason: error.message };
    // Tell the leaders (their preference for group updates is honored).
    const leaders = await leaderIds(g.id);
    if (leaders.length) {
      const name = await profileName(context.userId);
      void sendPushToUsers({
        userIds: leaders,
        category: "group_updates",
        title: g.name,
        body: `${name} asked to join. Tap to review.`,
        url: `/app/groups/${g.id}`,
        tag: `group-request-${g.id}`,
      }).catch(() => undefined);
    }
    return { ok: true as const };
  });

export const cancelJoinRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await supabaseAdmin
      .from("group_join_requests")
      .delete()
      .eq("group_id", data.group_id)
      .eq("person_id", context.userId)
      .eq("status", "pending");
    return { ok: true as const };
  });

export const leaveGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await supabaseAdmin
      .from("group_members")
      .delete()
      .eq("group_id", data.group_id)
      .eq("person_id", context.userId);
    return { ok: true as const };
  });

/* ------------------------------ leader tools ----------------------------- */

export const listJoinRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    const { data: reqs } = await supabaseAdmin
      .from("group_join_requests")
      .select("id, person_id, message, status, created_at")
      .eq("group_id", data.group_id)
      .eq("status", "pending")
      .order("created_at");
    const ids = (reqs ?? []).map((r) => r.person_id);
    const { data: profs } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", ids)
      : { data: [] };
    const byId = new Map((profs ?? []).map((p) => [p.id, p]));
    return {
      ok: true as const,
      requests: (reqs ?? []).map((r) => ({
        ...r,
        first_name: byId.get(r.person_id)?.first_name ?? null,
        last_name: byId.get(r.person_id)?.last_name ?? null,
        email: byId.get(r.person_id)?.email ?? null,
      })),
    };
  });

const DecideInput = z.object({ request_id: uuid, approve: z.boolean() });

export const decideJoinRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => DecideInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: req } = await supabaseAdmin
      .from("group_join_requests")
      .select("id, group_id, person_id, status")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!req || req.status !== "pending")
      return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, req.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };

    const now = new Date().toISOString();
    if (data.approve) {
      const { error } = await supabaseAdmin.from("group_members").upsert(
        {
          group_id: req.group_id,
          person_id: req.person_id,
          role: "member",
          status: "active",
          added_by: context.userId,
        },
        { onConflict: "group_id,person_id" },
      );
      if (error) return { ok: false as const, reason: error.message };
    }
    await supabaseAdmin
      .from("group_join_requests")
      .update({
        status: data.approve ? "approved" : "declined",
        decided_by: context.userId,
        decided_at: now,
      })
      .eq("id", req.id);

    const { data: g } = await supabaseAdmin
      .from("groups")
      .select("name")
      .eq("id", req.group_id)
      .maybeSingle();
    void sendPushToUsers({
      userIds: [req.person_id],
      category: "group_updates",
      title: g?.name ?? "Group",
      body: data.approve
        ? "You're in! Welcome to the group."
        : "Your request wasn't approved this time.",
      url: `/app/groups/${req.group_id}`,
      tag: `group-decision-${req.group_id}`,
    }).catch(() => undefined);
    return { ok: true as const };
  });

/** Leaders/staff find people to add (name + masked email; no phone). */
export const searchPeople = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ group_id: uuid, q: z.string().min(2).max(80) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    const q = data.q.trim().replace(/[%,]/g, "");
    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name, last_name, email")
      .is("archived_at", null)
      .eq("is_suspended", false)
      .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`)
      .limit(15);
    const { data: existing } = await supabaseAdmin
      .from("group_members")
      .select("person_id")
      .eq("group_id", data.group_id);
    const inGroup = new Set((existing ?? []).map((e) => e.person_id));
    return {
      ok: true as const,
      people: (profs ?? []).map((p) => ({
        id: p.id,
        first_name: p.first_name,
        last_name: p.last_name,
        email_hint: p.email ? p.email.replace(/^(.).*(@.*)$/, "$1…$2") : null,
        in_group: inGroup.has(p.id),
      })),
    };
  });

const AddInput = z.object({
  group_id: uuid,
  person_id: uuid,
  role: z.enum(["leader", "co_leader", "member"]).optional(),
});

export const addGroupMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => AddInput.parse(i))
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    const role = data.role ?? "member";
    if (!canManageGroup(access) || !canAssignRole(access, role)) {
      return { ok: false as const, reason: "forbidden" as const };
    }
    const { error } = await supabaseAdmin.from("group_members").upsert(
      {
        group_id: data.group_id,
        person_id: data.person_id,
        role,
        status: "active",
        added_by: context.userId,
      },
      { onConflict: "group_id,person_id" },
    );
    if (error) return { ok: false as const, reason: error.message };
    await supabaseAdmin
      .from("group_join_requests")
      .update({
        status: "approved",
        decided_by: context.userId,
        decided_at: new Date().toISOString(),
      })
      .eq("group_id", data.group_id)
      .eq("person_id", data.person_id)
      .eq("status", "pending");
    const { data: g } = await supabaseAdmin
      .from("groups")
      .select("name")
      .eq("id", data.group_id)
      .maybeSingle();
    if (data.person_id !== context.userId) {
      void sendPushToUsers({
        userIds: [data.person_id],
        category: "group_updates",
        title: g?.name ?? "Group",
        body: "You've been added to this group.",
        url: `/app/groups/${data.group_id}`,
        tag: `group-added-${data.group_id}`,
      }).catch(() => undefined);
    }
    return { ok: true as const };
  });

export const removeGroupMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ member_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: row } = await supabaseAdmin
      .from("group_members")
      .select("id, group_id, person_id, role")
      .eq("id", data.member_id)
      .maybeSingle();
    if (!row) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, row.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    // Leaders may not remove the group's leader (only staff can).
    if (row.role === "leader" && !access.isStaff)
      return { ok: false as const, reason: "forbidden" as const };
    await supabaseAdmin.from("group_members").delete().eq("id", row.id);
    return { ok: true as const };
  });

const RoleInput = z.object({ member_id: uuid, role: z.enum(["leader", "co_leader", "member"]) });

export const setGroupMemberRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => RoleInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: row } = await supabaseAdmin
      .from("group_members")
      .select("id, group_id, role")
      .eq("id", data.member_id)
      .maybeSingle();
    if (!row) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, row.group_id);
    if (!canManageGroup(access) || !canAssignRole(access, data.role)) {
      return { ok: false as const, reason: "forbidden" as const };
    }
    if (row.role === "leader" && !access.isStaff)
      return { ok: false as const, reason: "forbidden" as const };
    await supabaseAdmin.from("group_members").update({ role: data.role }).eq("id", row.id);
    return { ok: true as const };
  });

/* --------------------------- meetings + attendance ----------------------- */

export const listMeetings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ group_id: uuid, limit: z.number().int().min(1).max(100).optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canViewRoster(access)) return { ok: false as const, reason: "forbidden" as const };
    const { data: meetings } = await supabaseAdmin
      .from("group_meetings")
      .select("id, meets_at, title, notes, created_at")
      .eq("group_id", data.group_id)
      .order("meets_at", { ascending: false })
      .limit(data.limit ?? 30);
    const ids = (meetings ?? []).map((m) => m.id);
    const { data: att } = ids.length
      ? await supabaseAdmin
          .from("group_attendance")
          .select("meeting_id, person_id, present")
          .in("meeting_id", ids)
      : { data: [] };
    const manage = canManageGroup(access);
    return {
      ok: true as const,
      can_manage: manage,
      meetings: (meetings ?? []).map((m) => {
        const rows = (att ?? []).filter((a) => a.meeting_id === m.id);
        return {
          ...m,
          present_count: rows.filter((a) => a.present).length,
          // Only leaders/staff see who; members see their own mark.
          attendance: manage
            ? rows.map((a) => ({ person_id: a.person_id, present: a.present }))
            : rows
                .filter((a) => a.person_id === context.userId)
                .map((a) => ({ person_id: a.person_id, present: a.present })),
        };
      }),
    };
  });

const MeetingInput = z.object({
  group_id: uuid,
  meets_at: z.string().datetime({ offset: true }),
  title: z.string().max(120).optional(),
  notes: z.string().max(2000).optional(),
});

export const createMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => MeetingInput.parse(i))
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    const { data: row, error } = await supabaseAdmin
      .from("group_meetings")
      .insert({
        group_id: data.group_id,
        meets_at: data.meets_at,
        title: data.title?.trim() || null,
        notes: data.notes?.trim() || null,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const, meeting_id: row.id };
  });

export const deleteMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ meeting_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: m } = await supabaseAdmin
      .from("group_meetings")
      .select("id, group_id")
      .eq("id", data.meeting_id)
      .maybeSingle();
    if (!m) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, m.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    await supabaseAdmin.from("group_meetings").delete().eq("id", m.id);
    return { ok: true as const };
  });

const AttendanceInput = z.object({
  meeting_id: uuid,
  marks: z.array(z.object({ person_id: uuid, present: z.boolean() })).max(500),
});

/** Replace the attendance marks for a meeting (only for people in the group). */
export const saveAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => AttendanceInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: m } = await supabaseAdmin
      .from("group_meetings")
      .select("id, group_id")
      .eq("id", data.meeting_id)
      .maybeSingle();
    if (!m) return { ok: false as const, reason: "not_found" as const };
    const access = await loadAccess(context.userId, m.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    const { data: roster } = await supabaseAdmin
      .from("group_members")
      .select("person_id")
      .eq("group_id", m.group_id);
    const allowed = new Set((roster ?? []).map((r) => r.person_id));
    const rows = data.marks
      .filter((x) => allowed.has(x.person_id))
      .map((x) => ({
        meeting_id: m.id,
        person_id: x.person_id,
        present: x.present,
        recorded_by: context.userId,
        recorded_at: new Date().toISOString(),
      }));
    if (rows.length) {
      const { error } = await supabaseAdmin
        .from("group_attendance")
        .upsert(rows, { onConflict: "meeting_id,person_id" });
      if (error) return { ok: false as const, reason: error.message };
    }
    return { ok: true as const, saved: rows.length };
  });

/* --------------------------------- admin --------------------------------- */

export const adminListGroups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const [{ data: groups }, { data: pending }, { data: leaders }] = await Promise.all([
      supabaseAdmin.from("groups").select(GROUP_COLUMNS).order("name"),
      supabaseAdmin.from("group_join_requests").select("group_id").eq("status", "pending"),
      supabaseAdmin
        .from("group_members")
        .select("group_id, person_id, role")
        .in("role", ["leader", "co_leader"])
        .eq("status", "active"),
    ]);
    const ids = (groups ?? []).map((g) => g.id);
    const counts = await memberCounts(ids);
    const pendingCounts: Record<string, number> = {};
    for (const p of pending ?? []) pendingCounts[p.group_id] = (pendingCounts[p.group_id] ?? 0) + 1;
    const leaderPersonIds = Array.from(new Set((leaders ?? []).map((l) => l.person_id)));
    const { data: profs } = leaderPersonIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", leaderPersonIds)
      : { data: [] };
    const nameOf = new Map(
      (profs ?? []).map((p) => [p.id, `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim()]),
    );
    return {
      ok: true as const,
      groups: ((groups ?? []) as GroupRow[]).map((g) => ({
        ...g,
        member_count: counts[g.id] ?? 0,
        pending_requests: pendingCounts[g.id] ?? 0,
        leaders: (leaders ?? [])
          .filter((l) => l.group_id === g.id)
          .map((l) => nameOf.get(l.person_id) || "Unnamed"),
      })),
    };
  });

const UpsertInput = z.object({
  id: uuid.optional(),
  name: z.string().min(2).max(120),
  description: z.string().max(4000).nullable().optional(),
  group_type: z.string().max(60).nullable().optional(),
  meeting_schedule: z.string().max(200).nullable().optional(),
  meeting_day: z.number().int().min(0).max(6).nullable().optional(),
  meeting_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  location: z.string().max(200).nullable().optional(),
  is_public: z.boolean(),
  is_open: z.boolean(),
  capacity: z.number().int().positive().nullable().optional(),
  image_url: z.string().url().max(1000).nullable().optional(),
});

export const upsertGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => UpsertInput.parse(i))
  .handler(async ({ data, context }) => {
    if (data.id) {
      const access = await loadAccess(context.userId, data.id);
      if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    } else if (!(await isStaffUser(context.userId))) {
      return { ok: false as const, reason: "forbidden" as const };
    }
    const base = {
      name: data.name.trim(),
      description: data.description?.trim() || null,
      group_type: data.group_type?.trim() || null,
      meeting_schedule: data.meeting_schedule?.trim() || null,
      meeting_day: data.meeting_day ?? null,
      meeting_time: data.meeting_time ?? null,
      location: data.location?.trim() || null,
      is_public: data.is_public,
      is_open: data.is_open,
      capacity: data.capacity ?? null,
      image_url: data.image_url || null,
    };
    if (data.id) {
      const { error } = await supabaseAdmin.from("groups").update(base).eq("id", data.id);
      if (error) return { ok: false as const, reason: error.message };
      return { ok: true as const, id: data.id };
    }
    // Unique slug: append a short suffix on collision.
    let slug = slugify(base.name);
    for (let i = 0; i < 5; i++) {
      const { data: hit } = await supabaseAdmin
        .from("groups")
        .select("id")
        .eq("slug", slug)
        .maybeSingle();
      if (!hit) break;
      slug = `${slugify(base.name)}-${Math.random().toString(36).slice(2, 6)}`;
    }
    const { data: row, error } = await supabaseAdmin
      .from("groups")
      .insert({ ...base, slug, created_by: context.userId })
      .select("id")
      .single();
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const, id: row.id };
  });

export const deleteGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    await supabaseAdmin.from("groups").delete().eq("id", data.group_id);
    return { ok: true as const };
  });

/** Attendance rollup per meeting for the admin view. */
export const attendanceRollup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await loadAccess(context.userId, data.group_id);
    if (!canManageGroup(access)) return { ok: false as const, reason: "forbidden" as const };
    const [{ data: meetings }, counts] = await Promise.all([
      supabaseAdmin
        .from("group_meetings")
        .select("id, meets_at, title")
        .eq("group_id", data.group_id)
        .order("meets_at", { ascending: false })
        .limit(52),
      memberCounts([data.group_id]),
    ]);
    const ids = (meetings ?? []).map((m) => m.id);
    const { data: att } = ids.length
      ? await supabaseAdmin
          .from("group_attendance")
          .select("meeting_id, present")
          .in("meeting_id", ids)
          .eq("present", true)
      : { data: [] };
    const present: Record<string, number> = {};
    for (const a of att ?? []) present[a.meeting_id] = (present[a.meeting_id] ?? 0) + 1;
    const rows = (meetings ?? []).map((m) => ({ ...m, present: present[m.id] ?? 0 }));
    const avg = rows.length
      ? Math.round((rows.reduce((s, r) => s + r.present, 0) / rows.length) * 10) / 10
      : 0;
    return {
      ok: true as const,
      member_count: counts[data.group_id] ?? 0,
      meetings: rows,
      average_present: avg,
    };
  });
