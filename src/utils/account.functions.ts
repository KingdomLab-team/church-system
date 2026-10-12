import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";

async function requireAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const isAdmin = (data ?? []).some((r: { role: string }) => r.role === "admin");
  if (!isAdmin) throw new Error("Forbidden");
}

async function requireStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const ok = (data ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
  if (!ok) throw new Error("Forbidden");
}

const SuspendInput = z.object({
  user_id: z.string().uuid(),
  suspended: z.boolean(),
});

export const setSuspended = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SuspendInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireStaff(context.userId);
    await supabaseAdmin
      .from("profiles")
      .update({
        is_suspended: data.suspended,
        suspended_at: data.suspended ? new Date().toISOString() : null,
      })
      .eq("id", data.user_id);
    return { ok: true as const };
  });

const AffiliationInput = z.object({
  user_id: z.string().uuid(),
  affiliation: z.enum([
    "visitor",
    "attendee",
    "interested",
    "member_pending",
    "member",
    "declined",
  ]),
});

export const setAffiliation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AffiliationInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireStaff(context.userId);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ affiliation: data.affiliation })
      .eq("id", data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

async function archive(userId: string) {
  await supabaseAdmin
    .from("profiles")
    .update({
      archived_at: new Date().toISOString(),
      is_suspended: true,
      suspended_at: new Date().toISOString(),
      first_name: "",
      last_name: "",
      phone: null,
      address_line1: null,
      address_line2: null,
      city: null,
      state: null,
      postal_code: null,
      address_normalized: null,
      household_id: null,
      photo_url: null,
    })
    .eq("id", userId);
  await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
}

const UserIdInput = z.object({ user_id: z.string().uuid() });

export const archiveUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UserIdInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    await archive(data.user_id);
    return { ok: true as const };
  });

export const deleteUserPermanently = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UserIdInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    await archive(data.user_id);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const archiveOwnProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await archive(context.userId);
    return { ok: true as const };
  });

/**
 * Self-service data export (ship-readiness row 7). Everything is read with the
 * caller's own token so RLS decides what they can see; the service role is not
 * used. Internal-only columns are stripped from the profile.
 */
export const exportMyData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [profileRes, prefsRes, donationsRes, membershipsRes, signupsRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("communication_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase
        .from("donations")
        .select("id, amount_cents, fund, is_recurring, payment_method, donated_at, receipt_sent_at")
        .eq("user_id", userId)
        .order("donated_at", { ascending: false }),
      supabase
        .from("group_members")
        .select("group_id, role, status, joined_at, groups(name, slug)")
        .eq("person_id", userId),
      supabase
        .from("volunteer_signups")
        .select("opportunity_id, name, email, phone, notes, created_at")
        .eq("user_id", userId),
    ]);

    const profile = profileRes.data ? { ...profileRes.data } : null;
    if (profile) {
      // Never export credentials or provider identifiers.
      delete (profile as Record<string, unknown>).staff_checkout_pin_hash;
      delete (profile as Record<string, unknown>).stripe_customer_id;
    }

    type HouseholdExport = {
      id: string;
      name: string | null;
      address_display: string | null;
      created_at: string;
      members: {
        id: string;
        first_name: string | null;
        last_name: string | null;
        member_kind: string;
        is_primary: boolean;
        email: string | null;
        phone: string | null;
        date_of_birth: string | null;
        active: boolean;
      }[];
    };
    let household: HouseholdExport | null = null;
    if (profile?.household_id) {
      const [{ data: hh }, { data: members }] = await Promise.all([
        supabase
          .from("households")
          .select("id, name, address_display, created_at")
          .eq("id", profile.household_id)
          .maybeSingle(),
        supabase
          .from("household_members")
          .select(
            "id, first_name, last_name, member_kind, is_primary, email, phone, date_of_birth, active",
          )
          .eq("household_id", profile.household_id),
      ]);
      household = hh ? { ...hh, members: members ?? [] } : null;
    }

    return {
      exported_at: new Date().toISOString(),
      user_id: userId,
      profile,
      household,
      communication_preferences: prefsRes.data ?? null,
      giving: donationsRes.data ?? [],
      groups: (membershipsRes.data ?? []).map((m) => ({
        group_id: m.group_id,
        name: m.groups?.name ?? null,
        slug: m.groups?.slug ?? null,
        role: m.role,
        status: m.status,
        joined_at: m.joined_at,
      })),
      volunteer_signups: signupsRes.data ?? [],
    };
  });
