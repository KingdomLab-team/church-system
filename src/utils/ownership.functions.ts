import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { LAST_RUN_KEY } from "./scheduler.server";
import { versionStamp } from "@/lib/version";
import { checkOwnerClaimCode, OWNER_CLAIM_MESSAGES } from "@/lib/owner-claim";

async function assertSuperadmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r) => r.role === "superadmin"))
    throw new Error("Owner (super admin) access only");
}

/**
 * Every integration credential the platform stores. Values never leave the
 * server; the UI only sees whether each one is set. The list is the source
 * of truth for the rotation flow, so a new integration must be added here
 * (and to is_secret_setting_key() in a migration).
 */
export const INTEGRATION_SECRETS: {
  key: string;
  label: string;
  integration: string;
  sensitive: boolean;
}[] = [
  {
    key: "twilio.account_sid",
    label: "Twilio Account SID",
    integration: "Twilio",
    sensitive: false,
  },
  { key: "twilio.auth_token", label: "Twilio Auth Token", integration: "Twilio", sensitive: true },
  {
    key: "twilio.from_number",
    label: "Twilio sending number",
    integration: "Twilio",
    sensitive: false,
  },
  {
    key: "twilio.public_webhook_secret",
    label: "Twilio webhook secret",
    integration: "Twilio",
    sensitive: true,
  },
  { key: "resend.api_key", label: "Resend API key", integration: "Resend", sensitive: true },
  {
    key: "resend.from_address",
    label: "Resend from address",
    integration: "Resend",
    sensitive: false,
  },
  {
    key: "stripe.publishable_key",
    label: "Stripe publishable key",
    integration: "Stripe",
    sensitive: false,
  },
  { key: "stripe.secret_key", label: "Stripe secret key", integration: "Stripe", sensitive: true },
  {
    key: "stripe.webhook_secret",
    label: "Stripe webhook signing secret",
    integration: "Stripe",
    sensitive: true,
  },
  {
    key: "llm.api_key",
    label: "AI assistant API key",
    integration: "AI assistant",
    sensitive: true,
  },
  {
    key: "pco.app_id",
    label: "Planning Center Application ID",
    integration: "Planning Center migration",
    sensitive: false,
  },
  {
    key: "pco.secret",
    label: "Planning Center secret",
    integration: "Planning Center migration",
    sensitive: true,
  },
  {
    key: "push.vapid_private_key",
    label: "Push (VAPID) private key",
    integration: "Church app push",
    sensitive: true,
  },
  {
    key: "app.vapid_public_key",
    label: "Push (VAPID) public key",
    integration: "Church app push",
    sensitive: false,
  },
];

export const OWNERSHIP_KEYS = {
  rotatedAt: "ownership.secrets_rotated_at",
  handedOverAt: "ownership.handed_over_at",
} as const;

/** Version stamp, scheduler health and which secrets are set: the health panel. */
export const getInstanceHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const isAdmin = (roles ?? []).some((r) => r.role === "admin" || r.role === "superadmin");
    if (!isAdmin) throw new Error("Forbidden");
    const keys = [
      ...INTEGRATION_SECRETS.map((s) => s.key),
      LAST_RUN_KEY,
      OWNERSHIP_KEYS.rotatedAt,
      OWNERSHIP_KEYS.handedOverAt,
    ];
    const { data } = await supabaseAdmin.from("app_settings").select("key, value").in("key", keys);
    const map: Record<string, string> = {};
    for (const r of data ?? []) map[r.key] = (r.value ?? "").trim();
    const [{ count: deadJobs }, { count: pendingJobs }] = await Promise.all([
      supabaseAdmin
        .from("scheduled_jobs")
        .select("id", { count: "exact", head: true })
        .eq("status", "dead"),
      supabaseAdmin
        .from("scheduled_jobs")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ]);
    return {
      version: versionStamp(),
      schedulerLastRunAt: map[LAST_RUN_KEY] || null,
      deadJobs: deadJobs ?? 0,
      pendingJobs: pendingJobs ?? 0,
      secretsRotatedAt: map[OWNERSHIP_KEYS.rotatedAt] || null,
      handedOverAt: map[OWNERSHIP_KEYS.handedOverAt] || null,
      secrets: INTEGRATION_SECRETS.map((s) => ({ ...s, configured: Boolean(map[s.key]) })),
    };
  });

/**
 * Owner-only: clear the selected credentials so they must be re-entered.
 * Used at every handoff, because a database dump contains these values.
 * Push keys are regenerated rather than cleared (a new VAPID pair), which
 * invalidates every device's subscription; people re-enable push on next open.
 */
export const rotateIntegrationSecrets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        keys: z.array(z.string().max(80)).max(50),
        regeneratePush: z.boolean().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context.userId);
    if (data.keys.length === 0 && !data.regeneratePush) throw new Error("Nothing selected");
    const known = new Set(INTEGRATION_SECRETS.map((s) => s.key));
    const keys = data.keys.filter(
      (k) => known.has(k) && !k.startsWith("push.") && k !== "app.vapid_public_key",
    );
    let cleared = 0;
    if (keys.length) {
      const { error } = await supabaseAdmin.from("app_settings").delete().in("key", keys);
      if (error) throw new Error(error.message);
      cleared = keys.length;
    }
    let pushRotated = false;
    let subscriptionsDropped = 0;
    if (data.regeneratePush) {
      // Lazy import keeps `web-push` (Node-only) out of the client bundle.
      const pair = (await import("./push.server")).generateVapidKeypair();
      const now = new Date().toISOString();
      const { error } = await supabaseAdmin.from("app_settings").upsert([
        {
          key: "push.vapid_private_key",
          value: pair.privateKey,
          updated_by: context.userId,
          updated_at: now,
        },
        {
          key: "app.vapid_public_key",
          value: pair.publicKey,
          updated_by: context.userId,
          updated_at: now,
        },
      ]);
      if (error) throw new Error(error.message);
      const { count } = await supabaseAdmin
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true });
      await supabaseAdmin.from("push_subscriptions").delete().not("id", "is", null);
      subscriptionsDropped = count ?? 0;
      pushRotated = true;
    }
    await supabaseAdmin.from("app_settings").upsert({
      key: OWNERSHIP_KEYS.rotatedAt,
      value: new Date().toISOString(),
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    return { cleared, pushRotated, subscriptionsDropped };
  });

/** Owner-only: record that the instance was handed to the church (for the checklist). */
export const markHandedOver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperadmin(context.userId);
    const now = new Date().toISOString();
    await supabaseAdmin.from("app_settings").upsert({
      key: OWNERSHIP_KEYS.handedOverAt,
      value: now,
      updated_by: context.userId,
      updated_at: now,
    });
    return { handedOverAt: now };
  });

/**
 * Claim the first owner role, proving you are the installer (SEC-05).
 *
 * The claim used to be a direct database call open to any signed-in account,
 * so whoever found a brand-new site first could own the church's data. Now the
 * caller must present OWNER_CLAIM_CODE, which only the installer set in the
 * host's environment, and the grant runs with the service-role key. The
 * database function the browser used to call is no longer reachable from it.
 */
export const claimOwnerAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ code: z.string().max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    const { createHash, timingSafeEqual } = await import("node:crypto");
    // Hash both sides so the comparison is constant-time whatever the lengths.
    const digest = (s: string) => createHash("sha256").update(s).digest();
    const check = checkOwnerClaimCode(process.env.OWNER_CLAIM_CODE, data.code, (a, b) =>
      timingSafeEqual(digest(a), digest(b)),
    );
    if (!check.ok) return { ok: false as const, message: OWNER_CLAIM_MESSAGES[check.reason] };

    const { error } = await supabaseAdmin.rpc("claim_owner_access_for", {
      _user_id: context.userId,
    });
    if (error) {
      return {
        ok: false as const,
        message: error.message.includes("already been claimed")
          ? "This site already has an owner. Ask them to grant you an admin role."
          : "Could not claim owner access. Please try again.",
      };
    }
    return { ok: true as const };
  });
