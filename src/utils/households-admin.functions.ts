import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import {
  normalizeAddress,
  formatAddressDisplay,
  isAddressComplete,
  type AddressParts,
} from "@/lib/address";

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const staff = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (!staff) throw new Error("Forbidden");
}

export type MemberKind = "adult" | "child";

export interface HouseholdMemberRow {
  id: string;
  household_id: string;
  first_name: string | null;
  last_name: string | null;
  is_primary: boolean;
  member_kind: MemberKind;
  date_of_birth: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  affiliation: string;
  profile_id: string | null;
  card_token: string | null;
  allergies: string | null;
  medical_notes: string | null;
  special_notes: string | null;
  photo_url: string | null;
  active: boolean;
}

export interface HouseholdRow {
  id: string;
  name: string | null;
  /** Family label used for display, e.g. "Ling" or the address fallback. */
  primary_label: string;
  /** All member names joined, for search hinting. */
  member_names: string;
  /** Primary contact full name ("Jane Smith"), if any. */
  primary_name: string | null;
  /** Secondary contact full name, if designated. */
  secondary_name: string | null;
  /** First names of the household's children, for the list row. */
  children_names: string[];
  sort_name: string | null;
  address_display: string | null;
  address_normalized: string | null;
  updated_at: string;
  adult_count: number;
  child_count: number;
}

const addressSchema = z.object({
  line1: z.string().nullable().optional(),
  line2: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  postal_code: z.string().nullable().optional(),
});

const memberInputSchema = z.object({
  first_name: z.string().trim().min(1, "First name required"),
  last_name: z.string().trim().default(""),
  member_kind: z.enum(["adult", "child"]),
  is_primary: z.boolean().optional().default(false),
  date_of_birth: z.string().nullable().optional(),
  gender: z.enum(["male", "female"]).nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  affiliation: z
    .enum(["visitor", "attendee", "interested", "member_pending", "member", "declined"])
    .optional()
    .default("visitor"),
  allergies: z.string().nullable().optional(),
  medical_notes: z.string().nullable().optional(),
  special_notes: z.string().nullable().optional(),
});

function familyLabel(
  membersByHh: Map<
    string,
    {
      first_name: string | null;
      last_name: string | null;
      is_primary: boolean;
      member_kind: string;
    }[]
  >,
  hh: { id: string; name: string | null; sort_name: string | null; address_display: string | null },
): string {
  if (hh.name && hh.name.trim()) return hh.name.trim();
  const members = membersByHh.get(hh.id) ?? [];
  const primary =
    members.find((m) => m.is_primary) ??
    members.find((m) => m.member_kind === "adult") ??
    members[0];
  if (primary) {
    const label = [primary.last_name, primary.first_name].filter(Boolean).join(", ");
    if (label) return label;
  }
  return hh.address_display?.split("\n")[0] ?? "(unnamed household)";
}

const listSchema = z.object({
  search: z.string().optional().default(""),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(50),
  onlyEmpty: z.boolean().optional().default(false),
  onlyDuplicates: z.boolean().optional().default(false),
});

export const listHouseholds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => listSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { search, page, pageSize, onlyEmpty, onlyDuplicates } = data;

    const { data: allHh } = await supabaseAdmin
      .from("households")
      .select(
        "id, name, sort_name, address_display, address_normalized, updated_at, primary_member_id, secondary_member_id",
      )
      .order("sort_name", { ascending: true, nullsFirst: false });

    const rows = (allHh ?? []) as {
      id: string;
      name: string | null;
      sort_name: string | null;
      address_display: string | null;
      address_normalized: string | null;
      updated_at: string;
      primary_member_id: string | null;
      secondary_member_id: string | null;
    }[];

    const ids = rows.map((r) => r.id);
    const { data: members } = ids.length
      ? await supabaseAdmin
          .from("household_members")
          .select("id, household_id, first_name, last_name, is_primary, member_kind, email")
          .in("household_id", ids)
      : {
          data: [] as {
            id: string;
            household_id: string;
            first_name: string | null;
            last_name: string | null;
            is_primary: boolean;
            member_kind: string;
            email: string | null;
          }[],
        };

    const byHh = new Map<
      string,
      {
        id: string;
        first_name: string | null;
        last_name: string | null;
        is_primary: boolean;
        member_kind: string;
        email: string | null;
      }[]
    >();
    for (const m of members ?? []) {
      const list = byHh.get(m.household_id) ?? [];
      list.push(m);
      byHh.set(m.household_id, list);
    }

    const fullName = (m: { first_name: string | null; last_name: string | null }) =>
      [m.first_name, m.last_name].filter(Boolean).join(" ") || null;

    let enriched: HouseholdRow[] = rows.map((r) => {
      const ms = byHh.get(r.id) ?? [];
      const primary =
        ms.find((m) => m.id === r.primary_member_id) ??
        ms.find((m) => m.is_primary) ??
        ms.find((m) => m.member_kind === "adult") ??
        null;
      const secondary = ms.find((m) => m.id === r.secondary_member_id) ?? null;
      return {
        id: r.id,
        name: r.name,
        primary_label: familyLabel(byHh, r),
        member_names: ms
          .map((m) => [m.first_name, m.last_name].filter(Boolean).join(" "))
          .filter(Boolean)
          .join(", "),
        primary_name: primary ? fullName(primary) : null,
        secondary_name: secondary ? fullName(secondary) : null,
        children_names: ms
          .filter((m) => m.member_kind === "child")
          .map((m) => m.first_name)
          .filter((n): n is string => Boolean(n)),
        sort_name: r.sort_name,
        address_display: r.address_display,
        address_normalized: r.address_normalized,
        updated_at: r.updated_at,
        adult_count: ms.filter((m) => m.member_kind === "adult").length,
        child_count: ms.filter((m) => m.member_kind === "child").length,
      };
    });

    if (onlyEmpty) {
      enriched = enriched.filter((r) => r.adult_count === 0 && r.child_count === 0);
    }

    if (onlyDuplicates) {
      const groups = new Map<string, number>();
      for (const r of enriched) {
        if (!r.address_normalized) continue;
        const key = r.address_normalized.slice(0, 24);
        groups.set(key, (groups.get(key) ?? 0) + 1);
      }
      enriched = enriched.filter(
        (r) => r.address_normalized && (groups.get(r.address_normalized.slice(0, 24)) ?? 0) > 1,
      );
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      enriched = enriched.filter((r) => {
        if (r.primary_label.toLowerCase().includes(q)) return true;
        if (r.member_names.toLowerCase().includes(q)) return true;
        if ((r.address_display ?? "").toLowerCase().includes(q)) return true;
        const ms = byHh.get(r.id) ?? [];
        return ms.some((m) => (m.email ?? "").toLowerCase().includes(q));
      });
    }

    const total = enriched.length;
    const start = (page - 1) * pageSize;
    return { rows: enriched.slice(start, start + pageSize), total };
  });

export const getHouseholdDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ householdId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { householdId } = data;

    const { data: household } = await supabaseAdmin
      .from("households")
      .select(
        "id, name, sort_name, address_display, address_normalized, primary_member_id, secondary_member_id, updated_at",
      )
      .eq("id", householdId)
      .maybeSingle();
    if (!household) throw new Error("Household not found");

    const { data: members } = await supabaseAdmin
      .from("household_members")
      .select("*")
      .eq("household_id", householdId)
      .order("member_kind", { ascending: true })
      .order("is_primary", { ascending: false })
      .order("last_name", { ascending: true });

    return { household, members: (members ?? []) as HouseholdMemberRow[] };
  });

/** Reuse an existing household with the same normalized address, or create a new one. */
async function resolveHousehold(parts: AddressParts | null, name: string | null): Promise<string> {
  let address_normalized: string | null = null;
  let address_display: string | null = null;
  if (parts && isAddressComplete(parts)) {
    address_normalized = normalizeAddress(parts);
    address_display = formatAddressDisplay(parts);
    const { data: existing } = await supabaseAdmin
      .from("households")
      .select("id")
      .eq("address_normalized", address_normalized)
      .maybeSingle();
    if (existing) return existing.id;
  }
  const { data: created, error } = await supabaseAdmin
    .from("households")
    .insert({ address_normalized, address_display, name: name?.trim() || null })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return created!.id;
}

export const createHouseholdWithMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().nullable().optional(),
        address: addressSchema.nullable().optional(),
        members: z.array(memberInputSchema).min(1, "Add at least one member"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const householdId = await resolveHousehold(data.address ?? null, data.name ?? null);

    // Choose a primary: explicit flag, else first adult, else first member.
    let primaryIdx = data.members.findIndex((m) => m.is_primary);
    if (primaryIdx < 0) primaryIdx = data.members.findIndex((m) => m.member_kind === "adult");
    if (primaryIdx < 0) primaryIdx = 0;

    const rows = data.members.map((m, i) => ({
      household_id: householdId,
      first_name: m.first_name,
      last_name: m.last_name || null,
      member_kind: m.member_kind,
      is_primary: i === primaryIdx,
      date_of_birth: m.date_of_birth || null,
      gender: m.gender ?? null,
      email: m.email || null,
      phone: m.phone || null,
      affiliation: m.affiliation,
      allergies: m.allergies || null,
      medical_notes: m.medical_notes || null,
      special_notes: m.special_notes || null,
      created_by: context.userId,
    }));

    const { data: inserted, error } = await supabaseAdmin
      .from("household_members")
      .insert(rows)
      .select("id, member_kind, is_primary");
    if (error) throw new Error(error.message);

    // Default the secondary contact to the first non-primary adult (e.g. spouse).
    const secondary = (inserted ?? []).find((m) => m.member_kind === "adult" && !m.is_primary);
    if (secondary) {
      await supabaseAdmin
        .from("households")
        .update({ secondary_member_id: secondary.id })
        .eq("id", householdId);
    }
    return { id: householdId };
  });

export const updateHousehold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ householdId: z.string().uuid(), name: z.string().nullable().optional() })
      .merge(z.object({ address: addressSchema.nullable().optional() }))
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.name !== undefined) patch.name = data.name?.trim() || null;
    if (data.address) {
      if (isAddressComplete(data.address)) {
        patch.address_normalized = normalizeAddress(data.address);
        patch.address_display = formatAddressDisplay(data.address);
      } else {
        patch.address_normalized = null;
        patch.address_display = null;
      }
    }
    const { error } = await supabaseAdmin
      .from("households")
      .update(patch as never)
      .eq("id", data.householdId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const addMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ householdId: z.string().uuid() }).merge(memberInputSchema).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { householdId, ...m } = data;
    const { data: created, error } = await supabaseAdmin
      .from("household_members")
      .insert({
        household_id: householdId,
        first_name: m.first_name,
        last_name: m.last_name || null,
        member_kind: m.member_kind,
        is_primary: m.is_primary,
        date_of_birth: m.date_of_birth || null,
        gender: m.gender ?? null,
        email: m.email || null,
        phone: m.phone || null,
        affiliation: m.affiliation,
        allergies: m.allergies || null,
        medical_notes: m.medical_notes || null,
        special_notes: m.special_notes || null,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created!.id };
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ memberId: z.string().uuid() }).merge(memberInputSchema.partial()).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { memberId, ...rest } = data;
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) {
      if (v === undefined) continue;
      patch[k] = v === "" ? null : v;
    }
    const { error } = await supabaseAdmin
      .from("household_members")
      .update(patch as never)
      .eq("id", memberId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ memberId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    // A member linked to a portal profile is detached, not deleted, to preserve the login.
    const { data: m } = await supabaseAdmin
      .from("household_members")
      .select("profile_id")
      .eq("id", data.memberId)
      .maybeSingle();
    if (m?.profile_id) {
      await supabaseAdmin.from("profiles").update({ household_id: null }).eq("id", m.profile_id);
    }
    const { error } = await supabaseAdmin
      .from("household_members")
      .delete()
      .eq("id", data.memberId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setPrimaryMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ householdId: z.string().uuid(), memberId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    await supabaseAdmin
      .from("household_members")
      .update({ is_primary: false })
      .eq("household_id", data.householdId);
    const { error } = await supabaseAdmin
      .from("household_members")
      .update({ is_primary: true })
      .eq("id", data.memberId);
    if (error) throw new Error(error.message);
    // One person can't hold both contact slots.
    await supabaseAdmin
      .from("households")
      .update({ secondary_member_id: null })
      .eq("id", data.householdId)
      .eq("secondary_member_id", data.memberId);
    return { ok: true };
  });

export const setSecondaryMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ householdId: z.string().uuid(), memberId: z.string().uuid().nullable() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    if (data.memberId) {
      const { data: m } = await supabaseAdmin
        .from("household_members")
        .select("id, household_id, is_primary")
        .eq("id", data.memberId)
        .maybeSingle();
      if (!m || m.household_id !== data.householdId)
        throw new Error("Member is not in this household");
      if (m.is_primary)
        throw new Error("This member is the primary contact; pick someone else as secondary.");
    }
    const { error } = await supabaseAdmin
      .from("households")
      .update({ secondary_member_id: data.memberId })
      .eq("id", data.householdId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const reassignMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ memberId: z.string().uuid(), targetHouseholdId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: m } = await supabaseAdmin
      .from("household_members")
      .select("profile_id")
      .eq("id", data.memberId)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("household_members")
      .update({ household_id: data.targetHouseholdId, is_primary: false })
      .eq("id", data.memberId);
    if (error) throw new Error(error.message);
    // Keep the linked portal profile's household in sync.
    if (m?.profile_id) {
      await supabaseAdmin
        .from("profiles")
        .update({ household_id: data.targetHouseholdId })
        .eq("id", m.profile_id);
    }
    return { ok: true };
  });

export const linkMemberToProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ memberId: z.string().uuid(), profileId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: existing } = await supabaseAdmin
      .from("household_members")
      .select("id")
      .eq("profile_id", data.profileId)
      .maybeSingle();
    if (existing && existing.id !== data.memberId) {
      throw new Error("That portal account is already linked to another member.");
    }
    const { data: member } = await supabaseAdmin
      .from("household_members")
      .select("household_id")
      .eq("id", data.memberId)
      .maybeSingle();
    if (!member) throw new Error("Member not found");

    const { error } = await supabaseAdmin
      .from("household_members")
      .update({ profile_id: data.profileId, member_kind: "adult" })
      .eq("id", data.memberId);
    if (error) throw new Error(error.message);
    // Point the portal profile at this household.
    await supabaseAdmin
      .from("profiles")
      .update({ household_id: member.household_id })
      .eq("id", data.profileId);
    return { ok: true };
  });

export const generateMemberCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ memberId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const token = crypto.randomUUID().replace(/-/g, "");
    const { error } = await supabaseAdmin
      .from("household_members")
      .update({ card_token: token })
      .eq("id", data.memberId);
    if (error) throw new Error(error.message);
    return { token };
  });

export const mergeHouseholds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ sourceId: z.string().uuid(), targetId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    if (data.sourceId === data.targetId) throw new Error("Cannot merge a household into itself");
    const { data: target } = await supabaseAdmin
      .from("households")
      .select("id")
      .eq("id", data.targetId)
      .maybeSingle();
    if (!target) throw new Error("Target household not found");

    // Move members (this re-points their linked profiles via reassign? do directly)
    const { data: moved } = await supabaseAdmin
      .from("household_members")
      .select("profile_id")
      .eq("household_id", data.sourceId);
    const { error: e1 } = await supabaseAdmin
      .from("household_members")
      .update({ household_id: data.targetId, is_primary: false })
      .eq("household_id", data.sourceId);
    if (e1) throw new Error(e1.message);

    const profileIds = (moved ?? []).map((m) => m.profile_id).filter(Boolean) as string[];
    if (profileIds.length) {
      await supabaseAdmin
        .from("profiles")
        .update({ household_id: data.targetId })
        .in("id", profileIds);
    }

    const { error: e3 } = await supabaseAdmin.from("households").delete().eq("id", data.sourceId);
    if (e3) throw new Error(e3.message);
    return { ok: true };
  });

export const deleteHousehold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ householdId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { count } = await supabaseAdmin
      .from("household_members")
      .select("id", { count: "exact", head: true })
      .eq("household_id", data.householdId);
    if ((count ?? 0) > 0) throw new Error("Household is not empty");
    const { error } = await supabaseAdmin.from("households").delete().eq("id", data.householdId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const searchHouseholds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ query: z.string().default(""), limit: z.number().int().min(1).max(50).default(20) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const q = data.query.trim();
    // Search households by sort_name/name/address and by any member name.
    const { data: rows } = await supabaseAdmin
      .from("households")
      .select("id, name, sort_name, address_display")
      .order("sort_name", { ascending: true, nullsFirst: false })
      .limit(200);
    let result = (rows ?? []) as {
      id: string;
      name: string | null;
      sort_name: string | null;
      address_display: string | null;
    }[];

    if (q) {
      const lc = q.toLowerCase();
      // also match households whose members match the query
      const { data: mm } = await supabaseAdmin
        .from("household_members")
        .select("household_id, first_name, last_name")
        .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%`)
        .limit(200);
      const memberHhIds = new Set((mm ?? []).map((m) => m.household_id));
      result = result.filter(
        (r) =>
          (r.sort_name ?? "").toLowerCase().includes(lc) ||
          (r.name ?? "").toLowerCase().includes(lc) ||
          (r.address_display ?? "").toLowerCase().includes(lc) ||
          memberHhIds.has(r.id),
      );
    }

    return {
      rows: result.slice(0, data.limit).map((r) => ({
        id: r.id,
        label:
          r.name?.trim() ||
          r.sort_name ||
          r.address_display?.split("\n")[0] ||
          "(unnamed household)",
        address_display: r.address_display,
      })),
    };
  });

export const searchProfilesToLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ query: z.string().default(""), limit: z.number().int().min(1).max(50).default(20) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const q = data.query.trim();
    let query = supabaseAdmin
      .from("profiles")
      .select("id, first_name, last_name, email, household_id")
      .is("archived_at", null)
      .limit(data.limit)
      .order("last_name", { ascending: true });
    if (q) {
      query = query.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`);
    }
    const { data: rows } = await query;
    return { rows: rows ?? [] };
  });
