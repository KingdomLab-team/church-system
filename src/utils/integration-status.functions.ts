import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Integration credentials (Twilio/Resend/Stripe/LLM/YouTube) are super-admin
// only and locked down by RLS, so regular staff can no longer read the keys to
// tell whether an integration is configured. This server function reads the
// keys with the service-role client and returns ONLY booleans — never the
// secret values — so staff-facing "configured?" indicators keep working without
// exposing any credentials.

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const isStaff = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (!isStaff) throw new Error("Staff access only");
}

export type IntegrationStatus = {
  twilio: boolean;
  resend: boolean;
  stripe: boolean;
  youtube: boolean;
  llm: boolean;
};

/** Returns which third-party integrations are configured (booleans only). */
export const getIntegrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<IntegrationStatus> => {
    await assertStaff(context.userId);

    const { data } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", [
        "twilio.account_sid",
        "twilio.auth_token",
        "twilio.from_number",
        "resend.api_key",
        "resend.from_address",
        "stripe.secret_key",
        "stripe.publishable_key",
        "youtube.channel_id",
        "llm.api_key",
      ]);

    const map: Record<string, string> = {};
    for (const row of data ?? []) map[row.key] = (row.value ?? "").trim();
    const has = (k: string) => Boolean(map[k]);

    return {
      twilio: has("twilio.account_sid") && has("twilio.auth_token") && has("twilio.from_number"),
      resend: has("resend.api_key") && has("resend.from_address"),
      stripe: has("stripe.secret_key") && has("stripe.publishable_key"),
      youtube: has("youtube.channel_id"),
      llm: has("llm.api_key"),
    };
  });
