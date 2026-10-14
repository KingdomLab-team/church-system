import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveTimeZone, TIMEZONE_SETTING_KEY } from "@/lib/timezone";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { performCheckIn } from "@/utils/checkin.functions";
import { generateToken } from "@/utils/email.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { verifiedHouseholdId } from "@/utils/household-access.server";

// Lazy so `web-push` (Node-only) stays out of the client bundle. See the same
// note in announcements.functions.ts.
type PushArgs = Parameters<typeof import("@/utils/push.server").sendPushToUsers>;
async function sendPushToUsers(...args: PushArgs) {
  const mod = await import("@/utils/push.server");
  return mod.sendPushToUsers(...args);
}

import {
  allEligible,
  eligibleChildIds,
  generatePendingCode,
  isPendingExpired,
  isServiceDay,
  localDateKey,
  parseServiceDays,
  parseWindowMinutes,
  pendingExpiresAt,
  pendingQrUrl,
} from "@/lib/checkin-mobile";

// Mobile pre-check-in. The app creates a PENDING check-in; the kiosk confirms
// it at the church through the same `performCheckIn` the desk uses. Nothing
// here can produce a completed check-in without a staff confirmation.

const uuid = z.string().uuid();

async function isStaffUser(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}

async function checkinConfig() {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", ["checkin.service_days", "checkin.mobile_window_minutes", TIMEZONE_SETTING_KEY]);
  const cfg: Record<string, string> = {};
  for (const r of data ?? []) cfg[r.key] = (r.value ?? "").trim();
  return {
    serviceDays: parseServiceDays(cfg["checkin.service_days"]),
    windowMinutes: parseWindowMinutes(cfg["checkin.mobile_window_minutes"]),
    // The service day and the service_date column follow the CHURCH's clock,
    // not the server's. On Vercel the server runs in UTC, so a Saturday-evening
    // pre-check-in on the West Coast used to be filed under Sunday.
    timeZone: resolveTimeZone(cfg[TIMEZONE_SETTING_KEY]),
  };
}

/**
 * The children this person may pre-check-in (household + confirmed links).
 *
 * SEC-02b: the household comes from current_household_id() through the
 * caller's own client, so an unconfirmed address match onto a family with
 * children grants nothing here, the same as it grants nothing through RLS.
 */
async function eligibleChildrenFor(supabase: SupabaseClient<Database>, userId: string) {
  const [householdId, { data: links }] = await Promise.all([
    verifiedHouseholdId(supabase),
    supabaseAdmin
      .from("child_parents")
      .select("child_id")
      .eq("parent_id", userId)
      .eq("status", "confirmed"),
  ]);
  const linkedIds = (links ?? []).map((l) => l.child_id);
  const filters: string[] = [];
  if (householdId) filters.push(`household_id.eq.${householdId}`);
  if (linkedIds.length) filters.push(`id.in.(${linkedIds.join(",")})`);
  if (filters.length === 0) return { householdId, children: [] };
  const { data: kids } = await supabaseAdmin
    .from("household_members")
    .select("id, household_id, first_name, last_name, date_of_birth, photo_url, allergies")
    .eq("member_kind", "child")
    .eq("active", true)
    .or(filters.join(","));
  const ok = new Set(
    eligibleChildIds({ householdId, linkedChildIds: linkedIds, children: kids ?? [] }),
  );
  return { householdId, children: (kids ?? []).filter((k) => ok.has(k.id)) };
}

function origin(): string {
  const o = getRequestHeader("origin");
  if (o) return o.replace(/\/$/, "");
  const host = getRequestHeader("host");
  return host ? `https://${host}` : "";
}

/** Everything the app screen needs: children, rooms, today's status, pending. */
export const getMobileCheckinContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = context.userId;
    const now = new Date();
    const [cfg, { children }, { data: rooms }, { data: pending }] = await Promise.all([
      checkinConfig(),
      eligibleChildrenFor(context.supabase, userId),
      supabaseAdmin
        .from("checkin_rooms")
        .select("id, name, min_age_months, max_age_months, sort_order")
        .eq("active", true)
        .order("sort_order"),
      supabaseAdmin
        .from("checkin_pending")
        .select(
          "id, code, token, child_ids, room_assignments, service_date, status, expires_at, created_at",
        )
        .eq("requested_by", userId)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);
    const live = (pending ?? []).filter((p) => !isPendingExpired(p, now));
    // Today's confirmed sessions for these children, so the card can say "checked in".
    const childIds = children.map((c) => c.id);
    const { data: sessions } = childIds.length
      ? await supabaseAdmin
          .from("checkin_sessions")
          .select("child_id, room_id, security_code, status")
          .in("child_id", childIds)
          .eq("service_date", localDateKey(now, cfg.timeZone))
          .eq("status", "checked_in")
      : { data: [] };
    return {
      serviceDays: cfg.serviceDays,
      windowMinutes: cfg.windowMinutes,
      isServiceDay: isServiceDay(now, cfg.serviceDays, cfg.timeZone),
      children,
      rooms: rooms ?? [],
      pending: live.map((p) => ({ ...p, qr_url: pendingQrUrl(origin(), p.token) })),
      checkedIn: sessions ?? [],
    };
  });

const CreateInput = z.object({
  child_ids: z.array(uuid).min(1).max(12),
  room_assignments: z.record(uuid, uuid),
});

export const createPendingCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => CreateInput.parse(i))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    const now = new Date();
    const cfg = await checkinConfig();
    if (!isServiceDay(now, cfg.serviceDays, cfg.timeZone))
      return { ok: false as const, reason: "not_service_day" as const };

    // Enforce eligibility server-side: every requested child must be one of
    // this person's own household children or confirmed-linked children.
    const { householdId, children } = await eligibleChildrenFor(context.supabase, userId);
    const eligible = children.map((c) => c.id);
    if (!allEligible(data.child_ids, eligible))
      return { ok: false as const, reason: "not_eligible" as const };

    const { data: rooms } = await supabaseAdmin
      .from("checkin_rooms")
      .select("id")
      .eq("active", true);
    const roomIds = new Set((rooms ?? []).map((r) => r.id));
    const assignments: Record<string, string> = {};
    for (const id of data.child_ids) {
      const room = data.room_assignments[id];
      if (!room || !roomIds.has(room)) return { ok: false as const, reason: "no_room" as const };
      assignments[id] = room;
    }

    // Replace any still-open pending request from this person (one active at a time).
    await supabaseAdmin
      .from("checkin_pending")
      .update({ status: "cancelled" })
      .eq("requested_by", userId)
      .eq("status", "pending");

    const serviceDate = localDateKey(now, cfg.timeZone);
    let inserted: { id: string; code: string; token: string; expires_at: string } | null = null;
    for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
      const { data: row, error } = await supabaseAdmin
        .from("checkin_pending")
        .insert({
          code: generatePendingCode(),
          token: generateToken(),
          requested_by: userId,
          household_id: householdId,
          child_ids: data.child_ids,
          room_assignments: assignments,
          service_date: serviceDate,
          expires_at: pendingExpiresAt(now, cfg.windowMinutes).toISOString(),
        })
        .select("id, code, token, expires_at")
        .single();
      if (!error && row) inserted = row;
      else if (error && !/duplicate|unique/i.test(error.message))
        return { ok: false as const, reason: error.message };
    }
    if (!inserted) return { ok: false as const, reason: "could_not_allocate_code" as const };
    return {
      ok: true as const,
      pending: { ...inserted, qr_url: pendingQrUrl(origin(), inserted.token) },
    };
  });

export const cancelPendingCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ pending_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await supabaseAdmin
      .from("checkin_pending")
      .update({ status: "cancelled" })
      .eq("id", data.pending_id)
      .eq("requested_by", context.userId)
      .eq("status", "pending");
    return { ok: true as const };
  });

/* --------------------------------- kiosk --------------------------------- */

const LookupInput = z.object({
  code: z.string().min(4).max(8).optional(),
  token: z.string().min(16).max(128).optional(),
});

/** Staff: find a pending check-in by short code or QR token. */
export const lookupPendingCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => LookupInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const now = new Date();
    const { timeZone } = await checkinConfig();
    let q = supabaseAdmin
      .from("checkin_pending")
      .select(
        "id, code, child_ids, room_assignments, service_date, status, expires_at, requested_by, household_id",
      )
      .eq("status", "pending")
      .eq("service_date", localDateKey(now, timeZone));
    if (data.token) q = q.eq("token", data.token);
    else if (data.code) q = q.eq("code", data.code.trim().toUpperCase());
    else return { ok: false as const, reason: "missing" as const };
    const { data: row } = await q.maybeSingle();
    if (!row) return { ok: false as const, reason: "not_found" as const };
    if (isPendingExpired(row, now)) {
      await supabaseAdmin.from("checkin_pending").update({ status: "expired" }).eq("id", row.id);
      return { ok: false as const, reason: "expired" as const };
    }
    const [{ data: kids }, { data: parent }, { data: rooms }] = await Promise.all([
      supabaseAdmin
        .from("household_members")
        .select("id, first_name, last_name, date_of_birth, photo_url, allergies, household_id")
        .in("id", row.child_ids),
      supabaseAdmin
        .from("profiles")
        .select("first_name, last_name, phone")
        .eq("id", row.requested_by)
        .maybeSingle(),
      supabaseAdmin.from("checkin_rooms").select("id, name").eq("active", true),
    ]);
    return {
      ok: true as const,
      pending: row,
      children: kids ?? [],
      parent_name: `${parent?.first_name ?? ""} ${parent?.last_name ?? ""}`.trim() || "Parent",
      parent_phone: parent?.phone ?? null,
      rooms: rooms ?? [],
    };
  });

const ConfirmInput = z.object({
  pending_id: uuid,
  /** The kiosk may adjust rooms before confirming. */
  room_assignments: z.record(uuid, uuid).optional(),
});

/** Staff: confirm a pending check-in. This is the only path to a real session. */
export const confirmPendingCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ConfirmInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaffUser(context.userId)))
      return { ok: false as const, reason: "forbidden" as const };
    const now = new Date();
    const { data: row } = await supabaseAdmin
      .from("checkin_pending")
      .select("id, child_ids, room_assignments, service_date, status, expires_at, requested_by")
      .eq("id", data.pending_id)
      .maybeSingle();
    if (!row) return { ok: false as const, reason: "not_found" as const };
    if (isPendingExpired(row, now)) return { ok: false as const, reason: "expired" as const };

    const assignments = {
      ...(row.room_assignments as Record<string, string>),
      ...(data.room_assignments ?? {}),
    };
    const result = await performCheckIn({
      childIds: row.child_ids,
      roomAssignments: assignments,
      serviceDate: row.service_date,
      checkedInBy: context.userId,
    });
    if (!result.ok) return { ok: false as const, reason: result.reason };

    await supabaseAdmin
      .from("checkin_pending")
      .update({
        status: "confirmed",
        confirmed_by: context.userId,
        confirmed_at: now.toISOString(),
      })
      .eq("id", row.id);

    void sendPushToUsers({
      userIds: [row.requested_by],
      category: "checkin",
      title: "Checked in",
      body: `${result.sessions.length} child${result.sessions.length === 1 ? "" : "ren"} checked in. Security code ${Object.values(result.codesByChild)[0] ?? ""}.`,
      url: "/app/checkin",
      tag: `checkin-${row.id}`,
    }).catch(() => undefined);

    return { ok: true as const, sessions: result.sessions, codesByChild: result.codesByChild };
  });
