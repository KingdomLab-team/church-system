import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  aggregateCcliUsage,
  type AssignmentStatus,
  respondToAssignment,
  type UsageInput,
} from "@/lib/services";
import { resolveTimeZone, TIMEZONE_SETTING_KEY } from "@/lib/timezone";

// Worship service planning: every write, and every read that needs more than
// one table or more privilege than the caller's own session has.
//
// The permission model is enforced twice on purpose. RLS is the real boundary
// (supabase/tests/rls-services.sql proves it for all five roles); these checks
// exist so the UI gets a clear "Forbidden" instead of a silent zero-row update,
// and so the service-role reads below can never be wider than the caller.
//
// Licensed music: `songFileUrls` is the ONLY way to read a file out of the
// private `song-files` bucket, and it checks the caller against that specific
// song before minting a short-lived signed URL.

const SIGNED_URL_TTL_SECONDS = 60 * 60; // an hour: long enough to rehearse with

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------
type Access = {
  userId: string;
  isStaff: boolean;
  /** Leads at least one service team. */
  leadsTeam: boolean;
  /** Team ids this person leads. */
  ledTeamIds: string[];
};

async function accessFor(userId: string): Promise<Access> {
  const [{ data: roles }, { data: memberships }] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    supabaseAdmin
      .from("service_team_members")
      .select("team_id, role")
      .eq("person_id", userId)
      .eq("is_active", true),
  ]);
  const isStaff = (roles ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  const rows = memberships ?? [];
  const ledTeamIds = rows
    .filter((m: { role: string }) => m.role === "leader")
    .map((m: { team_id: string }) => m.team_id);
  return {
    userId,
    isStaff,
    leadsTeam: ledTeamIds.length > 0,
    ledTeamIds,
  };
}

/** Staff or any team leader: the people who build plans and manage the library. */
function assertPlanner(access: Access) {
  if (!access.isStaff && !access.leadsTeam) throw new Error("Forbidden");
}

/** Staff, or the leader of the team that owns this position. */
async function assertCanSchedulePosition(access: Access, positionId: string) {
  if (access.isStaff) return;
  const { data } = await supabaseAdmin
    .from("service_positions")
    .select("team_id")
    .eq("id", positionId)
    .maybeSingle();
  if (!data || !access.ledTeamIds.includes(data.team_id)) throw new Error("Forbidden");
}

async function churchTimeZone(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", TIMEZONE_SETTING_KEY)
    .maybeSingle();
  return resolveTimeZone(data?.value ?? null);
}

// ---------------------------------------------------------------------------
// Song library
// ---------------------------------------------------------------------------
const SONG_COLUMNS =
  "id, title, alternate_titles, author, publisher, ccli_number, copyright_year, copyright_holder, default_key, tempo_bpm, meter, themes, notes, is_active, created_at, updated_at";

const SongInput = z.object({
  title: z.string().trim().min(1, "A song needs a title").max(300),
  alternate_titles: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  author: z.string().trim().max(300).nullable().default(null),
  publisher: z.string().trim().max(300).nullable().default(null),
  ccli_number: z.string().trim().max(50).nullable().default(null),
  copyright_year: z.number().int().min(1000).max(2200).nullable().default(null),
  copyright_holder: z.string().trim().max(300).nullable().default(null),
  default_key: z.string().trim().max(20).nullable().default(null),
  tempo_bpm: z.number().int().min(20).max(400).nullable().default(null),
  meter: z.string().trim().max(20).nullable().default(null),
  themes: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  notes: z.string().trim().max(5000).nullable().default(null),
  is_active: z.boolean().default(true),
});

/** The library, with usage count and last-used date per song. */
export const listSongs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const [{ data: songs }, { data: arrangements }, { data: uses }] = await Promise.all([
      supabaseAdmin.from("songs").select(SONG_COLUMNS).order("title"),
      supabaseAdmin
        .from("song_arrangements")
        .select(
          "id, song_id, name, song_key, tempo_bpm, meter, length_seconds, sequence, notes, is_default",
        )
        .order("name"),
      // Flat, then joined below. A nested PostgREST select reads better but its
      // inferred type is enormous and slows the whole typecheck down.
      supabaseAdmin
        .from("service_plans")
        .select("id, service_date, is_template")
        .eq("is_template", false),
    ]);
    const { data: planItems } = await supabaseAdmin
      .from("service_plan_items")
      .select("plan_id, arrangement_id")
      .not("arrangement_id", "is", null);

    // Usage is computed here rather than stored, so it can never drift from the
    // plans it is derived from.
    const bySong = new Map<string, string>();
    for (const a of arrangements ?? []) bySong.set(a.id, a.song_id);
    const planDate = new Map<string, string>();
    for (const p of uses ?? []) if (p.service_date) planDate.set(p.id, p.service_date.slice(0, 10));

    const usage = new Map<string, { count: number; last: string | null }>();
    const seen = new Map<string, Set<string>>();
    for (const row of planItems ?? []) {
      const date = planDate.get(row.plan_id);
      const songId = row.arrangement_id ? bySong.get(row.arrangement_id) : undefined;
      if (!date || !songId) continue;
      if (!seen.has(songId)) seen.set(songId, new Set());
      seen.get(songId)!.add(date);
    }
    for (const [songId, dates] of seen) {
      const sorted = [...dates].sort();
      usage.set(songId, { count: sorted.length, last: sorted[sorted.length - 1] ?? null });
    }

    return {
      songs: (songs ?? []).map((s) => ({
        ...s,
        usage_count: usage.get(s.id)?.count ?? 0,
        last_used: usage.get(s.id)?.last ?? null,
      })),
      arrangements: arrangements ?? [],
      canEdit: true,
    };
  });

export const saveSong = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid().nullable().default(null), song: SongInput }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    if (data.id) {
      const { error } = await supabaseAdmin.from("songs").update(data.song).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: row, error } = await supabaseAdmin
      .from("songs")
      .insert({ ...data.song, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string };
  });

export const deleteSong = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    // Remove the files first: a deleted song's attachments would otherwise sit
    // in the private bucket forever, still costing the church storage.
    const { data: files } = await supabaseAdmin
      .from("song_attachments")
      .select("storage_path")
      .eq("song_id", data.id);
    const paths = (files ?? []).map((f: { storage_path: string }) => f.storage_path);
    if (paths.length) await supabaseAdmin.storage.from("song-files").remove(paths);
    const { error } = await supabaseAdmin.from("songs").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const, filesRemoved: paths.length };
  });

const ArrangementInput = z.object({
  song_id: z.string().uuid(),
  name: z.string().trim().min(1).max(200).default("Default"),
  song_key: z.string().trim().max(20).nullable().default(null),
  tempo_bpm: z.number().int().min(20).max(400).nullable().default(null),
  meter: z.string().trim().max(20).nullable().default(null),
  length_seconds: z
    .number()
    .int()
    .min(0)
    .max(60 * 60)
    .nullable()
    .default(null),
  sequence: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        label: z.string().trim().min(1).max(80),
        type: z.string().min(1).max(30),
      }),
    )
    .max(60)
    .default([]),
  notes: z.string().trim().max(5000).nullable().default(null),
  is_default: z.boolean().default(false),
});

export const saveArrangement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({ id: z.string().uuid().nullable().default(null), arrangement: ArrangementInput })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const row = { ...data.arrangement, sequence: data.arrangement.sequence };
    if (data.id) {
      const { error } = await supabaseAdmin.from("song_arrangements").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("song_arrangements")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteArrangement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { error } = await supabaseAdmin.from("song_arrangements").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// Song attachments (private bucket)
// ---------------------------------------------------------------------------
export const recordSongAttachment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        song_id: z.string().uuid(),
        arrangement_id: z.string().uuid().nullable().default(null),
        kind: z.enum([
          "chord_chart",
          "lead_sheet",
          "sheet_music",
          "audio",
          "rehearsal_track",
          "video",
          "other",
        ]),
        title: z.string().trim().min(1).max(300),
        storage_path: z.string().trim().min(1).max(500),
        mime_type: z.string().trim().max(200).nullable().default(null),
        size_bytes: z.number().int().min(0).nullable().default(null),
        song_key: z.string().trim().max(20).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { data: row, error } = await supabaseAdmin
      .from("song_attachments")
      .insert({ ...data, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string };
  });

export const deleteSongAttachment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { data: row } = await supabaseAdmin
      .from("song_attachments")
      .select("storage_path")
      .eq("id", data.id)
      .maybeSingle();
    if (row?.storage_path) {
      await supabaseAdmin.storage.from("song-files").remove([row.storage_path]);
    }
    const { error } = await supabaseAdmin.from("song_attachments").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Short-lived signed URLs for a song's files.
 *
 * The ONLY door to the private `song-files` bucket. Licensed music must never
 * be publicly readable, so the check here is deliberately narrow: staff and
 * team leaders may read any song's files; anyone else may read a song's files
 * only if that song is on a plan they are actually scheduled for.
 */
export const songFileUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ song_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);

    if (!access.isStaff && !access.leadsTeam) {
      const { data: allowed } = await supabaseAdmin.rpc("song_is_on_my_plan", {
        _song_id: data.song_id,
        _uid: context.userId,
      });
      if (allowed !== true) throw new Error("Forbidden");
    }

    const { data: rows } = await supabaseAdmin
      .from("song_attachments")
      .select("id, kind, title, storage_path, mime_type, size_bytes, song_key, arrangement_id")
      .eq("song_id", data.song_id)
      .order("created_at");

    const files: {
      id: string;
      kind: string;
      title: string;
      song_key: string | null;
      arrangement_id: string | null;
      mime_type: string | null;
      size_bytes: number | null;
      url: string | null;
    }[] = [];
    for (const row of rows ?? []) {
      const { data: signed } = await supabaseAdmin.storage
        .from("song-files")
        .createSignedUrl(row.storage_path, SIGNED_URL_TTL_SECONDS);
      files.push({
        id: row.id,
        kind: row.kind,
        title: row.title,
        song_key: row.song_key,
        arrangement_id: row.arrangement_id,
        mime_type: row.mime_type,
        size_bytes: row.size_bytes,
        url: signed?.signedUrl ?? null,
      });
    }
    return { files, expiresInSeconds: SIGNED_URL_TTL_SECONDS };
  });

// ---------------------------------------------------------------------------
// Teams, positions, service types
// ---------------------------------------------------------------------------
export const listServiceSetup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const [
      { data: teams },
      { data: positions },
      { data: members },
      { data: types },
      { data: people },
    ] = await Promise.all([
      supabaseAdmin
        .from("service_teams")
        .select("id, name, description, sort_order, is_active")
        .order("sort_order"),
      supabaseAdmin
        .from("service_positions")
        .select("id, team_id, name, sort_order, is_active")
        .order("sort_order"),
      supabaseAdmin.from("service_team_members").select("id, team_id, person_id, role, is_active"),
      supabaseAdmin
        .from("service_types")
        .select("id, name, description, sort_order, is_active")
        .order("sort_order"),
      supabaseAdmin.from("profiles").select("id, first_name, last_name, email").order("first_name"),
    ]);
    return {
      teams: teams ?? [],
      positions: positions ?? [],
      members: members ?? [],
      types: types ?? [],
      people: people ?? [],
      ledTeamIds: access.ledTeamIds,
      isStaff: access.isStaff,
    };
  });

export const saveServiceTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(1000).nullable().default(null),
        sort_order: z.number().int().min(0).max(999).default(0),
        is_active: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    // Creating or renaming a team is a staff decision; a team leader edits
    // within their team, not the shape of the organization.
    if (!access.isStaff && !(data.id && access.ledTeamIds.includes(data.id))) {
      throw new Error("Forbidden");
    }
    const { id, ...row } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("service_teams").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("service_teams")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const saveServicePosition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        team_id: z.string().uuid(),
        name: z.string().trim().min(1).max(120),
        sort_order: z.number().int().min(0).max(999).default(0),
        is_active: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    if (!access.isStaff && !access.ledTeamIds.includes(data.team_id)) throw new Error("Forbidden");
    const { id, ...row } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("service_positions").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("service_positions")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const saveTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        team_id: z.string().uuid(),
        person_id: z.string().uuid(),
        role: z.enum(["leader", "member"]).default("member"),
        is_active: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    if (!access.isStaff && !access.ledTeamIds.includes(data.team_id)) throw new Error("Forbidden");
    const { error } = await supabaseAdmin
      .from("service_team_members")
      .upsert(data, { onConflict: "team_id,person_id" });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const removeTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ team_id: z.string().uuid(), person_id: z.string().uuid() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    if (!access.isStaff && !access.ledTeamIds.includes(data.team_id)) throw new Error("Forbidden");
    const { error } = await supabaseAdmin
      .from("service_team_members")
      .delete()
      .eq("team_id", data.team_id)
      .eq("person_id", data.person_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const saveServiceType = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(1000).nullable().default(null),
        sort_order: z.number().int().min(0).max(999).default(0),
        is_active: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { id, ...row } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("service_types").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("service_types")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------
const PLAN_COLUMNS =
  "id, service_type_id, event_id, title, service_date, starts_at, is_template, notes, status, created_at, updated_at";
const ITEM_COLUMNS =
  "id, plan_id, sort_order, item_type, title, duration_seconds, public_notes, private_notes, arrangement_id, song_key";

/** Upcoming plans and templates, for the planner's list screen. */
export const listServicePlans = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        from: z.string().date().nullable().default(null),
        to: z.string().date().nullable().default(null),
      })
      .default({ from: null, to: null })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    let q = supabaseAdmin
      .from("service_plans")
      .select(PLAN_COLUMNS)
      .eq("is_template", false)
      .order("service_date", { ascending: true });
    if (data.from) q = q.gte("service_date", data.from);
    if (data.to) q = q.lte("service_date", data.to);
    const [{ data: plans }, { data: templates }, { data: assignments }] = await Promise.all([
      q,
      supabaseAdmin
        .from("service_plans")
        .select(PLAN_COLUMNS)
        .eq("is_template", true)
        .order("title"),
      supabaseAdmin.from("service_assignments").select("plan_id, position_id, person_id, status"),
    ]);
    return { plans: plans ?? [], templates: templates ?? [], assignments: assignments ?? [] };
  });

/** One plan with its items, its assignments and the people on them. */
export const getServicePlan = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    const assigned = await isAssignedTo(data.id, context.userId);
    if (!access.isStaff && !access.leadsTeam && !assigned) throw new Error("Forbidden");

    const [{ data: plan }, { data: items }, { data: assignments }] = await Promise.all([
      supabaseAdmin.from("service_plans").select(PLAN_COLUMNS).eq("id", data.id).maybeSingle(),
      supabaseAdmin
        .from("service_plan_items")
        .select(ITEM_COLUMNS)
        .eq("plan_id", data.id)
        .order("sort_order"),
      supabaseAdmin
        .from("service_assignments")
        .select(
          "id, plan_id, position_id, person_id, status, decline_reason, responded_at, notified_at",
        )
        .eq("plan_id", data.id),
    ]);
    if (!plan) throw new Error("Not found");

    const arrangementIds = (items ?? [])
      .map((i: { arrangement_id: string | null }) => i.arrangement_id)
      .filter((id): id is string => Boolean(id));
    const { data: arrangements } = arrangementIds.length
      ? await supabaseAdmin
          .from("song_arrangements")
          .select("id, song_id, name, song_key, tempo_bpm, meter, sequence")
          .in("id", arrangementIds)
      : { data: [] };
    const songIds = [...new Set((arrangements ?? []).map((a: { song_id: string }) => a.song_id))];
    const { data: songs } = songIds.length
      ? await supabaseAdmin
          .from("songs")
          .select("id, title, author, ccli_number, default_key")
          .in("id", songIds)
      : { data: [] };

    const personIds = [
      ...new Set((assignments ?? []).map((a: { person_id: string }) => a.person_id)),
    ];
    const { data: people } = personIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", personIds)
      : { data: [] };

    // A scheduled person sees the order of service, but never the notes the
    // team keeps for itself about other people's items… except their own.
    const canSeePrivate = access.isStaff || access.leadsTeam;
    return {
      plan,
      items: (items ?? []).map((i) => (canSeePrivate ? i : { ...i, private_notes: null })),
      assignments: assignments ?? [],
      arrangements: arrangements ?? [],
      songs: songs ?? [],
      people: people ?? [],
      canEdit: canSeePrivate,
    };
  });

async function isAssignedTo(planId: string, userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("service_assignments")
    .select("id")
    .eq("plan_id", planId)
    .eq("person_id", userId)
    .limit(1);
  return (data ?? []).length > 0;
}

const PlanInput = z.object({
  service_type_id: z.string().uuid().nullable().default(null),
  event_id: z.string().uuid().nullable().default(null),
  title: z.string().trim().min(1).max(300),
  service_date: z.string().date().nullable().default(null),
  starts_at: z.string().datetime({ offset: true }).nullable().default(null),
  is_template: z.boolean().default(false),
  notes: z.string().trim().max(5000).nullable().default(null),
  status: z.enum(["draft", "published"]).default("draft"),
});

export const saveServicePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid().nullable().default(null), plan: PlanInput }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    if (!data.plan.is_template && !data.plan.service_date) {
      throw new Error("A service plan needs a date. Save it as a template instead.");
    }
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("service_plans")
        .update(data.plan)
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("service_plans")
      .insert({ ...data.plan, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteServicePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { error } = await supabaseAdmin.from("service_plans").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Copy a plan. Used both ways: save this Sunday as a template, and start next
 * Sunday from one. Churches repeat the same order weekly, and retyping it is
 * why people stay in Planning Center.
 *
 * Items are copied; assignments deliberately are not. Last month's volunteers
 * have not agreed to serve next month.
 */
export const copyServicePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        source_id: z.string().uuid(),
        title: z.string().trim().min(1).max(300),
        as_template: z.boolean().default(false),
        service_date: z.string().date().nullable().default(null),
        starts_at: z.string().datetime({ offset: true }).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    if (!data.as_template && !data.service_date) {
      throw new Error("A service plan needs a date. Save it as a template instead.");
    }
    const { data: source } = await supabaseAdmin
      .from("service_plans")
      .select("service_type_id, notes")
      .eq("id", data.source_id)
      .maybeSingle();
    if (!source) throw new Error("Not found");

    const { data: created, error } = await supabaseAdmin
      .from("service_plans")
      .insert({
        service_type_id: source.service_type_id,
        title: data.title,
        service_date: data.as_template ? null : data.service_date,
        starts_at: data.as_template ? null : data.starts_at,
        is_template: data.as_template,
        notes: source.notes,
        status: "draft",
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const { data: items } = await supabaseAdmin
      .from("service_plan_items")
      .select(
        "sort_order, item_type, title, duration_seconds, public_notes, private_notes, arrangement_id, song_key",
      )
      .eq("plan_id", data.source_id)
      .order("sort_order");
    if (items && items.length) {
      const { error: itemError } = await supabaseAdmin
        .from("service_plan_items")
        .insert(items.map((i) => ({ ...i, plan_id: created.id })));
      if (itemError) throw new Error(itemError.message);
    }
    return { id: created.id as string, itemsCopied: items?.length ?? 0 };
  });

// ---------------------------------------------------------------------------
// Plan items
// ---------------------------------------------------------------------------
const ItemInput = z.object({
  plan_id: z.string().uuid(),
  sort_order: z.number().int().min(0).max(999).default(0),
  item_type: z.enum([
    "song",
    "header",
    "reading",
    "media",
    "announcement",
    "prayer",
    "sermon",
    "custom",
  ]),
  title: z.string().trim().min(1).max(300),
  duration_seconds: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600)
    .default(0),
  public_notes: z.string().trim().max(5000).nullable().default(null),
  private_notes: z.string().trim().max(5000).nullable().default(null),
  arrangement_id: z.string().uuid().nullable().default(null),
  song_key: z.string().trim().max(20).nullable().default(null),
});

export const savePlanItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid().nullable().default(null), item: ItemInput }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("service_plan_items")
        .update(data.item)
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("service_plan_items")
      .insert(data.item)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deletePlanItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const { error } = await supabaseAdmin.from("service_plan_items").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Persist a drag-and-drop reorder. Only the rows that moved are written. */
export const reorderPlanItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        plan_id: z.string().uuid(),
        order: z
          .array(z.object({ id: z.string().uuid(), sort_order: z.number().int().min(0).max(999) }))
          .max(200),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    for (const row of data.order) {
      const { error } = await supabaseAdmin
        .from("service_plan_items")
        .update({ sort_order: row.sort_order })
        .eq("id", row.id)
        .eq("plan_id", data.plan_id); // never move an item into another plan
      if (error) throw new Error(error.message);
    }
    return { moved: data.order.length };
  });

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------
/**
 * Schedule someone. Returns a blockout warning rather than refusing: a
 * scheduler sometimes knows better than the calendar, and silently failing
 * would be worse than either.
 */
export const scheduleAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        plan_id: z.string().uuid(),
        position_id: z.string().uuid(),
        person_id: z.string().uuid(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    await assertCanSchedulePosition(access, data.position_id);

    const [{ data: plan }, timeZone] = await Promise.all([
      supabaseAdmin
        .from("service_plans")
        .select("service_date, starts_at, title")
        .eq("id", data.plan_id)
        .maybeSingle(),
      churchTimeZone(),
    ]);
    if (!plan) throw new Error("Not found");

    const day = plan.service_date
      ? plan.service_date.slice(0, 10)
      : plan.starts_at
        ? new Date(plan.starts_at).toISOString().slice(0, 10)
        : null;
    let blockout: { starts_on: string; ends_on: string; reason: string | null } | null = null;
    if (day) {
      const { data: rows } = await supabaseAdmin
        .from("blockout_dates")
        .select("starts_on, ends_on, reason")
        .eq("person_id", data.person_id)
        .lte("starts_on", day)
        .gte("ends_on", day)
        .limit(1);
      blockout = (rows ?? [])[0] ?? null;
    }

    const { data: created, error } = await supabaseAdmin
      .from("service_assignments")
      .upsert(
        { ...data, scheduled_by: context.userId, status: "pending" },
        { onConflict: "plan_id,position_id,person_id" },
      )
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string, blockout, timeZone };
  });

export const unscheduleAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    const { data: row } = await supabaseAdmin
      .from("service_assignments")
      .select("position_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!row) throw new Error("Not found");
    await assertCanSchedulePosition(access, row.position_id);
    const { error } = await supabaseAdmin.from("service_assignments").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Accept or decline. The whole point of the feature: one tap, from the app.
 * The transition itself is decided by the pure `respondToAssignment`, so the
 * rules are unit-tested rather than buried in a handler.
 */
export const respondToMyAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["pending", "accepted", "declined"]),
        decline_reason: z.string().trim().max(500).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: row } = await supabaseAdmin
      .from("service_assignments")
      .select("id, person_id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!row) throw new Error("Not found");

    const decision = respondToAssignment(
      { status: row.status as AssignmentStatus, person_id: row.person_id },
      context.userId,
      data.status,
      data.decline_reason ?? undefined,
    );
    if (!decision.ok) {
      if (decision.reason === "not-yours") throw new Error("Forbidden");
      return { ok: true as const, unchanged: true };
    }

    const { error } = await supabaseAdmin
      .from("service_assignments")
      .update({ status: decision.status, decline_reason: decision.declineReason })
      .eq("id", data.id)
      .eq("person_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const, unchanged: false, status: decision.status };
  });

// ---------------------------------------------------------------------------
// Blockout dates
// ---------------------------------------------------------------------------
export const listMyBlockouts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("blockout_dates")
      .select("id, starts_on, ends_on, reason")
      .eq("person_id", context.userId)
      .order("starts_on");
    return { blockouts: data ?? [] };
  });

export const saveBlockout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        starts_on: z.string().date(),
        ends_on: z.string().date(),
        reason: z.string().trim().max(300).nullable().default(null),
      })
      .refine((v) => v.ends_on >= v.starts_on, {
        message: "The last day cannot be before the first day",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await supabaseAdmin
      .from("blockout_dates")
      .insert({ ...data, person_id: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string };
  });

export const deleteBlockout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await supabaseAdmin
      .from("blockout_dates")
      .delete()
      .eq("id", data.id)
      .eq("person_id", context.userId); // your own dates only
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// The scheduling matrix
// ---------------------------------------------------------------------------
/** Positions down, upcoming dates across, plus the blockouts that explain a hole. */
export const getSchedulingMatrix = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({ weeks: z.number().int().min(1).max(52).default(8) })
      .default({ weeks: 8 })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    const today = new Date().toISOString().slice(0, 10);
    const until = new Date(Date.now() + data.weeks * 7 * 86_400_000).toISOString().slice(0, 10);

    const [{ data: plans }, { data: positions }, { data: teams }, { data: blockouts }] =
      await Promise.all([
        supabaseAdmin
          .from("service_plans")
          .select("id, title, service_date")
          .eq("is_template", false)
          .gte("service_date", today)
          .lte("service_date", until)
          .order("service_date"),
        supabaseAdmin
          .from("service_positions")
          .select("id, team_id, name, sort_order")
          .eq("is_active", true)
          .order("sort_order"),
        supabaseAdmin.from("service_teams").select("id, name, sort_order").order("sort_order"),
        supabaseAdmin
          .from("blockout_dates")
          .select("person_id, starts_on, ends_on, reason")
          .gte("ends_on", today)
          .lte("starts_on", until),
      ]);

    const planIds = (plans ?? []).map((p: { id: string }) => p.id);
    const { data: assignments } = planIds.length
      ? await supabaseAdmin
          .from("service_assignments")
          .select("id, plan_id, position_id, person_id, status")
          .in("plan_id", planIds)
      : { data: [] };

    const personIds = [
      ...new Set((assignments ?? []).map((a: { person_id: string }) => a.person_id)),
    ];
    const { data: people } = personIds.length
      ? await supabaseAdmin.from("profiles").select("id, first_name, last_name").in("id", personIds)
      : { data: [] };

    return {
      plans: plans ?? [],
      positions: positions ?? [],
      teams: teams ?? [],
      assignments: assignments ?? [],
      blockouts: blockouts ?? [],
      people: people ?? [],
      ledTeamIds: access.ledTeamIds,
      isStaff: access.isStaff,
    };
  });

// ---------------------------------------------------------------------------
// Member side: my schedule
// ---------------------------------------------------------------------------
/** Everything the app's My Schedule tab needs, in one call. */
export const getMySchedule = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: assignments }, { data: blockouts }, timeZone] = await Promise.all([
      supabaseAdmin
        .from("service_assignments")
        .select("id, plan_id, position_id, status, decline_reason, responded_at")
        .eq("person_id", context.userId),
      supabaseAdmin
        .from("blockout_dates")
        .select("id, starts_on, ends_on, reason")
        .eq("person_id", context.userId)
        .gte("ends_on", today)
        .order("starts_on"),
      churchTimeZone(),
    ]);

    const planIds = [...new Set((assignments ?? []).map((a: { plan_id: string }) => a.plan_id))];
    const positionIds = [
      ...new Set((assignments ?? []).map((a: { position_id: string }) => a.position_id)),
    ];
    const [{ data: plans }, { data: positions }] = await Promise.all([
      planIds.length
        ? supabaseAdmin
            .from("service_plans")
            .select("id, title, service_date, starts_at, status, notes")
            .in("id", planIds)
            .gte("service_date", today)
            .order("service_date")
        : Promise.resolve({ data: [] }),
      positionIds.length
        ? supabaseAdmin.from("service_positions").select("id, name, team_id").in("id", positionIds)
        : Promise.resolve({ data: [] }),
    ]);
    const teamIds = [...new Set((positions ?? []).map((p: { team_id: string }) => p.team_id))];
    const { data: teams } = teamIds.length
      ? await supabaseAdmin.from("service_teams").select("id, name").in("id", teamIds)
      : { data: [] };

    const upcomingPlanIds = new Set((plans ?? []).map((p: { id: string }) => p.id));
    return {
      assignments: (assignments ?? []).filter((a: { plan_id: string }) =>
        upcomingPlanIds.has(a.plan_id),
      ),
      plans: plans ?? [],
      positions: positions ?? [],
      teams: teams ?? [],
      blockouts: blockouts ?? [],
      timeZone,
    };
  });

// ---------------------------------------------------------------------------
// CCLI usage report
// ---------------------------------------------------------------------------
/**
 * Song usage over a date range. Churches are contractually required to report
 * this to CCLI and doing it by hand is miserable; the aggregation itself is
 * pure and unit-tested in `src/lib/services.ts`.
 */
export const getCcliUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ from: z.string().date(), to: z.string().date() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);

    // Four flat queries rather than one deeply-nested PostgREST join. The join
    // reads well but its inferred type is enormous, and it made `tsc` crawl for
    // minutes; joining four small maps here is both faster to compile and
    // easier for the next person to follow.
    const { data: plans } = await supabaseAdmin
      .from("service_plans")
      .select("id, service_date")
      .eq("is_template", false)
      .gte("service_date", data.from)
      .lte("service_date", data.to);
    const planDates = new Map<string, string>();
    for (const p of plans ?? [])
      if (p.service_date) planDates.set(p.id, p.service_date.slice(0, 10));
    if (planDates.size === 0) {
      return { rows: [], range: data };
    }

    const { data: items } = await supabaseAdmin
      .from("service_plan_items")
      .select("plan_id, arrangement_id")
      .in("plan_id", [...planDates.keys()])
      .not("arrangement_id", "is", null);
    const arrangementIds = [
      ...new Set(
        (items ?? []).map((i) => i.arrangement_id).filter((id): id is string => Boolean(id)),
      ),
    ];
    if (arrangementIds.length === 0) {
      return { rows: [], range: data };
    }

    const { data: arrangements } = await supabaseAdmin
      .from("song_arrangements")
      .select("id, song_id")
      .in("id", arrangementIds);
    const songIdOf = new Map<string, string>();
    for (const a of arrangements ?? []) songIdOf.set(a.id, a.song_id);

    const { data: songs } = await supabaseAdmin
      .from("songs")
      .select("id, title, ccli_number, author, copyright_holder")
      .in("id", [...new Set(songIdOf.values())]);
    const songById = new Map(songs?.map((s) => [s.id, s]) ?? []);

    const uses: UsageInput[] = [];
    for (const item of items ?? []) {
      const date = planDates.get(item.plan_id);
      const songId = item.arrangement_id ? songIdOf.get(item.arrangement_id) : undefined;
      const song = songId ? songById.get(songId) : undefined;
      if (!date || !song) continue;
      uses.push({
        songId: song.id,
        title: song.title,
        ccliNumber: song.ccli_number,
        author: song.author,
        copyrightHolder: song.copyright_holder,
        serviceDate: date,
      });
    }
    return { rows: aggregateCcliUsage(uses, { from: data.from, to: data.to }), range: data };
  });

/** A signed upload path for a song file. The bucket itself stays private. */
export const songUploadPath = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ song_id: z.string().uuid(), filename: z.string().trim().min(1).max(200) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const access = await accessFor(context.userId);
    assertPlanner(access);
    // Strip anything that could climb out of the song's folder.
    const safe = data.filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120);
    const path = `${data.song_id}/${Date.now().toString(36)}-${safe}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("song-files")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });
