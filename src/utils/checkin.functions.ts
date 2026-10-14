import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/utils/admin.server";
import { generateSecurityCode } from "@/lib/checkin";
import { verifiedHouseholdId } from "@/utils/household-access.server";

const TWILIO_KEYS = ["twilio.account_sid", "twilio.auth_token", "twilio.from_number"] as const;

async function ensureStaff(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: any) => r.role === "admin" || r.role === "leader");
}

// ---- Check-in ----

const CheckInInput = z.object({
  child_ids: z.array(z.string().uuid()).min(1),
  room_assignments: z.record(z.string().uuid(), z.string().uuid()),
  service_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const checkInChildren = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CheckInInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const, reason: "forbidden" };
    return performCheckIn({
      childIds: data.child_ids,
      roomAssignments: data.room_assignments,
      serviceDate: data.service_date ?? new Date().toISOString().slice(0, 10),
      checkedInBy: userId,
    });
  });

export interface PerformCheckInInput {
  childIds: string[];
  roomAssignments: Record<string, string>;
  serviceDate: string;
  /** Staff user completing the check-in (the kiosk operator). */
  checkedInBy: string;
}

/**
 * The one check-in implementation: creates `checkin_sessions` rows with a
 * shared security code per household (reusing an open code for siblings
 * already checked in today). Used by the kiosk directly and by the mobile
 * pre-check-in confirmation, so labels, codes, and check-out never diverge.
 */
export async function performCheckIn(input: PerformCheckInInput) {
  const data = { child_ids: input.childIds, room_assignments: input.roomAssignments };
  const serviceDate = input.serviceDate;
  const userId = input.checkedInBy;

  {
    // Load child members to find their household
    const { data: kids } = await supabaseAdmin
      .from("household_members")
      .select("id, household_id, first_name, last_name")
      .eq("member_kind", "child")
      .in("id", data.child_ids);
    if (!kids || kids.length === 0) return { ok: false as const, reason: "no_children" };

    // Group by household for shared codes
    const byHousehold = new Map<string, typeof kids>();
    const noHouseholdGroup: typeof kids = [];
    for (const k of kids) {
      if (k.household_id) {
        const arr = byHousehold.get(k.household_id) ?? [];
        arr.push(k);
        byHousehold.set(k.household_id, arr);
      } else {
        noHouseholdGroup.push(k);
      }
    }

    const sessionsToInsert: any[] = [];
    const codesByChild: Record<string, string> = {};

    // For each household, find existing code or generate one
    for (const [hh, members] of byHousehold.entries()) {
      const memberIds = members.map((m) => m.id);
      const { data: existing } = await supabaseAdmin
        .from("checkin_sessions")
        .select("security_code, child_id")
        .in("child_id", memberIds)
        .eq("service_date", serviceDate)
        .eq("status", "checked_in")
        .limit(1);
      // Also check siblings in same household with open session today
      let sharedCode: string | null = existing && existing[0] ? existing[0].security_code : null;
      if (!sharedCode) {
        const { data: siblings } = await supabaseAdmin
          .from("household_members")
          .select("id")
          .eq("member_kind", "child")
          .eq("household_id", hh);
        const sibIds = (siblings ?? []).map((s) => s.id);
        if (sibIds.length) {
          const { data: sib } = await supabaseAdmin
            .from("checkin_sessions")
            .select("security_code")
            .in("child_id", sibIds)
            .eq("service_date", serviceDate)
            .eq("status", "checked_in")
            .limit(1);
          if (sib && sib[0]) sharedCode = sib[0].security_code;
        }
      }
      if (!sharedCode) sharedCode = generateSecurityCode();
      for (const m of members) {
        const room_id = data.room_assignments[m.id];
        if (!room_id) continue;
        codesByChild[m.id] = sharedCode;
        sessionsToInsert.push({
          child_id: m.id,
          room_id,
          service_date: serviceDate,
          security_code: sharedCode,
          checked_in_by: userId,
        });
      }
    }
    // Children with no household: each gets unique code
    for (const m of noHouseholdGroup) {
      const room_id = data.room_assignments[m.id];
      if (!room_id) continue;
      const code = generateSecurityCode();
      codesByChild[m.id] = code;
      sessionsToInsert.push({
        child_id: m.id,
        room_id,
        service_date: serviceDate,
        security_code: code,
        checked_in_by: userId,
      });
    }

    if (sessionsToInsert.length === 0) return { ok: false as const, reason: "no_rooms" };

    const { data: inserted, error } = await supabaseAdmin
      .from("checkin_sessions")
      .insert(sessionsToInsert)
      .select("id, child_id, room_id, security_code, checked_in_at, service_date");
    if (error) return { ok: false as const, reason: error.message };

    return { ok: true as const, sessions: inserted ?? [], codesByChild };
  }
}

// ---- Check-out lookup ----

const LookupInput = z.object({ code: z.string().min(1).max(8) });

export const lookupByCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => LookupInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const, sessions: [] };
    const code = data.code.trim().toUpperCase();

    const { data: sessions } = await supabaseAdmin
      .from("checkin_sessions")
      .select("id, child_id, room_id, service_date, security_code, checked_in_at, status")
      .eq("security_code", code)
      .eq("status", "checked_in")
      .order("checked_in_at", { ascending: true });

    if (!sessions || sessions.length === 0) return { ok: true as const, sessions: [] };

    const childIds = sessions.map((s) => s.child_id);
    const { data: kids } = await supabaseAdmin
      .from("household_members")
      .select("id, first_name, last_name, photo_url, allergies, household_id")
      .in("id", childIds);

    const { data: pickups } = await supabaseAdmin
      .from("authorized_pickups")
      .select("id, child_id, name, relationship, phone")
      .in("child_id", childIds);

    const { data: restricted } = await supabaseAdmin
      .from("restricted_pickups")
      .select("id, child_id, name, reason")
      .in("child_id", childIds);

    const { data: rooms } = await supabaseAdmin.from("checkin_rooms").select("id, name");

    // Household primary/secondary contacts are always authorized to pick up.
    const householdIds = Array.from(
      new Set((kids ?? []).map((k) => k.household_id).filter(Boolean)),
    ) as string[];
    const contacts: {
      household_id: string;
      member_id: string;
      name: string;
      phone: string | null;
      role: "primary" | "secondary";
    }[] = [];
    if (householdIds.length) {
      const { data: hhs } = await supabaseAdmin
        .from("households")
        .select("id, primary_member_id, secondary_member_id")
        .in("id", householdIds);
      const contactIds = (hhs ?? [])
        .flatMap((h) => [h.primary_member_id, h.secondary_member_id])
        .filter(Boolean) as string[];
      if (contactIds.length) {
        const { data: contactMembers } = await supabaseAdmin
          .from("household_members")
          .select("id, first_name, last_name, phone")
          .in("id", contactIds);
        for (const h of hhs ?? []) {
          for (const role of ["primary", "secondary"] as const) {
            const memberId = role === "primary" ? h.primary_member_id : h.secondary_member_id;
            const m = (contactMembers ?? []).find((cm) => cm.id === memberId);
            if (!m) continue;
            const name = [m.first_name, m.last_name].filter(Boolean).join(" ");
            if (!name) continue;
            contacts.push({
              household_id: h.id,
              member_id: m.id,
              name,
              phone: m.phone,
              role,
            });
          }
        }
      }
    }

    return {
      ok: true as const,
      sessions,
      children: kids ?? [],
      pickups: pickups ?? [],
      restricted: restricted ?? [],
      rooms: rooms ?? [],
      contacts,
    };
  });

// ---- Check-out confirm ----

const CheckoutInput = z.object({
  session_ids: z.array(z.string().uuid()).min(1),
  picked_up_by: z.string().min(1).max(200),
  was_unlisted: z.boolean().optional(),
});

export const checkOutSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CheckoutInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const };
    const note = data.was_unlisted
      ? `${data.picked_up_by} (unlisted — verified ID)`
      : data.picked_up_by;
    const { error } = await supabaseAdmin
      .from("checkin_sessions")
      .update({
        checked_out_at: new Date().toISOString(),
        checked_out_by: userId,
        checked_out_to: note,
        status: "checked_out",
      })
      .in("id", data.session_ids);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

// ---- Flag alert ----

const AlertInput = z.object({ session_id: z.string().uuid() });

export const flagSessionAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AlertInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const };
    const { error } = await supabaseAdmin
      .from("checkin_sessions")
      .update({ status: "alert" })
      .eq("id", data.session_id);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

// ---- sendCheckinAlert wrapper ----

const SendAlertInput = z.object({
  child_id: z.string().uuid(),
  child_name: z.string().min(1).max(200),
  to_phone: z.string().min(4).max(32),
  reason: z.enum(["unlisted_pickup", "manual_alert"]),
  pickup_name: z.string().max(200).nullable().optional(),
  contact_id: z.string().uuid().nullable().optional(),
});

export const sendCheckinAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendAlertInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) {
      return { ok: false as const, sent: false, reason: "forbidden" as const };
    }

    // Twilio config
    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", [...TWILIO_KEYS, "church.name"] as unknown as string[]);
    const cfg: Record<string, string> = {};
    for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
    const sid = cfg["twilio.account_sid"];
    const token = cfg["twilio.auth_token"];
    const from = cfg["twilio.from_number"];
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;

    if (!sid || !token || !from) {
      return { ok: true as const, sent: false, reason: "twilio_not_configured" as const };
    }

    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    let body: string;
    if (data.reason === "unlisted_pickup") {
      body = `${churchName}: ${data.child_name} was picked up by an unlisted person (${data.pickup_name ?? "unknown"}) at ${time}. Contact us if this was not authorized.`;
    } else {
      body = `${churchName}: ${data.child_name} has been flagged as needing attention in check-in at ${time}. Please return to the check-in desk.`;
    }

    const auth = "Basic " + Buffer.from(`${sid}:${token}`).toString("base64");
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

    let twilioSid: string | null = null;
    let errorMessage: string | null = null;
    let status: "sent" | "failed" = "sent";

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: data.to_phone, From: from, Body: body }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
        code?: number;
      };
      if (!res.ok) {
        status = "failed";
        errorMessage = json.message
          ? `${json.code ?? res.status}: ${json.message}`
          : `HTTP ${res.status}`;
      } else {
        twilioSid = json.sid ?? null;
      }
    } catch (e) {
      status = "failed";
      errorMessage = e instanceof Error ? e.message : "Network error";
    }

    await supabaseAdmin.from("sms_messages").insert({
      direction: "outbound",
      to_phone: data.to_phone,
      from_phone: from,
      to_name: data.pickup_name ?? null,
      body,
      status,
      error_message: errorMessage,
      twilio_sid: twilioSid,
      sent_by: userId,
      contact_id: data.contact_id ?? null,
    });

    if (data.contact_id) {
      await supabaseAdmin.from("contact_activity").insert({
        contact_id: data.contact_id,
        activity_type: "checkin_alert",
        description: `Check-in alert (${data.reason}) for ${data.child_name}: ${body}`,
        created_by: userId,
      });
    }

    return {
      ok: true as const,
      sent: status === "sent",
      sid: twilioSid,
      error: errorMessage,
    };
  });

// ---- Active sessions count (for sidebar badge) ----

export const countActiveCheckins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { count: 0 };
    const { count } = await supabaseAdmin
      .from("checkin_sessions")
      .select("id", { count: "exact", head: true })
      .eq("status", "checked_in");
    return { count: count ?? 0 };
  });

// ---- Signed photo URL ----

const SignedPhotoInput = z.object({ path: z.string().min(1).max(500) });

export const getSignedChildPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SignedPhotoInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Path format: "{child_id}/{filename}"
    const childId = data.path.split("/")[0];
    if (!childId || !/^[0-9a-f-]{36}$/i.test(childId)) {
      return { url: null as string | null };
    }

    const isStaff = await ensureStaff(supabase, userId);
    if (!isStaff) {
      // Verify caller is a parent of this child (via household or child_parents)
      const { data: child } = await supabaseAdmin
        .from("household_members")
        .select("household_id")
        .eq("id", childId)
        .maybeSingle();

      let allowed = false;
      if (child?.household_id) {
        // SEC-02b: the verified household, not the address-matched column.
        const householdId = await verifiedHouseholdId(supabase);
        if (householdId && householdId === child.household_id) allowed = true;
      }
      if (!allowed) {
        const { data: link } = await supabaseAdmin
          .from("child_parents")
          .select("status")
          .eq("child_id", childId)
          .eq("parent_id", userId)
          .eq("status", "confirmed")
          .maybeSingle();
        if (link) allowed = true;
      }
      if (!allowed) return { url: null as string | null };
    }

    const { data: signed, error } = await supabaseAdmin.storage
      .from("child-photos")
      .createSignedUrl(data.path, 60 * 60);
    if (error) return { url: null as string | null };
    return { url: signed?.signedUrl ?? null };
  });
