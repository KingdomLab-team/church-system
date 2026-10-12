import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "./admin.server";

/**
 * Public resolver for a member "new here" card / QR token. The token is a random
 * capability string, so this is intentionally unauthenticated — it returns only a
 * friendly label, never sensitive household detail.
 */
export const resolveMemberCard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: z.string().min(8).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const { data: member } = await supabaseAdmin
      .from("household_members")
      .select("id, first_name, household_id")
      .eq("card_token", data.token)
      .maybeSingle();
    if (!member) return { ok: false as const };

    const { data: hh } = await supabaseAdmin
      .from("households")
      .select("name, sort_name, address_display")
      .eq("id", member.household_id)
      .maybeSingle();

    const label =
      hh?.name?.trim() || hh?.sort_name || hh?.address_display?.split("\n")[0] || "your household";

    return {
      ok: true as const,
      household_id: member.household_id,
      household_label: label,
      member_first_name: member.first_name,
    };
  });
