import { createServerFn } from "@tanstack/react-start";
import { canSeeMemberAddress } from "@/lib/directory-privacy";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";

export interface DirectoryEntry {
  id: string;
  first_name: string | null;
  last_name: string | null;
  affiliation: string;
  photo_url: string | null;
  is_staff: boolean;
  household_address: string | null;
  sunday_school_class: string | null;
  programs: { id: string; title: string; kind: string }[];
  volunteer: { id: string; title: string; starts_at: string }[];
  // Contact fields are null unless the member opted in (or viewer is staff).
  phone: string | null;
  email: string | null;
  address: string | null;
}

async function viewerInfo(userId: string): Promise<{ allowed: boolean; isStaff: boolean }> {
  const [{ data: roles }, { data: profile }] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    supabaseAdmin
      .from("profiles")
      .select("affiliation, is_suspended, archived_at")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const isStaff = (roles ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (isStaff) return { allowed: true, isStaff: true };
  const memberOk =
    !!profile &&
    profile.affiliation === "member" &&
    !profile.is_suspended &&
    profile.archived_at === null;
  return { allowed: memberOk, isStaff: false };
}

export const getMemberDirectory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const v = await viewerInfo(userId);
    if (!v.allowed)
      throw new Error(
        "The church directory is for members. Once the church office confirms your membership, it will appear here.",
      );

    // Staff role lookup
    const { data: allRoles } = await supabaseAdmin.from("user_roles").select("user_id, role");
    const staffIds = new Set(
      (allRoles ?? [])
        .filter((r: { role: string }) => r.role === "admin" || r.role === "leader")
        .map((r: { user_id: string }) => r.user_id),
    );

    // Profiles: members + staff, not archived/suspended
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, first_name, last_name, email, phone, photo_url, affiliation, address_line1, address_line2, city, state, postal_code, household_id, sunday_school_program_id, share_phone_in_directory, share_email_in_directory, share_address_in_directory, is_suspended, archived_at",
      )
      .is("archived_at", null)
      .eq("is_suspended", false);

    const candidates = (profiles ?? []).filter(
      (p) => p.affiliation === "member" || staffIds.has(p.id),
    );
    const ids = candidates.map((p) => p.id);
    const householdIds = Array.from(
      new Set(candidates.map((p) => p.household_id).filter((x): x is string => !!x)),
    );
    const programIds = Array.from(
      new Set(candidates.map((p) => p.sunday_school_program_id).filter((x): x is string => !!x)),
    );

    const [
      { data: households },
      { data: ssPrograms },
      { data: regs },
      { data: allPrograms },
      { data: signups },
    ] = await Promise.all([
      householdIds.length
        ? supabaseAdmin.from("households").select("id, address_display").in("id", householdIds)
        : Promise.resolve({ data: [] as { id: string; address_display: string }[] }),
      programIds.length
        ? supabaseAdmin.from("programs").select("id, title").in("id", programIds)
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
      ids.length
        ? supabaseAdmin
            .from("program_registrations")
            .select("user_id, program_id")
            .in("user_id", ids)
        : Promise.resolve({ data: [] as { user_id: string; program_id: string }[] }),
      supabaseAdmin.from("programs").select("id, title, kind").eq("is_active", true),
      ids.length
        ? supabaseAdmin
            .from("volunteer_signups")
            .select("user_id, opportunity_id")
            .in("user_id", ids)
        : Promise.resolve({ data: [] as { user_id: string; opportunity_id: string }[] }),
    ]);

    const householdMap = new Map((households ?? []).map((h) => [h.id, h.address_display]));
    const ssMap = new Map((ssPrograms ?? []).map((p) => [p.id, p.title]));
    const programMap = new Map(
      (allPrograms ?? []).map((p: { id: string; title: string; kind: string }) => [p.id, p]),
    );

    const regsByUser = new Map<string, { id: string; title: string; kind: string }[]>();
    for (const r of regs ?? []) {
      const prog = programMap.get(r.program_id);
      if (!prog) continue;
      if (prog.kind === "sunday_school") continue;
      const list = regsByUser.get(r.user_id) ?? [];
      list.push(prog);
      regsByUser.set(r.user_id, list);
    }

    const oppIds = Array.from(new Set((signups ?? []).map((s) => s.opportunity_id)));
    const { data: opps } = oppIds.length
      ? await supabaseAdmin
          .from("volunteer_opportunities")
          .select("id, title, starts_at, is_active")
          .in("id", oppIds)
          .eq("is_active", true)
          .gte("starts_at", new Date().toISOString())
      : { data: [] as { id: string; title: string; starts_at: string; is_active: boolean }[] };
    const oppMap = new Map((opps ?? []).map((o) => [o.id, o]));

    const volByUser = new Map<string, { id: string; title: string; starts_at: string }[]>();
    for (const s of signups ?? []) {
      if (!s.user_id) continue;
      const opp = oppMap.get(s.opportunity_id);
      if (!opp) continue;
      const list = volByUser.get(s.user_id) ?? [];
      list.push({ id: opp.id, title: opp.title, starts_at: opp.starts_at });
      volByUser.set(s.user_id, list);
    }

    function joinAddress(p: {
      address_line1: string | null;
      address_line2: string | null;
      city: string | null;
      state: string | null;
      postal_code: string | null;
    }): string | null {
      const parts = [
        p.address_line1,
        p.address_line2,
        [p.city, p.state].filter(Boolean).join(", "),
        p.postal_code,
      ].filter((s): s is string => !!s && s.length > 0);
      return parts.length ? parts.join(" · ") : null;
    }

    const entries: DirectoryEntry[] = candidates.map((p) => {
      const showPhone = v.isStaff || p.share_phone_in_directory;
      const showEmail = v.isStaff || p.share_email_in_directory;
      const showAddress = canSeeMemberAddress({
        viewerIsStaff: v.isStaff,
        subjectSharesAddress: p.share_address_in_directory,
      });
      return {
        id: p.id,
        first_name: p.first_name,
        last_name: p.last_name,
        affiliation: p.affiliation,
        photo_url: p.photo_url,
        is_staff: staffIds.has(p.id),
        // SEC-07: this used to be returned unconditionally while `address`
        // below honoured the checkbox. A household address IS the person's
        // address, so a member who turned address sharing off still had their
        // street printed in the directory. Both fields answer to the same flag.
        household_address:
          showAddress && p.household_id ? (householdMap.get(p.household_id) ?? null) : null,
        sunday_school_class: p.sunday_school_program_id
          ? (ssMap.get(p.sunday_school_program_id) ?? null)
          : null,
        programs: regsByUser.get(p.id) ?? [],
        volunteer: (volByUser.get(p.id) ?? []).sort((a, b) =>
          a.starts_at.localeCompare(b.starts_at),
        ),
        phone: showPhone ? p.phone : null,
        email: showEmail ? p.email : null,
        address: showAddress ? joinAddress(p) : null,
      };
    });

    entries.sort(
      (a, b) =>
        (a.last_name ?? "").localeCompare(b.last_name ?? "") ||
        (a.first_name ?? "").localeCompare(b.first_name ?? ""),
    );

    return { entries, viewerIsStaff: v.isStaff };
  });
