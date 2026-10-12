import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { activeCampuses, groupByCampus, type Campus } from "@/lib/campuses";

// Multi-site campuses.
//
// Campuses live inside ONE church's database — an optional dimension on that
// church's own data, not a tenant boundary. RLS does the real scoping through a
// restrictive policy on every scoped table (see the migration); these functions
// exist for the things a browser cannot do for itself: reading who is scoped to
// what, and writing that scoping as an admin.

const CAMPUS_COLUMNS =
  "id, name, slug, address, service_times, timezone, phone, email, contact_name, is_active, sort_order";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: { role: string }) => r.role === "admin")) throw new Error("Forbidden");
}

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const ok = (data ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
  if (!ok) throw new Error("Staff access only");
}

/**
 * The campus list, public by design: the site shows service times per campus
 * and the app lets a member pick theirs before signing in. Nothing here is
 * sensitive.
 */
export const listCampuses = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await supabaseAdmin.from("campuses").select(CAMPUS_COLUMNS).order("sort_order");
  return { campuses: activeCampuses((data ?? []) as Campus[]) };
});

/** Every campus including inactive ones, plus who is scoped where. Staff only. */
export const getCampusAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const [{ data: campuses }, { data: scopes }, { data: people }] = await Promise.all([
      supabaseAdmin.from("campuses").select(CAMPUS_COLUMNS).order("sort_order"),
      supabaseAdmin.from("staff_campuses").select("id, user_id, campus_id"),
      supabaseAdmin.from("user_roles").select("user_id, role").in("role", ["admin", "leader"]),
    ]);
    const staffIds = [...new Set((people ?? []).map((p: { user_id: string }) => p.user_id))];
    const { data: profiles } = staffIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", staffIds)
      : { data: [] };
    return {
      campuses: (campuses ?? []) as Campus[],
      scopes: scopes ?? [],
      staff: profiles ?? [],
    };
  });

/**
 * The current user's own campus scope. Drives the switcher, and is read on
 * every admin page load — so it returns only what the shell needs.
 */
export const getMyCampusScope = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("staff_campuses")
      .select("campus_id")
      .eq("user_id", context.userId);
    return { campusIds: (data ?? []).map((r: { campus_id: string }) => r.campus_id) };
  });

export const saveCampus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        name: z.string().trim().min(1).max(120),
        slug: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lower-case letters, numbers and hyphens"),
        address: z.string().trim().max(500).nullable().default(null),
        service_times: z.string().trim().max(1000).nullable().default(null),
        timezone: z.string().trim().max(64).nullable().default(null),
        phone: z.string().trim().max(40).nullable().default(null),
        email: z.string().trim().email().max(320).nullable().default(null),
        contact_name: z.string().trim().max(200).nullable().default(null),
        is_active: z.boolean().default(true),
        sort_order: z.number().int().min(0).max(999).default(0),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { id, ...row } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("campuses").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("campuses")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

/**
 * Deleting a campus does NOT delete its data.
 *
 * Every campus_id is ON DELETE SET NULL, so the events, groups and rooms that
 * belonged to it become church-wide rather than disappearing. A church closing
 * a campus still needs its history, and silently deleting a year of records
 * because somebody tidied up a list would be unforgivable.
 */
export const deleteCampus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin.from("campuses").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Set which campuses a staff member is limited to.
 *
 * An EMPTY list means all-campus access — the two cases the product allows and
 * nothing in between. Admin-only, and deliberately not something a scoped
 * person can do for themselves (RLS refuses that too).
 */
export const setStaffCampuses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        user_id: z.string().uuid(),
        campus_ids: z.array(z.string().uuid()).max(50),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    await supabaseAdmin.from("staff_campuses").delete().eq("user_id", data.user_id);
    if (data.campus_ids.length > 0) {
      const { error } = await supabaseAdmin
        .from("staff_campuses")
        .insert(data.campus_ids.map((campus_id) => ({ user_id: data.user_id, campus_id })));
      if (error) throw new Error(error.message);
    }
    return { ok: true as const, restricted: data.campus_ids.length > 0 };
  });

/** Giving by campus, for the reports page. Church-wide gifts get their own row. */
export const getGivingByCampus = createServerFn({ method: "GET" })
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
    await assertStaff(context.userId);
    let q = supabaseAdmin.from("donations").select("campus_id, amount_cents, donated_at");
    if (data.from) q = q.gte("donated_at", data.from);
    if (data.to) q = q.lte("donated_at", `${data.to}T23:59:59Z`);
    const [{ data: donations }, { data: campuses }] = await Promise.all([
      q,
      supabaseAdmin.from("campuses").select(CAMPUS_COLUMNS).order("sort_order"),
    ]);
    return {
      rows: groupByCampus(
        (donations ?? []) as { campus_id: string | null; amount_cents: number }[],
        (campuses ?? []) as Campus[],
        (d) => d.amount_cents,
      ),
    };
  });
