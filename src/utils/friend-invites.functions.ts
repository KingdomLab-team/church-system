import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { SITE_URL } from "@/lib/seo";

const InviteFriendSchema = z.object({
  email: z.string().trim().email().max(255),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
});

// The church's canonical domain (baked into church.config at provision time) —
// invite emails must link to the church's site, not the Supabase project.
function buildBaseUrl() {
  return SITE_URL;
}

export const inviteFriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InviteFriendSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Inviter must be active
    const { data: inviter } = await supabase
      .from("profiles")
      .select("first_name, last_name, is_suspended, archived_at")
      .eq("id", userId)
      .maybeSingle();
    if (!inviter || inviter.is_suspended || inviter.archived_at) {
      throw new Error("Your account cannot send invites right now.");
    }

    // Light per-user cap (24h)
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await supabaseAdmin
      .from("friend_invites")
      .select("id", { count: "exact", head: true })
      .eq("inviter_id", userId)
      .gte("created_at", since);
    if ((count ?? 0) >= 10) {
      throw new Error("You've reached the daily invite limit. Try again tomorrow.");
    }

    const inviterName =
      `${inviter.first_name ?? ""} ${inviter.last_name ?? ""}`.trim() || "A friend";
    const redirectTo = `${buildBaseUrl()}/app`;

    // Check if email already has a profile (user exists)
    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.email)
      .maybeSingle();

    if (existingProfile?.id) {
      await supabaseAdmin.from("friend_invites").insert({
        inviter_id: userId,
        email: data.email,
        first_name: data.first_name,
        last_name: data.last_name,
        status: "already_member",
      });
      return { ok: true, status: "already_member" as const };
    }

    const { error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      data: {
        first_name: data.first_name,
        last_name: data.last_name,
        affiliation: "visitor",
        invited_by_name: inviterName,
      },
      redirectTo,
    });

    let status: "sent" | "failed" | "already_member" = "sent";
    if (inviteErr) {
      const msg = inviteErr.message?.toLowerCase() ?? "";
      if (msg.includes("already") || msg.includes("registered")) {
        status = "already_member";
      } else {
        status = "failed";
      }
    }

    await supabaseAdmin.from("friend_invites").insert({
      inviter_id: userId,
      email: data.email,
      first_name: data.first_name,
      last_name: data.last_name,
      status,
    });

    // Also drop a contact record for staff visibility (best effort)
    if (status === "sent") {
      await supabaseAdmin.from("contacts").insert({
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        contact_type: "visitor",
        source: "friend_invite",
        notes: `Invited by ${inviterName}`,
        created_by: userId,
      });
    }

    if (status === "failed") {
      throw new Error(inviteErr?.message ?? "Could not send invite.");
    }

    return { ok: true, status };
  });

export const listMyFriendInvites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("friend_invites")
      .select("id, email, first_name, last_name, status, created_at")
      .eq("inviter_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
