import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { inAudience, isLive, type AudienceType } from "@/lib/announcements";
import { htmlToPreview } from "@/lib/push";

// `push.server` pulls in `web-push`, a Node-only package. A static import here
// drags it into the client bundle for every route that loads this module, where
// its crypto dependencies throw on load and kill hydration. Import it lazily so
// it stays server-side; call sites are unchanged because this still returns a
// promise.
type PushArgs = Parameters<typeof import("@/utils/push.server").sendPushToUsers>;
async function sendPushToUsers(...args: PushArgs) {
  const mod = await import("@/utils/push.server");
  return mod.sendPushToUsers(...args);
}

// Same reasoning as above: `sanitize-html` is Node-only, so keep it off the
// client bundle. Announcement bodies are author-supplied HTML that three views
// hand straight to `dangerouslySetInnerHTML`, so every body is run through the
// allowlist on the way in *and* on the way out — rows written before this
// existed are no more trustworthy than a new one.
async function sanitizeBody(html: string): Promise<string> {
  const mod = await import("@/utils/sanitize-announcement.server");
  return mod.sanitizeAnnouncementHtml(html);
}

async function sanitizeBodies<T extends { body_html: string }>(rows: T[]): Promise<T[]> {
  const mod = await import("@/utils/sanitize-announcement.server");
  return rows.map((r) => ({ ...r, body_html: mod.sanitizeAnnouncementHtml(r.body_html) }));
}

const uuid = z.string().uuid();

export interface AnnouncementRow {
  id: string;
  title: string;
  body_html: string;
  publish_at: string;
  expires_at: string | null;
  audience_type: AudienceType;
  audience_group_ids: string[];
  audience_roles: string[];
  created_at: string;
  push_sent_at: string | null;
  push_sent_count: number;
  /** Multi-site: null means church-wide. */
  campus_id?: string | null;
}

const COLUMNS =
  "id, title, body_html, publish_at, expires_at, audience_type, audience_group_ids, audience_roles, created_at, push_sent_at, push_sent_count";

async function isStaffUser(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}

/**
 * The caller's live announcements. Works signed out too (audience "everyone"
 * only): reads run through a per-request client with the caller's token so
 * the `can_view_announcement()` policy decides, not this code.
 */
export const listMyAnnouncements = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { announcements: [] as (AnnouncementRow & { read: boolean })[] };
  const auth = getRequestHeader("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const client = createClient<Database>(url, key, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await client
    .from("announcements")
    .select(COLUMNS)
    .order("publish_at", { ascending: false })
    .limit(50);
  const rows = ((data ?? []) as AnnouncementRow[]).filter((a) => isLive(a));
  let readIds = new Set<string>();
  if (token && rows.length) {
    const { data: reads } = await client
      .from("announcement_reads")
      .select("announcement_id")
      .in(
        "announcement_id",
        rows.map((r) => r.id),
      );
    readIds = new Set((reads ?? []).map((r) => r.announcement_id));
  }
  const safe = await sanitizeBodies(rows);
  return { announcements: safe.map((a) => ({ ...a, read: readIds.has(a.id) })) };
});

/** Unread count for the tab-bar badge. */
export const unreadAnnouncementCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: live }, { data: reads }] = await Promise.all([
      supabase.from("announcements").select("id, publish_at, expires_at"),
      supabase.from("announcement_reads").select("announcement_id").eq("user_id", userId),
    ]);
    const readIds = new Set((reads ?? []).map((r) => r.announcement_id));
    const count = (live ?? []).filter((a) => isLive(a) && !readIds.has(a.id)).length;
    return { count };
  });

export const markAnnouncementRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ announcement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await supabaseAdmin
      .from("announcement_reads")
      .upsert(
        { announcement_id: data.announcement_id, user_id: context.userId },
        { onConflict: "announcement_id,user_id" },
      );
    return { ok: true as const };
  });

export const markAllAnnouncementsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: live } = await supabase
      .from("announcements")
      .select("id, publish_at, expires_at");
    const rows = (live ?? [])
      .filter((a) => isLive(a))
      .map((a) => ({ announcement_id: a.id, user_id: userId }));
    if (rows.length) {
      await supabaseAdmin
        .from("announcement_reads")
        .upsert(rows, { onConflict: "announcement_id,user_id" });
    }
    return { ok: true as const, marked: rows.length };
  });

/* --------------------------------- admin --------------------------------- */

export const adminListAnnouncements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const [{ data: rows }, { data: groups }, { data: reads }] = await Promise.all([
      supabaseAdmin
        .from("announcements")
        .select(COLUMNS)
        .order("publish_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("groups").select("id, name").order("name"),
      supabaseAdmin.from("announcement_reads").select("announcement_id"),
    ]);
    const readCounts: Record<string, number> = {};
    for (const r of reads ?? [])
      readCounts[r.announcement_id] = (readCounts[r.announcement_id] ?? 0) + 1;
    const safe = await sanitizeBodies((rows ?? []) as AnnouncementRow[]);
    return {
      ok: true as const,
      announcements: safe.map((a) => ({
        ...a,
        read_count: readCounts[a.id] ?? 0,
      })),
      groups: (groups ?? []) as { id: string; name: string }[],
    };
  });

const UpsertInput = z.object({
  id: uuid.optional(),
  title: z.string().min(1).max(160),
  body_html: z.string().max(100_000),
  publish_at: z.string().datetime({ offset: true }),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
  audience_type: z.enum(["everyone", "groups", "roles"]),
  audience_group_ids: z.array(uuid).max(50).optional(),
  audience_roles: z
    .array(z.enum(["member", "leader", "admin", "editor"]))
    .max(4)
    .optional(),
});

export const upsertAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => UpsertInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const row = {
      title: data.title.trim(),
      body_html: await sanitizeBody(data.body_html),
      publish_at: data.publish_at,
      expires_at: data.expires_at ?? null,
      audience_type: data.audience_type,
      audience_group_ids: data.audience_type === "groups" ? (data.audience_group_ids ?? []) : [],
      audience_roles: data.audience_type === "roles" ? (data.audience_roles ?? []) : [],
    };
    if (data.id) {
      const { error } = await supabaseAdmin.from("announcements").update(row).eq("id", data.id);
      if (error) return { ok: false as const, reason: error.message };
      return { ok: true as const, id: data.id };
    }
    const { data: inserted, error } = await supabaseAdmin
      .from("announcements")
      .insert({ ...row, created_by: context.userId })
      .select("id")
      .single();
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const, id: inserted.id };
  });

export const deleteAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ announcement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    await supabaseAdmin.from("announcements").delete().eq("id", data.announcement_id);
    return { ok: true as const };
  });

/** Every profile id in the announcement's audience (for push fan-out / preview counts). */
async function resolveAudienceUserIds(a: AnnouncementRow): Promise<string[]> {
  if (a.audience_type === "everyone") {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .is("archived_at", null)
      .eq("is_suspended", false);
    return (data ?? []).map((p) => p.id);
  }
  if (a.audience_type === "groups") {
    if (a.audience_group_ids.length === 0) return [];
    const { data } = await supabaseAdmin
      .from("group_members")
      .select("person_id, group_id")
      .eq("status", "active")
      .in("group_id", a.audience_group_ids);
    return Array.from(new Set((data ?? []).map((m) => m.person_id)));
  }
  if (a.audience_roles.length === 0) return [];
  const { data } = await supabaseAdmin.from("user_roles").select("user_id, role");
  const ids = (data ?? [])
    .filter((r) => inAudience(a, { groupIds: [], roles: [r.role as string] }))
    .map((r) => r.user_id);
  return Array.from(new Set(ids));
}

/** How many people (and subscribed devices) a send would reach. */
export const previewAnnouncementReach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ announcement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const { data: a } = await supabaseAdmin
      .from("announcements")
      .select(COLUMNS)
      .eq("id", data.announcement_id)
      .maybeSingle();
    if (!a) return { ok: false as const, reason: "not_found" as const };
    const ids = await resolveAudienceUserIds(a as AnnouncementRow);
    const { count } = ids.length
      ? await supabaseAdmin
          .from("push_subscriptions")
          .select("id", { count: "exact", head: true })
          .in("person_id", ids)
      : { count: 0 };
    return { ok: true as const, people: ids.length, devices: count ?? 0 };
  });

/** Send (or re-send) the push notification for a live announcement. */
/**
 * Send the push for one announcement. Shared by the admin "Send push" button
 * and the scheduler's announcement.push job. Idempotent: an announcement
 * whose push already went out is skipped.
 */
export async function pushAnnouncementById(
  announcementId: string,
  opts: { requireLive?: boolean } = {},
): Promise<
  | { ok: true; sent: number; failed: number; pruned: number; skipped: number; people: number }
  | { ok: false; reason: "not_found" | "not_live" | "not_configured" | "already_sent" }
> {
  const { data: a } = await supabaseAdmin
    .from("announcements")
    .select(COLUMNS)
    .eq("id", announcementId)
    .maybeSingle();
  if (!a) return { ok: false, reason: "not_found" };
  if (a.push_sent_at) return { ok: false, reason: "already_sent" };
  if (opts.requireLive !== false && !isLive(a)) return { ok: false, reason: "not_live" };
  const ids = await resolveAudienceUserIds(a as AnnouncementRow);
  const result = await sendPushToUsers({
    userIds: ids,
    category: "announcements",
    title: a.title,
    body: htmlToPreview(a.body_html),
    url: `/app/inbox?open=${a.id}`,
    tag: `announcement-${a.id}`,
  });
  if (!result.configured) return { ok: false, reason: "not_configured" };
  await supabaseAdmin
    .from("announcements")
    .update({ push_sent_at: new Date().toISOString(), push_sent_count: result.sent })
    .eq("id", a.id);
  return {
    ok: true,
    sent: result.sent,
    failed: result.failed,
    pruned: result.pruned,
    skipped: result.skipped,
    people: ids.length,
  };
}

export const sendAnnouncementPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ announcement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const r = await pushAnnouncementById(data.announcement_id);
    if (!r.ok) return { ok: false as const, reason: r.reason };
    return {
      ok: true as const,
      sent: r.sent,
      failed: r.failed,
      pruned: r.pruned,
      skipped: r.skipped,
      configured: true,
      people: r.people,
    };
  });
