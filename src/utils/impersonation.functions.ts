import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const startImpersonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ targetUserId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actorId = context.userId;

    // Verify actor is superadmin
    const { data: actorRoles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", actorId);
    const actorIsSuper = (actorRoles ?? []).some((r) => r.role === "superadmin");
    if (!actorIsSuper) {
      throw new Response("Forbidden: superadmin required", { status: 403 });
    }

    if (data.targetUserId === actorId) {
      throw new Error("You cannot impersonate yourself.");
    }

    // Refuse to impersonate other superadmins
    const { data: targetRoles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", data.targetUserId);
    if ((targetRoles ?? []).some((r) => r.role === "superadmin")) {
      throw new Error("Cannot impersonate another superadmin.");
    }

    // Look up target email + name
    const { data: target, error: targetErr } = await supabaseAdmin
      .from("profiles")
      .select("id, email, first_name, last_name")
      .eq("id", data.targetUserId)
      .maybeSingle();
    if (targetErr || !target?.email) {
      throw new Error("Target user not found or has no email.");
    }

    // Generate magic-link token via admin API
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: target.email,
    });
    if (linkErr || !linkData?.properties?.hashed_token) {
      throw new Error(linkErr?.message || "Failed to generate impersonation token.");
    }

    // Audit log
    const { data: logRow } = await supabaseAdmin
      .from("impersonation_log")
      .insert({ actor_id: actorId, target_id: data.targetUserId })
      .select("id")
      .single();

    return {
      tokenHash: linkData.properties.hashed_token,
      logId: logRow?.id ?? null,
      target: {
        id: target.id,
        email: target.email,
        name: [target.first_name, target.last_name].filter(Boolean).join(" ") || target.email,
      },
    };
  });

export const endImpersonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ logId: z.string().uuid().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.logId) {
      // Only allow closing a log row if the caller is the original actor
      // (or a superadmin). This prevents arbitrary callers from tampering
      // with the audit trail even if they guess a log UUID.
      const { data: log } = await supabaseAdmin
        .from("impersonation_log")
        .select("actor_id")
        .eq("id", data.logId)
        .maybeSingle();

      if (!log) return { ok: true };

      const { data: roles } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId);
      const isSuper = (roles ?? []).some((r) => r.role === "superadmin");

      if (log.actor_id !== context.userId && !isSuper) {
        throw new Response("Forbidden", { status: 403 });
      }

      await supabaseAdmin
        .from("impersonation_log")
        .update({ ended_at: new Date().toISOString() })
        .eq("id", data.logId)
        .is("ended_at", null);
    }
    return { ok: true };
  });
