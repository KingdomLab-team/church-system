import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { assertStaff } from "./sermon-notes.server";

/**
 * Staff confirmation of household membership (SEC-02).
 *
 * Reaching a household that contains children requires a person to have
 * confirmed the link. An address match alone no longer does it, because typing
 * a neighbour's street address used to be enough to read and rewrite their
 * child's medical notes and pickup list.
 *
 * This is the staff side of that gate. Without it the gate is unusable: a
 * family with children would be locked out of their own records with no way for
 * the church to let them in.
 */

export type PendingHouseholdLink = {
  profile_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  household_id: string;
  address_display: string | null;
  /**
   * The address this person typed on their own profile. Shown beside the
   * household's address because the difference between the two (a different
   * flat, a typo) is exactly what staff need to see before confirming.
   */
  their_address: string | null;
  /** Everyone else already on this household, so staff can see who they'd join. */
  household_members: Array<{ first_name: string | null; last_name: string | null; kind: string }>;
};

/**
 * Household links waiting on a person: unconfirmed, and on a household that has
 * children. A link with no children on the household is not pending, because
 * those still work on an address match by design.
 */
export const listPendingHouseholdLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ pending: PendingHouseholdLink[] }> => {
    await assertStaff(context.userId);

    const { data: profiles, error } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, first_name, last_name, email, household_id, home_address_line1, home_address_line2, home_city, home_state, home_postal_code",
      )
      .is("household_verified_at", null)
      .not("household_id", "is", null);
    if (error) throw new Error(error.message);
    if (!profiles?.length) return { pending: [] };

    const householdIds = Array.from(new Set(profiles.map((p) => p.household_id as string)));

    // Which of those households actually contain children? Only those are gated.
    const { data: members, error: membersError } = await supabaseAdmin
      .from("household_members")
      .select("household_id, first_name, last_name, member_kind, profile_id")
      .in("household_id", householdIds);
    if (membersError) throw new Error(membersError.message);

    const withChildren = new Set(
      (members ?? []).filter((m) => m.member_kind === "child").map((m) => m.household_id as string),
    );
    if (withChildren.size === 0) return { pending: [] };

    const { data: households } = await supabaseAdmin
      .from("households")
      .select("id, address_display")
      .in("id", Array.from(withChildren));
    const addressById = new Map((households ?? []).map((h) => [h.id as string, h.address_display]));

    const membersByHousehold = new Map<
      string,
      Array<{
        first_name: string | null;
        last_name: string | null;
        kind: string;
        profile_id: string | null;
      }>
    >();
    for (const m of members ?? []) {
      const hid = m.household_id as string;
      if (!withChildren.has(hid)) continue;
      const list = membersByHousehold.get(hid) ?? [];
      list.push({
        first_name: m.first_name,
        last_name: m.last_name,
        kind: m.member_kind as string,
        profile_id: (m.profile_id as string | null) ?? null,
      });
      membersByHousehold.set(hid, list);
    }

    const pending = profiles
      .filter((p) => withChildren.has(p.household_id as string))
      .map((p) => ({
        profile_id: p.id as string,
        first_name: p.first_name,
        last_name: p.last_name,
        email: p.email,
        household_id: p.household_id as string,
        address_display: addressById.get(p.household_id as string) ?? null,
        their_address:
          [
            [p.home_address_line1, p.home_address_line2].filter(Boolean).join(" "),
            [p.home_city, p.home_state, p.home_postal_code].filter(Boolean).join(" "),
          ]
            .filter(Boolean)
            .join(", ") || null,
        // The person asking to join is not "already on" the household: their
        // own row is created by the address match, before anyone confirms it.
        household_members: (membersByHousehold.get(p.household_id as string) ?? [])
          .filter((m) => m.profile_id !== p.id)
          .map(({ first_name, last_name, kind }) => ({ first_name, last_name, kind })),
      }))
      .sort(
        (a, b) =>
          (a.last_name ?? "").localeCompare(b.last_name ?? "") ||
          (a.first_name ?? "").localeCompare(b.first_name ?? ""),
      );

    return { pending };
  });

/**
 * Confirm that this account really belongs to this household.
 *
 * Routed through the verify_household_membership RPC rather than writing the
 * column here, because that function records who confirmed it and is the only
 * writer the guard trigger accepts.
 */
export const confirmHouseholdLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ profileId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.rpc("verify_household_membership", {
      _profile_id: data.profileId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Undo a confirmation, for a correction or when somebody moves out. */
export const revokeHouseholdLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ profileId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.rpc("revoke_household_membership", {
      _profile_id: data.profileId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
