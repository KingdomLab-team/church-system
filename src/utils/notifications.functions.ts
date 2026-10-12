import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ALL_TRIGGER_KEYS, type TriggerKey } from "./notifications.shared";
import { notifyTrigger } from "./notifications.server";

async function isStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}
async function isAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin");
}

export const listNotificationConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isStaff(context.userId))) return { ok: false as const, reason: "forbidden" };

    const [{ data: rows }, { data: settings }, { data: roles }] = await Promise.all([
      supabaseAdmin.from("notification_recipients").select("*"),
      supabaseAdmin.from("app_settings").select("key, value").in("key", ["church.email"]),
      supabaseAdmin.from("user_roles").select("user_id, role").in("role", ["admin", "leader"]),
    ]);
    const staffIds = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
    const { data: staff } = staffIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", staffIds)
      : { data: [] };

    const officeEmail = (settings ?? []).find((s) => s.key === "church.email")?.value ?? "";
    const byKey: Record<
      string,
      { staff_user_ids: string[]; extra_emails: string[]; forward_to_office: boolean }
    > = {};
    for (const k of ALL_TRIGGER_KEYS)
      byKey[k] = { staff_user_ids: [], extra_emails: [], forward_to_office: false };
    for (const r of rows ?? []) {
      byKey[r.trigger_key] = {
        staff_user_ids: r.staff_user_ids ?? [],
        extra_emails: r.extra_emails ?? [],
        forward_to_office: !!r.forward_to_office,
      };
    }
    return { ok: true as const, recipients: byKey, officeEmail, staff: staff ?? [] };
  });

const SaveInput = z.object({
  trigger_key: z.enum(ALL_TRIGGER_KEYS as [string, ...string[]]),
  staff_user_ids: z.array(z.string().uuid()).max(50),
  extra_emails: z.array(z.string().email().max(320)).max(20),
  forward_to_office: z.boolean(),
});

export const saveNotificationRecipient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.userId))) return { ok: false as const, reason: "forbidden" };
    const { error } = await supabaseAdmin.from("notification_recipients").upsert({
      trigger_key: data.trigger_key,
      staff_user_ids: data.staff_user_ids,
      extra_emails: data.extra_emails.map((e) => e.toLowerCase()),
      forward_to_office: data.forward_to_office,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const };
  });

const SaveOfficeInput = z.object({ email: z.string().email().max(320).or(z.literal("")) });

export const saveOfficeEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveOfficeInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.userId))) return { ok: false as const, reason: "forbidden" };
    const { error } = await supabaseAdmin.from("app_settings").upsert({
      key: "church.email",
      value: data.email,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const };
  });

const TestInput = z.object({ trigger_key: z.enum(ALL_TRIGGER_KEYS as [string, ...string[]]) });

export const sendTestNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => TestInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.userId))) return { ok: false as const, reason: "forbidden" };
    const samples: Record<TriggerKey, Record<string, unknown>> = {
      "assistance.prayer": {
        submitter_name: "TEST — Jane Doe",
        submitter_email: "jane@example.com",
        submitter_phone: "555-1234",
        subject: "Sample prayer",
        details: "Please pray for…",
      },
      "assistance.financial": {
        submitter_name: "TEST — John Doe",
        submitter_email: "john@example.com",
        subject: "Sample need",
        details: "Looking for help with…",
      },
      "assistance.resource": {
        submitter_name: "TEST — Sam Doe",
        submitter_email: "sam@example.com",
        subject: "Sample resource",
        details: "Need a ride to…",
      },
      facility_rental: {
        facility_name: "Fellowship Hall",
        requester_name: "TEST — Bob Smith",
        requester_email: "bob@example.com",
        starts_at: "Sat 10:00 AM",
        ends_at: "Sat 2:00 PM",
        purpose: "Birthday party",
      },
      membership_request: {
        full_name: "TEST — Pat Member",
        email: "pat@example.com",
        requested_status: "member_pending",
        address: "123 Main St",
      },
      friend_invite: {
        inviter_name: "TEST — Member",
        first_name: "Friend",
        last_name: "Doe",
        email: "friend@example.com",
        status: "sent",
      },
      checkout_override: {
        child_name: "TEST — Sammy",
        released_to_name: "Aunt Joan",
        released_to_relationship: "aunt",
        reason: "Parent stuck in traffic",
        performed_by_name: "Jane Staff",
        co_signed_by_name: "John Staff",
        parent_names: "Mom & Dad",
        when: new Date().toLocaleString(),
      },
      workflow_assigned: {
        cards: [
          {
            person: "TEST — Pat Visitor",
            workflow: "New visitor follow-up",
            step: "Call",
            due: "in 2 days",
          },
        ],
      },
      workflow_overdue: {
        cards: [
          {
            person: "TEST — Pat Visitor",
            workflow: "New visitor follow-up",
            step: "Call",
            due: "3 days ago",
          },
        ],
      },
      background_check_expiring: {
        people: [
          { name: "TEST — Pat Volunteer", when: "expires in 14 days", expires_on: "2026-12-01" },
        ],
      },
      form_submission: {
        form_title: "TEST — VBS Signup",
        submitter: "Pat Member",
        answers: [
          { label: "Child name", value: "Sam" },
          { label: "Grade", value: "3rd" },
        ],
      },
    };
    const key = data.trigger_key as TriggerKey;
    const result = await notifyTrigger(key, samples[key]);
    return { ok: true as const, ...result };
  });

// Public-callable notify for assistance form (anonymous prayer requests allowed).
const NotifyAssistanceInput = z.object({ request_id: z.string().uuid() });

export const notifyAssistanceRequest = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => NotifyAssistanceInput.parse(i))
  .handler(async ({ data }) => {
    // Atomically claim this request for notification — prevents repeat-trigger spam.
    const { data: claimed } = await supabaseAdmin
      .from("assistance_requests")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", data.request_id)
      .is("notified_at", null)
      .select("kind, submitter_name, submitter_email, submitter_phone, subject, details")
      .maybeSingle();
    if (!claimed) return { ok: false as const };
    const row = claimed;
    const triggerKey = `assistance.${row.kind}` as TriggerKey;
    const r = await notifyTrigger(triggerKey, {
      submitter_name: row.submitter_name,
      submitter_email: row.submitter_email,
      submitter_phone: row.submitter_phone,
      subject: row.subject,
      details: row.details,
    });
    return { ok: true as const, ...r };
  });
