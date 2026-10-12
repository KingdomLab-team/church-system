import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { SITE_URL } from "@/lib/seo";

const InviteSchema = z.object({
  email: z.string().trim().email().max(255),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  role: z.enum(["admin", "leader", "editor", "member"]),
});

export const inviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InviteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Caller must be admin
    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isAdmin = (roleRows ?? []).some((r: { role: string }) => r.role === "admin");
    if (!isAdmin) {
      throw new Error("Only admins can invite users");
    }

    // Link invite emails to the church's own site (canonical domain from church.config).
    const redirectTo = `${SITE_URL}/app`;

    const { data: invited, error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      data.email,
      {
        data: { first_name: data.first_name, last_name: data.last_name },
        redirectTo,
      },
    );

    if (inviteError || !invited?.user) {
      throw new Error(inviteError?.message ?? "Invite failed");
    }

    // Ensure profile reflects names (handle_new_user trigger uses metadata, but be safe)
    await supabaseAdmin
      .from("profiles")
      .update({
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
      })
      .eq("id", invited.user.id);

    // Assign requested role (handle_new_user already adds 'member')
    if (data.role !== "member") {
      await supabaseAdmin.from("user_roles").insert({ user_id: invited.user.id, role: data.role });
    }

    return { ok: true, user_id: invited.user.id };
  });
