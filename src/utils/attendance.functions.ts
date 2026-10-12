import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { resolveTimeZone, TIMEZONE_SETTING_KEY, zonedDayKey } from "@/lib/timezone";
import type { AttendanceRow } from "@/lib/service-attendance";

// Service attendance: the headcount somebody takes on Sunday.
//
// Staff only, both ways. The numbers themselves are not sensitive, but an
// attendance figure a church has not published is its own business, and the
// existing `is_staff` boundary is the one every other report already uses.

const ATTENDANCE_COLUMNS =
  "id, service_date, service_name, campus_id, adults, children, youth, online, children_from_checkin, notes, recorded_by, updated_at";

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const ok = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "superadmin" || r.role === "leader",
  );
  if (!ok) throw new Error("Staff access only");
}

async function churchTimeZone(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", TIMEZONE_SETTING_KEY)
    .maybeSingle();
  return resolveTimeZone(data?.value ?? null);
}

/**
 * Counts for the last N weeks, plus the children's check-in count per date.
 *
 * The check-in figures come back as their OWN map rather than being folded into
 * the counts: a church watching its children's ministry needs that line to stay
 * legible, and a date where children were checked in but nobody counted the
 * room still has to appear.
 */
export const listAttendance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ weeks: z.number().int().min(1).max(260).default(26) }))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const timeZone = await churchTimeZone();
    const today = zonedDayKey(new Date(), timeZone);
    const since = new Date(Date.now() - data.weeks * 7 * 86_400_000).toISOString().slice(0, 10);

    const [counts, checkins] = await Promise.all([
      supabaseAdmin
        .from("service_attendance")
        .select(ATTENDANCE_COLUMNS)
        .gte("service_date", since)
        .order("service_date", { ascending: false })
        .limit(2000),
      supabaseAdmin
        .from("checkin_sessions")
        .select("service_date")
        .gte("service_date", since)
        .limit(50000),
    ]);

    const checkinByDate: Record<string, number> = {};
    for (const c of checkins.data ?? []) {
      const date = (c.service_date ?? "").slice(0, 10);
      if (!date) continue;
      checkinByDate[date] = (checkinByDate[date] ?? 0) + 1;
    }

    return {
      rows: (counts.data ?? []) as AttendanceRow[],
      checkinByDate,
      today,
      timeZone,
    };
  });

const countInput = z.object({
  id: z.string().uuid().nullable().default(null),
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
  service_name: z.string().trim().min(1).max(80),
  campus_id: z.string().uuid().nullable().default(null),
  adults: z.number().int().min(0).max(1_000_000),
  youth: z.number().int().min(0).max(1_000_000),
  children: z.number().int().min(0).max(1_000_000),
  online: z.number().int().min(0).max(1_000_000),
  children_from_checkin: z.boolean().default(false),
  notes: z.string().trim().max(2000).nullable().default(null),
});

/**
 * Save one service's count.
 *
 * Counting the same service twice is the likeliest mistake here and it doubles
 * a church's attendance figure, so the same date + service + campus OVERWRITES
 * rather than adding a second row. Whoever counts gets to correct themselves by
 * simply entering it again, which is what they will try anyway.
 */
export const saveAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(countInput)
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const row = {
      service_date: data.service_date,
      service_name: data.service_name,
      campus_id: data.campus_id,
      adults: data.adults,
      youth: data.youth,
      children: data.children,
      online: data.online,
      children_from_checkin: data.children_from_checkin,
      notes: data.notes,
      recorded_by: context.userId,
    };

    if (data.id) {
      const { data: updated, error } = await supabaseAdmin
        .from("service_attendance")
        .update(row)
        .eq("id", data.id)
        .select(ATTENDANCE_COLUMNS)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!updated) throw new Error("That count no longer exists");
      return { row: updated as AttendanceRow };
    }

    // Match on the natural key by hand: `campus_id` is NULL for every church
    // not using multi-site, and an ON CONFLICT clause cannot see a NULL as a
    // conflict. Reading first is the honest version of the same intent.
    let existing = supabaseAdmin
      .from("service_attendance")
      .select("id")
      .eq("service_date", data.service_date)
      .eq("service_name", data.service_name);
    existing = data.campus_id
      ? existing.eq("campus_id", data.campus_id)
      : existing.is("campus_id", null);
    const { data: found } = await existing.maybeSingle();

    if (found) {
      const { data: updated, error } = await supabaseAdmin
        .from("service_attendance")
        .update(row)
        .eq("id", found.id)
        .select(ATTENDANCE_COLUMNS)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return { row: updated as AttendanceRow, replaced: true };
    }

    const { data: inserted, error } = await supabaseAdmin
      .from("service_attendance")
      .insert(row)
      .select(ATTENDANCE_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { row: inserted as AttendanceRow, replaced: false };
  });

export const deleteAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("service_attendance").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
