import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { notifyTrigger } from "./notifications.server";
import {
  effectiveStatus,
  milestoneLabel,
  reminderMilestone,
  type EffectiveStatus,
  type StoredStatus,
} from "@/lib/background-checks";

const uuid = z.string().uuid();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function roleOf(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r) => r.role);
  const isAdmin = roles.some((r) => r === "admin" || r === "superadmin");
  const isStaff = isAdmin || roles.includes("leader");
  return { isAdmin, isStaff };
}
async function assertStaff(userId: string) {
  const r = await roleOf(userId);
  if (!r.isStaff) throw new Error("Forbidden");
  return r;
}
async function assertAdmin(userId: string) {
  const r = await roleOf(userId);
  if (!r.isAdmin) throw new Error("Admin access only");
  return r;
}

export interface BackgroundCheckRow {
  id: string;
  contact_id: string;
  name: string;
  email: string | null;
  status: StoredStatus;
  effective: EffectiveStatus;
  provider: string | null;
  reference: string | null;
  checked_on: string | null;
  expires_on: string | null;
  notes: string | null;
  updated_at: string;
}

const SELECT =
  "id, contact_id, status, provider, reference, checked_on, expires_on, notes, updated_at, contacts(first_name, last_name, email)";

type Raw = {
  id: string;
  contact_id: string;
  status: string;
  provider: string | null;
  reference: string | null;
  checked_on: string | null;
  expires_on: string | null;
  notes: string | null;
  updated_at: string;
  contacts: { first_name: string; last_name: string | null; email: string | null } | null;
};

function toRow(r: Raw, now: Date): BackgroundCheckRow {
  const status = r.status as StoredStatus;
  return {
    id: r.id,
    contact_id: r.contact_id,
    name:
      `${r.contacts?.first_name ?? ""} ${r.contacts?.last_name ?? ""}`.trim() ||
      "(deleted contact)",
    email: r.contacts?.email ?? null,
    status,
    effective: effectiveStatus({ status, checked_on: r.checked_on, expires_on: r.expires_on }, now),
    provider: r.provider,
    reference: r.reference,
    checked_on: r.checked_on,
    expires_on: r.expires_on,
    notes: r.notes,
    updated_at: r.updated_at,
  };
}

/** Every record, for the admin page. Staff only. */
export const listBackgroundChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdmin } = await assertStaff(context.userId);
    const { data, error } = await supabaseAdmin
      .from("background_checks")
      .select(SELECT)
      .order("expires_on", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);
    const now = new Date();
    return { isAdmin, rows: ((data ?? []) as unknown as Raw[]).map((r) => toRow(r, now)) };
  });

/** One contact's record (or null). Staff only. */
export const getContactBackgroundCheck = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ contact_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const { isAdmin } = await assertStaff(context.userId);
    const { data: row, error } = await supabaseAdmin
      .from("background_checks")
      .select(SELECT)
      .eq("contact_id", data.contact_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { isAdmin, row: row ? toRow(row as unknown as Raw, new Date()) : null };
  });

/** Create or update a contact's record. Admin only. */
export const saveBackgroundCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        contact_id: uuid,
        status: z.enum(["pending", "cleared", "not_cleared"]),
        provider: z.string().max(120).optional().nullable(),
        reference: z.string().max(120).optional().nullable(),
        checked_on: isoDay.optional().nullable(),
        expires_on: isoDay.optional().nullable(),
        notes: z.string().max(4000).optional().nullable(),
      })
      .refine((v) => !v.checked_on || !v.expires_on || v.expires_on >= v.checked_on, {
        message: "Expiry must be on or after the check date",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: row, error } = await supabaseAdmin
      .from("background_checks")
      .upsert(
        {
          contact_id: data.contact_id,
          status: data.status,
          provider: data.provider?.trim() || null,
          reference: data.reference?.trim() || null,
          checked_on: data.checked_on || null,
          expires_on: data.expires_on || null,
          notes: data.notes?.trim() || null,
          created_by: context.userId,
        },
        { onConflict: "contact_id" },
      )
      .select(SELECT)
      .single();
    if (error) throw new Error(error.message);
    return toRow(row as unknown as Raw, new Date());
  });

export const deleteBackgroundCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin.from("background_checks").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Contact picker for the Add dialog. Staff only. */
export const searchContactsForBackgroundCheck = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ q: z.string().min(1).max(80) }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const q = data.q.trim().replace(/[%,()]/g, " ");
    const { data: rows } = await supabaseAdmin
      .from("contacts")
      .select("id, first_name, last_name, email")
      .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`)
      .order("last_name")
      .limit(10);
    const ids = (rows ?? []).map((r) => r.id);
    const { data: existing } = ids.length
      ? await supabaseAdmin
          .from("background_checks")
          .select("contact_id, status, checked_on, expires_on")
          .in("contact_id", ids)
      : { data: [] };
    const now = new Date();
    const byContact = new Map(
      (existing ?? []).map((e) => [
        e.contact_id,
        effectiveStatus(
          { status: e.status as StoredStatus, checked_on: e.checked_on, expires_on: e.expires_on },
          now,
        ),
      ]),
    );
    return (rows ?? []).map((r) => ({
      id: r.id,
      name: `${r.first_name} ${r.last_name ?? ""}`.trim(),
      email: r.email,
      effective: byContact.get(r.id) ?? ("none" as EffectiveStatus),
    }));
  });

/** Status of each person signed up for a slot, for the admin roster. Staff only. */
export const signupStatusesForOpportunity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ opportunity_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: signups } = await supabaseAdmin
      .from("volunteer_signups")
      .select("id, user_id, email")
      .eq("opportunity_id", data.opportunity_id);
    const list = signups ?? [];
    const userIds = list.map((s) => s.user_id).filter((u): u is string => Boolean(u));
    const { data: profiles } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, email").in("id", userIds)
      : { data: [] as { id: string; email: string | null }[] };
    const emailByUser = new Map(
      (profiles ?? []).map((p) => [p.id, p.email?.toLowerCase() ?? null]),
    );
    // The login's profile email wins, then the email typed on the sign-up.
    const emailFor = (s: { user_id: string | null; email: string | null }) =>
      (s.user_id ? emailByUser.get(s.user_id) : null) ?? s.email?.toLowerCase() ?? null;
    const emails = Array.from(new Set(list.map(emailFor).filter((e): e is string => Boolean(e))));
    const { data: checks } = emails.length
      ? await supabaseAdmin
          .from("background_checks")
          .select("status, checked_on, expires_on, contacts!inner(email)")
          .in("contacts.email", emails)
      : { data: [] };
    const now = new Date();
    const byEmail = new Map<string, EffectiveStatus>();
    for (const c of (checks ?? []) as unknown as {
      status: string;
      checked_on: string | null;
      expires_on: string | null;
      contacts: { email: string | null } | null;
    }[]) {
      const e = c.contacts?.email?.toLowerCase();
      if (e)
        byEmail.set(
          e,
          effectiveStatus(
            {
              status: c.status as StoredStatus,
              checked_on: c.checked_on,
              expires_on: c.expires_on,
            },
            now,
          ),
        );
    }
    const out: Record<string, EffectiveStatus> = {};
    for (const s of list) {
      const e = emailFor(s);
      out[s.id] = (e && byEmail.get(e)) || "none";
    }
    return out;
  });

/** Counts for the dashboard banner. Staff only. */
export const getBackgroundCheckAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const today = new Date().toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const [{ count: expired }, { count: expiring }] = await Promise.all([
      supabaseAdmin
        .from("background_checks")
        .select("id", { count: "exact", head: true })
        .eq("status", "cleared")
        .lt("expires_on", today),
      supabaseAdmin
        .from("background_checks")
        .select("id", { count: "exact", head: true })
        .eq("status", "cleared")
        .gte("expires_on", today)
        .lte("expires_on", soon),
    ]);
    return { expired: expired ?? 0, expiring_30: expiring ?? 0 };
  });

/**
 * Daily scheduler job: tell staff about checks hitting a milestone today
 * (30, 14 and 7 days before expiry, and the day after it lapses).
 */
export async function sendBackgroundCheckReminders(
  now = new Date(),
): Promise<Record<string, number | boolean>> {
  const from = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(now.getTime() + 31 * 86_400_000).toISOString().slice(0, 10);
  const { data } = await supabaseAdmin
    .from("background_checks")
    .select(SELECT)
    .eq("status", "cleared")
    .gte("expires_on", from)
    .lte("expires_on", to);
  const people: { name: string; when: string; expires_on: string }[] = [];
  for (const r of (data ?? []) as unknown as Raw[]) {
    const m = reminderMilestone(
      { status: "cleared", checked_on: r.checked_on, expires_on: r.expires_on },
      now,
    );
    if (m == null) continue;
    people.push({
      name: `${r.contacts?.first_name ?? ""} ${r.contacts?.last_name ?? ""}`.trim(),
      when: milestoneLabel(m),
      expires_on: r.expires_on ?? "",
    });
  }
  if (people.length === 0) return { checked: (data ?? []).length, reminded: 0 };
  const r = await notifyTrigger("background_check_expiring", { people });
  return { checked: (data ?? []).length, people: people.length, sent: r.sent, skipped: r.skipped };
}
