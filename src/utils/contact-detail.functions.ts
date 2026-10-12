import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";

async function ensureStaff(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
}

const Input = z.object({ contact_id: z.string().uuid() });

export const getContactDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureStaff(context.supabase, context.userId))) throw new Error("Forbidden");

    const { data: contact } = await supabaseAdmin
      .from("contacts")
      .select("*")
      .eq("id", data.contact_id)
      .maybeSingle();
    if (!contact) throw new Error("Not found");

    const email = contact.email?.toLowerCase() ?? null;
    const phoneDigits = contact.phone ? contact.phone.replace(/[^0-9+]/g, "") : null;

    // Find linked profile by email or phone
    let profile: any = null;
    if (email) {
      const { data: p } = await supabaseAdmin
        .from("profiles")
        .select(
          "id, first_name, last_name, email, phone, affiliation, sunday_school_program_id, household_id, photo_url, archived_at, is_suspended",
        )
        .ilike("email", email)
        .maybeSingle();
      profile = p;
    }
    if (!profile && phoneDigits) {
      const { data: ps } = await supabaseAdmin
        .from("profiles")
        .select(
          "id, first_name, last_name, email, phone, affiliation, sunday_school_program_id, household_id, photo_url, archived_at, is_suspended",
        );
      profile =
        (ps ?? []).find((p: any) => (p.phone ?? "").replace(/[^0-9+]/g, "") === phoneDigits) ??
        null;
    }

    const userId = profile?.id ?? null;

    const [
      smsRes,
      emailRes,
      donationsRes,
      requestsRes,
      volSignupsRes,
      progRegsRes,
      rentalsRes,
      invitesRes,
      ssRes,
      rolesRes,
    ] = await Promise.all([
      supabaseAdmin
        .from("sms_messages")
        .select("id, direction, body, status, created_at, to_phone, from_phone, read_at")
        .or(
          [
            contact.id ? `contact_id.eq.${contact.id}` : null,
            userId ? `profile_id.eq.${userId}` : null,
            phoneDigits ? `to_phone.eq.${contact.phone}` : null,
            phoneDigits ? `from_phone.eq.${contact.phone}` : null,
          ]
            .filter(Boolean)
            .join(","),
        )
        .order("created_at", { ascending: false })
        .limit(200),
      email
        ? supabaseAdmin
            .from("email_messages")
            .select("id, subject, body_preview, status, created_at, to_email")
            .ilike("to_email", email)
            .order("created_at", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] }),
      supabaseAdmin
        .from("donations")
        .select(
          "id, amount_cents, fund, donated_at, payment_method, is_recurring, donor_email, donor_phone, user_id",
        )
        .or(
          [email ? `donor_email.ilike.${email}` : null, userId ? `user_id.eq.${userId}` : null]
            .filter(Boolean)
            .join(",") || "id.eq.00000000-0000-0000-0000-000000000000",
        )
        .order("donated_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("assistance_requests")
        .select("id, kind, subject, status, created_at, submitter_email, user_id")
        .or(
          [email ? `submitter_email.ilike.${email}` : null, userId ? `user_id.eq.${userId}` : null]
            .filter(Boolean)
            .join(",") || "id.eq.00000000-0000-0000-0000-000000000000",
        )
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("volunteer_signups")
        .select("id, opportunity_id, name, email, created_at, user_id, notes")
        .or(
          [email ? `email.ilike.${email}` : null, userId ? `user_id.eq.${userId}` : null]
            .filter(Boolean)
            .join(",") || "id.eq.00000000-0000-0000-0000-000000000000",
        )
        .order("created_at", { ascending: false })
        .limit(100),
      userId
        ? supabaseAdmin
            .from("program_registrations")
            .select("program_id, created_at")
            .eq("user_id", userId)
        : Promise.resolve({ data: [] }),
      supabaseAdmin
        .from("facility_rental_requests")
        .select(
          "id, facility_name_snapshot, starts_at, ends_at, status, created_at, requester_email",
        )
        .ilike("requester_email", email ?? "__none__")
        .order("created_at", { ascending: false })
        .limit(50),
      userId
        ? supabaseAdmin
            .from("friend_invites")
            .select("id, first_name, last_name, email, status, created_at")
            .eq("inviter_id", userId)
        : Promise.resolve({ data: [] }),
      profile?.sunday_school_program_id
        ? supabaseAdmin
            .from("programs")
            .select("id, title")
            .eq("id", profile.sunday_school_program_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      userId
        ? supabaseAdmin.from("user_roles").select("role").eq("user_id", userId)
        : Promise.resolve({ data: [] }),
    ]);

    // Resolve volunteer opportunities and program titles
    const oppIds = Array.from(
      new Set((volSignupsRes.data ?? []).map((s: any) => s.opportunity_id).filter(Boolean)),
    );
    const progIds = Array.from(
      new Set((progRegsRes.data ?? []).map((r: any) => r.program_id).filter(Boolean)),
    );
    const [{ data: opps }, { data: progs }] = await Promise.all([
      oppIds.length
        ? supabaseAdmin
            .from("volunteer_opportunities")
            .select("id, title, starts_at, program_id")
            .in("id", oppIds)
        : Promise.resolve({ data: [] }),
      progIds.length
        ? supabaseAdmin.from("programs").select("id, title, kind").in("id", progIds)
        : Promise.resolve({ data: [] }),
    ]);

    // Activity log
    const { data: activity } = await supabaseAdmin
      .from("contact_activity")
      .select("*")
      .eq("contact_id", contact.id)
      .order("created_at", { ascending: false })
      .limit(100);

    return {
      contact,
      profile,
      roles: (rolesRes.data ?? []).map((r: any) => r.role),
      sundaySchool: ssRes.data ?? null,
      sms: smsRes.data ?? [],
      emails: emailRes.data ?? [],
      donations: donationsRes.data ?? [],
      requests: requestsRes.data ?? [],
      volunteerSignups: (volSignupsRes.data ?? []).map((s: any) => ({
        ...s,
        opportunity: (opps ?? []).find((o: any) => o.id === s.opportunity_id) ?? null,
      })),
      programRegistrations: (progRegsRes.data ?? []).map((r: any) => ({
        ...r,
        program: (progs ?? []).find((p: any) => p.id === r.program_id) ?? null,
      })),
      rentals: rentalsRes.data ?? [],
      invites: invitesRes.data ?? [],
      activity: activity ?? [],
    };
  });

const DndInput = z.object({
  contact_id: z.string().uuid(),
  opted_out_sms: z.boolean().optional(),
  unsubscribed_email: z.boolean().optional(),
  do_not_call: z.boolean().optional(),
  do_not_mail: z.boolean().optional(),
});

export const updateContactDnd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DndInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureStaff(context.supabase, context.userId))) throw new Error("Forbidden");
    const { contact_id, ...patch } = data;
    const { error } = await supabaseAdmin
      .from("contacts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", contact_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const NoteInput = z.object({
  contact_id: z.string().uuid(),
  description: z.string().min(1).max(2000),
});

export const addContactNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => NoteInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureStaff(context.supabase, context.userId))) throw new Error("Forbidden");
    const { error } = await supabaseAdmin.from("contact_activity").insert({
      contact_id: data.contact_id,
      activity_type: "note",
      description: data.description,
      created_by: context.userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const EditInput = z.object({
  contact_id: z.string().uuid(),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().email().max(320).nullable().optional().or(z.literal("")),
  phone: z.string().trim().max(40).nullable().optional().or(z.literal("")),
  address: z.string().trim().max(500).nullable().optional().or(z.literal("")),
  contact_type: z.enum(["member", "visitor", "guest"]),
  notes: z.string().trim().max(4000).nullable().optional().or(z.literal("")),
});

export const updateContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => EditInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureStaff(context.supabase, context.userId))) throw new Error("Forbidden");
    const { contact_id, ...patch } = data;
    const cleaned = {
      first_name: patch.first_name,
      last_name: patch.last_name || null,
      email: patch.email || null,
      phone: patch.phone || null,
      address: patch.address || null,
      contact_type: patch.contact_type,
      notes: patch.notes || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabaseAdmin.from("contacts").update(cleaned).eq("id", contact_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    const { data: roles } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const isAdmin = (roles ?? []).some((r: { role: string }) => r.role === "admin");
    if (!isAdmin) throw new Error("Forbidden");

    await supabaseAdmin.from("contact_activity").delete().eq("contact_id", data.contact_id);
    await supabaseAdmin.from("contact_tags").delete().eq("contact_id", data.contact_id);
    const { error } = await supabaseAdmin.from("contacts").delete().eq("id", data.contact_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
