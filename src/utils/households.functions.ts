import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { canSeeHouseholdAddress } from "@/lib/directory-privacy";

export interface DirectoryMember {
  id: string;
  first_name: string | null;
  last_name: string | null;
  affiliation: string;
  photo_url: string | null;
  is_suspended: boolean;
}

export interface DirectoryHousehold {
  id: string;
  address_display: string | null;
  members: DirectoryMember[];
}

/**
 * Staff see the directory for operational reasons and are not bound by a
 * member's display preference. Returned separately from eligibility so the
 * address rules below can tell "may see the directory" from "may see every
 * address in it" (SEC-07).
 */
async function viewerContext(userId: string): Promise<{ eligible: boolean; isStaff: boolean }> {
  const [{ data: roles }, { data: profile }] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    supabaseAdmin
      .from("profiles")
      .select("affiliation, is_suspended, archived_at")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const staff = (roles ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (staff) return { eligible: true, isStaff: true };
  if (!profile) return { eligible: false, isStaff: false };
  return {
    eligible:
      profile.affiliation === "member" && !profile.is_suspended && profile.archived_at === null,
    isStaff: false,
  };
}

export const getHouseholdsDirectory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { eligible, isStaff: viewerIsStaff } = await viewerContext(userId);
    if (!eligible) {
      throw new Error("Forbidden");
    }

    const { data: households } = await supabaseAdmin
      .from("households")
      .select("id, address_display");

    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, first_name, last_name, affiliation, photo_url, is_suspended, household_id, archived_at, share_address_in_directory",
      )
      .not("household_id", "is", null)
      .is("archived_at", null);

    // SEC-07: this listing returned every household's address to any eligible
    // member, with no reference to the directory privacy setting at all. A
    // checkbox that the household view ignores is not a privacy control.
    //
    // One household, one address, several residents. It is only shown when
    // EVERY member on it has opted in: an address cannot be disclosed over one
    // resident's objection just because a housemate agreed. Staff keep the
    // operational view.
    const sharePrefsByHousehold = new Map<string, boolean[]>();
    for (const p of profiles ?? []) {
      if (!p.household_id) continue;
      const list = sharePrefsByHousehold.get(p.household_id) ?? [];
      list.push(Boolean(p.share_address_in_directory));
      sharePrefsByHousehold.set(p.household_id, list);
    }

    const byHousehold = new Map<string, DirectoryMember[]>();
    for (const p of profiles ?? []) {
      if (!p.household_id) continue;
      const list = byHousehold.get(p.household_id) ?? [];
      list.push({
        id: p.id,
        first_name: p.first_name,
        last_name: p.last_name,
        affiliation: p.affiliation,
        photo_url: p.photo_url,
        is_suspended: p.is_suspended,
      });
      byHousehold.set(p.household_id, list);
    }

    const result: DirectoryHousehold[] = (households ?? [])
      .map((h) => ({
        id: h.id,
        address_display: canSeeHouseholdAddress({
          viewerIsStaff,
          memberSharePreferences: sharePrefsByHousehold.get(h.id) ?? [],
        })
          ? h.address_display
          : null,
        members: (byHousehold.get(h.id) ?? []).sort(
          (a, b) =>
            (a.last_name ?? "").localeCompare(b.last_name ?? "") ||
            (a.first_name ?? "").localeCompare(b.first_name ?? ""),
        ),
      }))
      .filter((h) => h.members.length > 0)
      .sort((a, b) => {
        const an = a.members[0]?.last_name ?? "";
        const bn = b.members[0]?.last_name ?? "";
        return (
          an.localeCompare(bn) || (a.address_display ?? "").localeCompare(b.address_display ?? "")
        );
      });

    return { households: result };
  });
