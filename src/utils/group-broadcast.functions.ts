import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { pushAnnouncementById } from "./announcements.functions";
import { checkDraft, type RsvpResponse } from "@/lib/group-broadcast";

// A group's own noticeboard.
//
// Leader-to-group only, in one direction. Every write is checked against
// `is_group_leader` server-side even though RLS enforces the same thing — these
// run with the service-role client, which bypasses RLS, so the check has to
// live here too or it does not exist at all.

const uuid = z.string().uuid();

async function isLeaderOf(groupId: string, userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("group_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("person_id", userId)
    .eq("status", "active")
    .maybeSingle();
  return data?.role === "leader" || data?.role === "co_leader";
}

async function isMemberOf(groupId: string, userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("group_members")
    .select("id")
    .eq("group_id", groupId)
    .eq("person_id", userId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

async function isStaff(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "superadmin" || r.role === "leader",
  );
}

/** Members see the group's notices and what it is doing next. Members only. */
export const getGroupBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ group_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const member = await isMemberOf(data.group_id, context.userId);
    const leader = member && (await isLeaderOf(data.group_id, context.userId));
    if (!member && !(await isStaff(context.userId))) {
      return { ok: false as const, reason: "not_a_member" as const };
    }

    const [{ data: announcements }, { data: events }] = await Promise.all([
      supabaseAdmin
        .from("announcements")
        .select("id, title, body_html, publish_at, expires_at, push_sent_at, push_sent_count")
        .eq("group_id", data.group_id)
        .order("publish_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("events")
        .select("id, title, description, location, starts_at, duration_minutes, all_day")
        .eq("group_id", data.group_id)
        .gte("starts_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
        .order("starts_at")
        .limit(50),
    ]);

    const eventIds = (events ?? []).map((e) => e.id);
    const { data: rsvps } = eventIds.length
      ? await supabaseAdmin
          .from("event_rsvps")
          .select("id, event_id, person_id, response, guests, occurrence_date")
          .in("event_id", eventIds)
      : {
          data: [] as {
            id: string;
            event_id: string;
            person_id: string;
            response: string;
            guests: number;
            occurrence_date: string | null;
          }[],
        };

    // `postGroupAnnouncement` escapes what a leader types, but the same table
    // is also written by `upsertAnnouncement` from the admin editor, and the
    // board renders `body_html` with `dangerouslySetInnerHTML`. Sanitize on the
    // way out so this view cannot be reached through the other writer, or by a
    // row stored before sanitizing existed.
    const { sanitizeAnnouncementHtml } = await import("@/utils/sanitize-announcement.server");

    return {
      ok: true as const,
      is_leader: leader,
      my_id: context.userId,
      // A member only ever sees notices that are actually live; a leader also
      // sees their own scheduled and finished ones, which is what makes
      // scheduling usable.
      announcements: (announcements ?? [])
        .filter((a) => {
          if (leader) return true;
          const now = new Date().toISOString();
          return a.publish_at <= now && (!a.expires_at || a.expires_at > now);
        })
        .map((a) => ({ ...a, body_html: sanitizeAnnouncementHtml(a.body_html) })),
      events: events ?? [],
      rsvps: (rsvps ?? []).map((r) => ({
        id: r.id,
        event_id: r.event_id,
        person_id: r.person_id,
        response: r.response as RsvpResponse,
        guests: r.guests,
        occurrence_date: r.occurrence_date,
      })),
    };
  });

/**
 * Post a notice to the group.
 *
 * The audience is set here, from the group id, and is never taken from the
 * caller: that is what stops a leader reaching anybody outside their group,
 * independently of the RLS policy that says the same thing.
 */
export const postGroupAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        group_id: uuid,
        title: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(4000),
        publish_at: z.string().datetime().nullable().default(null),
        expires_at: z.string().datetime().nullable().default(null),
        push: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    if (!(await isLeaderOf(data.group_id, context.userId))) {
      throw new Error("Only this group's leaders can post to it.");
    }
    const problem = checkDraft({
      title: data.title,
      body: data.body,
      publishAt: data.publish_at,
      expiresAt: data.expires_at,
    });
    if (problem) throw new Error(problem.message);

    const { data: row, error } = await supabaseAdmin
      .from("announcements")
      .insert({
        title: data.title,
        // Plain text from a phone keyboard, escaped into paragraphs. A leader
        // gets no HTML editor, so nothing they type can become markup.
        body_html: toParagraphs(data.body),
        group_id: data.group_id,
        audience_type: "groups",
        audience_group_ids: [data.group_id],
        audience_roles: [],
        publish_at: data.publish_at ?? new Date().toISOString(),
        expires_at: data.expires_at,
        created_by: context.userId,
      })
      .select("id, publish_at")
      .single();
    if (error) throw new Error(error.message);

    // Push only once it is actually live. A scheduled notice is pushed by the
    // existing scheduler job, the same as a church-wide one.
    let pushed: { sent: number } | null = null;
    if (data.push && row.publish_at <= new Date().toISOString()) {
      const r = await pushAnnouncementById(row.id);
      if (r.ok) pushed = { sent: r.sent };
    }
    return { id: row.id, pushed };
  });

export const deleteGroupAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ announcement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: a } = await supabaseAdmin
      .from("announcements")
      .select("id, group_id")
      .eq("id", data.announcement_id)
      .maybeSingle();
    if (!a?.group_id) throw new Error("That notice no longer exists.");
    if (!(await isLeaderOf(a.group_id, context.userId))) throw new Error("Forbidden");
    await supabaseAdmin.from("announcements").delete().eq("id", a.id);
    return { ok: true as const };
  });

/**
 * Put something on the group's calendar.
 *
 * Always unpublished: a group's own meeting is not church news, and a leader
 * putting things on the public calendar is a decision for staff. Staff can
 * publish one afterwards from the events admin if the church wants it there.
 */
export const saveGroupEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        group_id: uuid,
        event_id: uuid.nullable().default(null),
        title: z.string().trim().min(1).max(160),
        description: z.string().trim().max(2000).nullable().default(null),
        location: z.string().trim().max(200).nullable().default(null),
        starts_at: z.string().datetime(),
        duration_minutes: z
          .number()
          .int()
          .min(0)
          .max(24 * 60)
          .default(90),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    if (!(await isLeaderOf(data.group_id, context.userId))) {
      throw new Error("Only this group's leaders can change its calendar.");
    }
    const row = {
      title: data.title,
      description: data.description,
      location: data.location,
      starts_at: data.starts_at,
      duration_minutes: data.duration_minutes,
      group_id: data.group_id,
      published: false,
      is_service: false,
    };
    if (data.event_id) {
      const { data: existing } = await supabaseAdmin
        .from("events")
        .select("id, group_id")
        .eq("id", data.event_id)
        .maybeSingle();
      if (existing?.group_id !== data.group_id) throw new Error("That event is not this group's.");
      const { error } = await supabaseAdmin.from("events").update(row).eq("id", data.event_id);
      if (error) throw new Error(error.message);
      return { id: data.event_id };
    }
    const { data: ins, error } = await supabaseAdmin
      .from("events")
      .insert({ ...row, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: ins.id };
  });

export const deleteGroupEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ event_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: e } = await supabaseAdmin
      .from("events")
      .select("id, group_id")
      .eq("id", data.event_id)
      .maybeSingle();
    if (!e?.group_id) throw new Error("That event no longer exists.");
    if (!(await isLeaderOf(e.group_id, context.userId))) throw new Error("Forbidden");
    await supabaseAdmin.from("events").delete().eq("id", e.id);
    return { ok: true as const };
  });

/**
 * "I'm coming." One tap.
 *
 * Deliberately not the ticketing machinery: that exists for capacity, waitlists
 * and money. Answering again replaces the answer rather than adding a second
 * one, which is what would quietly double a leader's headcount.
 */
export const setMyRsvp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        event_id: uuid,
        occurrence_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .default(null),
        response: z.enum(["yes", "no", "maybe"]),
        guests: z.number().int().min(0).max(20).default(0),
        note: z.string().trim().max(500).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: event } = await supabaseAdmin
      .from("events")
      .select("id, group_id, published")
      .eq("id", data.event_id)
      .maybeSingle();
    if (!event) throw new Error("That event no longer exists.");
    const allowed =
      event.published === true ||
      (event.group_id ? await isMemberOf(event.group_id, context.userId) : false);
    if (!allowed) throw new Error("You cannot RSVP to that.");

    let find = supabaseAdmin
      .from("event_rsvps")
      .select("id")
      .eq("event_id", data.event_id)
      .eq("person_id", context.userId);
    find = data.occurrence_date
      ? find.eq("occurrence_date", data.occurrence_date)
      : find.is("occurrence_date", null);
    const { data: existing } = await find.maybeSingle();

    const row = {
      event_id: data.event_id,
      person_id: context.userId,
      occurrence_date: data.occurrence_date,
      response: data.response,
      guests: data.guests,
      note: data.note,
    };
    if (existing) {
      const { error } = await supabaseAdmin.from("event_rsvps").update(row).eq("id", existing.id);
      if (error) throw new Error(error.message);
      return { ok: true as const, id: existing.id };
    }
    const { data: ins, error } = await supabaseAdmin
      .from("event_rsvps")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true as const, id: ins.id };
  });

/** Plain text from a phone keyboard, safely into paragraphs. */
function toParagraphs(text: string): string {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escape(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
