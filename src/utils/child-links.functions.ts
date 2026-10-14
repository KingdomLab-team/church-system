import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { escapeHtml, sendTransactionalViaResend } from "@/utils/email.server";
import { SITE_URL } from "@/lib/seo";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { verifiedHouseholdId } from "@/utils/household-access.server";

async function isStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}

/**
 * May this person manage this child's parent links? Staff, or a member of the
 * child's household whose link to it is CONFIRMED (SEC-02b). Reading the raw
 * profiles.household_id here let anyone who typed a family's address link
 * themselves as that child's parent and approve it, which is a permanent way
 * around the SEC-02 gate.
 */
async function canEditChild(supabase: SupabaseClient<Database>, userId: string, childId: string) {
  if (await isStaff(userId)) return true;
  const householdId = await verifiedHouseholdId(supabase);
  if (!householdId) return false;
  const { data: child } = await supabaseAdmin
    .from("children")
    .select("household_id")
    .eq("id", childId)
    .maybeSingle();
  return child?.household_id === householdId;
}

const ListInput = z.object({ child_id: z.string().uuid() });

export const listChildParents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ListInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await canEditChild(context.supabase, context.userId, data.child_id)))
      return { ok: false as const };
    const { data: links } = await supabaseAdmin
      .from("child_parents")
      .select("id, parent_id, status, relationship, created_at")
      .eq("child_id", data.child_id);
    const ids = Array.from(new Set((links ?? []).map((l) => l.parent_id)));
    const { data: profs } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", ids)
      : { data: [] };
    return { ok: true as const, links: links ?? [], profiles: profs ?? [] };
  });

// ---- Suggestions: other adults in same household / address ----
export const suggestParentLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ListInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await canEditChild(context.supabase, context.userId, data.child_id)))
      return { ok: false as const, suggestions: [] };
    const { data: child } = await supabaseAdmin
      .from("children")
      .select("household_id")
      .eq("id", data.child_id)
      .maybeSingle();
    if (!child?.household_id) return { ok: true as const, suggestions: [] };
    const { data: hh } = await supabaseAdmin
      .from("households")
      .select("address_normalized")
      .eq("id", child.household_id)
      .maybeSingle();
    const { data: existing } = await supabaseAdmin
      .from("child_parents")
      .select("parent_id")
      .eq("child_id", data.child_id);
    const taken = new Set((existing ?? []).map((e) => e.parent_id));
    const orFilter = hh?.address_normalized
      ? `household_id.eq.${child.household_id},address_normalized.eq.${hh.address_normalized}`
      : `household_id.eq.${child.household_id}`;
    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name, last_name, email")
      .or(orFilter)
      .is("archived_at", null);
    const suggestions = (profs ?? []).filter((p) => !taken.has(p.id));
    return { ok: true as const, suggestions };
  });

// ---- Request a link (existing profile or by email) ----
const RequestInput = z.object({
  child_id: z.string().uuid(),
  target_profile_id: z.string().uuid().nullable().optional(),
  target_email: z.string().email().nullable().optional(),
  target_first_name: z.string().max(100).optional(),
  target_last_name: z.string().max(100).optional(),
  relationship: z.string().max(60).optional(),
});

export const requestChildLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => RequestInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await canEditChild(context.supabase, context.userId, data.child_id)))
      return { ok: false as const, reason: "forbidden" };
    if (!data.target_profile_id && !data.target_email)
      return { ok: false as const, reason: "missing_target" };

    // If target is an existing profile in same household → directly add as pending child_parents
    if (data.target_profile_id) {
      const { error } = await supabaseAdmin.from("child_parents").insert({
        child_id: data.child_id,
        parent_id: data.target_profile_id,
        status: "pending",
        relationship: data.relationship ?? null,
        requested_by: context.userId,
      });
      if (error && !error.message.includes("duplicate"))
        return { ok: false as const, reason: error.message };
      return { ok: true as const, mode: "linked" as const };
    }

    // By email — look up profile, else create invite + send email
    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.target_email!)
      .maybeSingle();

    const status = existingProfile ? "pending" : "invited";
    const { data: req, error } = await supabaseAdmin
      .from("child_link_requests")
      .insert({
        child_id: data.child_id,
        requester_id: context.userId,
        target_profile_id: existingProfile?.id ?? null,
        target_email: data.target_email!.toLowerCase(),
        target_first_name: data.target_first_name ?? null,
        target_last_name: data.target_last_name ?? null,
        relationship: data.relationship ?? null,
        status,
      })
      .select("id")
      .single();
    if (error) return { ok: false as const, reason: error.message };

    // Send invite email if we have Resend configured
    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", ["resend.api_key", "resend.from_address", "church.name"]);
    const cfg: Record<string, string> = {};
    for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
    const apiKey = cfg["resend.api_key"];
    const from = cfg["resend.from_address"];
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;

    if (apiKey && from) {
      const { data: child } = await supabaseAdmin
        .from("children")
        .select("first_name, last_name")
        .eq("id", data.child_id)
        .maybeSingle();
      const { data: requester } = await supabaseAdmin
        .from("profiles")
        .select("first_name, last_name")
        .eq("id", context.userId)
        .maybeSingle();
      const childName = child ? `${child.first_name} ${child.last_name}` : "a child";
      const reqName = requester
        ? `${requester.first_name ?? ""} ${requester.last_name ?? ""}`.trim()
        : "Someone";
      const portalUrl = `${SITE_URL}/app/children`;
      const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px">
        <h2 style="color:#1e3a5f">${escapeHtml(churchName)}</h2>
        <p>${escapeHtml(reqName)} added <strong>${escapeHtml(childName)}</strong> at ${escapeHtml(churchName)} and is asking you to confirm that you are also a parent or guardian.</p>
        <p>Sign in (or create your free account in the church app) to confirm.</p>
        <p><a href="${portalUrl}" style="background:#1e3a5f;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Open the church app</a></p>
        <p style="color:#888;font-size:12px;margin-top:32px">If you weren't expecting this, you can ignore this email.</p>
      </div>`;
      // Transactional (account-related) email: no List-Unsubscribe header.
      await sendTransactionalViaResend({
        apiKey,
        from,
        to: data.target_email!,
        subject: `${reqName} asked you to confirm a child link at ${churchName}`,
        html,
      });
      await supabaseAdmin
        .from("child_link_requests")
        .update({ invite_sent_at: new Date().toISOString() })
        .eq("id", req!.id);
    }

    return { ok: true as const, mode: "invited" as const };
  });

// ---- Approve / deny incoming child link ----
const DecideInput = z.object({
  request_id: z.string().uuid().optional(),
  link_id: z.string().uuid().optional(),
  approve: z.boolean(),
});

export const decideChildLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => DecideInput.parse(i))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (data.link_id) {
      // Pending child_parents row — only the parent themselves can act
      const { data: row } = await supabaseAdmin
        .from("child_parents")
        .select("id, parent_id, child_id")
        .eq("id", data.link_id)
        .maybeSingle();
      if (!row || row.parent_id !== userId) return { ok: false as const, reason: "forbidden" };
      if (data.approve) {
        await supabaseAdmin
          .from("child_parents")
          .update({ status: "confirmed", confirmed_by: userId })
          .eq("id", row.id);
      } else {
        await supabaseAdmin.from("child_parents").delete().eq("id", row.id);
      }
      return { ok: true as const };
    }
    if (data.request_id) {
      const { data: req } = await supabaseAdmin
        .from("child_link_requests")
        .select("id, target_profile_id, child_id, relationship")
        .eq("id", data.request_id)
        .maybeSingle();
      if (!req || req.target_profile_id !== userId)
        return { ok: false as const, reason: "forbidden" };
      if (data.approve) {
        await supabaseAdmin
          .from("child_parents")
          .insert({
            child_id: req.child_id,
            parent_id: userId,
            status: "confirmed",
            relationship: req.relationship,
            requested_by: userId,
            confirmed_by: userId,
          })
          .select();
        await supabaseAdmin
          .from("child_link_requests")
          .update({ status: "approved", decided_at: new Date().toISOString() })
          .eq("id", req.id);
      } else {
        await supabaseAdmin
          .from("child_link_requests")
          .update({ status: "denied", decided_at: new Date().toISOString() })
          .eq("id", req.id);
      }
      return { ok: true as const };
    }
    return { ok: false as const, reason: "missing_id" };
  });

// ---- Incoming pending items for me ----
export const myPendingChildLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = context.userId;
    const { data: links } = await supabaseAdmin
      .from("child_parents")
      .select("id, child_id, status, requested_by, created_at")
      .eq("parent_id", userId)
      .eq("status", "pending");
    const { data: reqs } = await supabaseAdmin
      .from("child_link_requests")
      .select("id, child_id, requester_id, relationship, created_at, status")
      .eq("target_profile_id", userId)
      .eq("status", "pending");

    const childIds = Array.from(
      new Set([...(links ?? []).map((l) => l.child_id), ...(reqs ?? []).map((r) => r.child_id)]),
    );
    const userIds = Array.from(
      new Set([
        ...((links ?? []).map((l) => l.requested_by).filter(Boolean) as string[]),
        ...((reqs ?? []).map((r) => r.requester_id).filter(Boolean) as string[]),
      ]),
    );
    const { data: kids } = childIds.length
      ? await supabaseAdmin.from("children").select("id, first_name, last_name").in("id", childIds)
      : { data: [] };
    const { data: profs } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, first_name, last_name").in("id", userIds)
      : { data: [] };
    return {
      links: links ?? [],
      requests: reqs ?? [],
      children: kids ?? [],
      profiles: profs ?? [],
    };
  });

// ---- Remove a parent link ----
const RemoveInput = z.object({ link_id: z.string().uuid() });
export const removeChildParent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => RemoveInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: row } = await supabaseAdmin
      .from("child_parents")
      .select("id, parent_id, child_id")
      .eq("id", data.link_id)
      .maybeSingle();
    if (!row) return { ok: false as const };
    const allowed =
      row.parent_id === context.userId ||
      (await canEditChild(context.supabase, context.userId, row.child_id));
    if (!allowed) return { ok: false as const, reason: "forbidden" };
    await supabaseAdmin.from("child_parents").delete().eq("id", row.id);
    return { ok: true as const };
  });
