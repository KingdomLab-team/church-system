import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { VAPID_PRIVATE_KEY_SETTING, VAPID_PUBLIC_KEY_SETTING } from "@/lib/push";

// `push.server` pulls in `web-push`, which is Node-only. Importing it lazily
// keeps it out of the client bundle, where its crypto dependencies throw on
// load and break hydration.
type PushServer = typeof import("@/utils/push.server");
const pushServer = () => import("@/utils/push.server");

async function getVapidConfig(...args: Parameters<PushServer["getVapidConfig"]>) {
  return (await pushServer()).getVapidConfig(...args);
}
async function generateVapidKeypair(...args: Parameters<PushServer["generateVapidKeypair"]>) {
  return (await pushServer()).generateVapidKeypair(...args);
}
async function sendPushToUsers(...args: Parameters<PushServer["sendPushToUsers"]>) {
  return (await pushServer()).sendPushToUsers(...args);
}

async function roles(userId: string): Promise<Set<string>> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return new Set((data ?? []).map((r) => r.role as string));
}

/** Admin → App → Push: whether keys exist and how many devices are subscribed. */
export const getPushStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const r = await roles(context.userId);
    if (!r.has("admin") && !r.has("leader")) return { ok: false as const, reason: "forbidden" };
    const [vapid, { count }] = await Promise.all([
      getVapidConfig(),
      supabaseAdmin.from("push_subscriptions").select("id", { count: "exact", head: true }),
    ]);
    return {
      ok: true as const,
      configured: Boolean(vapid),
      publicKey: vapid?.publicKey ?? "",
      subscriptions: count ?? 0,
    };
  });

const GenerateInput = z.object({ rotate: z.boolean().optional() });

/**
 * Owner-only: generate the VAPID keypair. Rotating an existing pair breaks
 * every current subscription (they are bound to the old public key), so a
 * second call must pass `rotate: true` and we clear the subscription table.
 */
export const generateVapidKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => GenerateInput.parse(i ?? {}))
  .handler(async ({ data, context }) => {
    const r = await roles(context.userId);
    if (!r.has("superadmin")) return { ok: false as const, reason: "forbidden" as const };
    const existing = await getVapidConfig();
    if (existing && !data.rotate) return { ok: false as const, reason: "exists" as const };

    const keys = await generateVapidKeypair();
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("app_settings").upsert(
      [
        {
          key: VAPID_PUBLIC_KEY_SETTING,
          value: keys.publicKey,
          updated_by: context.userId,
          updated_at: now,
        },
        {
          key: VAPID_PRIVATE_KEY_SETTING,
          value: keys.privateKey,
          updated_by: context.userId,
          updated_at: now,
        },
      ],
      { onConflict: "key" },
    );
    if (error) return { ok: false as const, reason: error.message };
    if (existing) {
      await supabaseAdmin.from("push_subscriptions").delete().not("id", "is", null);
    }
    return { ok: true as const, publicKey: keys.publicKey };
  });

/** The public key the browser needs to subscribe (anyone signed in may read it). */
export const getVapidPublicKey = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", VAPID_PUBLIC_KEY_SETTING)
    .maybeSingle();
  return { publicKey: (data?.value ?? "").trim() };
});

const SubscriptionInput = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(500), auth: z.string().min(5).max(200) }),
  user_agent: z.string().max(400).optional(),
});

/** Save (or refresh) the caller's own push subscription. */
export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SubscriptionInput.parse(i))
  .handler(async ({ data, context }) => {
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
      {
        person_id: context.userId,
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
        user_agent: data.user_agent ?? null,
        last_seen_at: now,
      },
      { onConflict: "endpoint" },
    );
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const };
  });

const RemoveInput = z.object({ endpoint: z.string().url().max(2000) });

/** Remove one of the caller's own subscriptions (never anyone else's). */
export const removePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => RemoveInput.parse(i))
  .handler(async ({ data, context }) => {
    await supabaseAdmin
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint)
      .eq("person_id", context.userId);
    return { ok: true as const };
  });

/** Send a test notification to the caller's own devices. */
export const sendTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const vapid = await getVapidConfig();
    if (!vapid) return { ok: false as const, reason: "not_configured" as const };
    const r = await sendPushToUsers({
      userIds: [context.userId],
      category: "announcements",
      ignorePreferences: true,
      title: `${vapid.churchName}`,
      body: "Notifications are working on this device.",
      url: "/app/preferences",
      tag: "test",
    });
    return { ok: true as const, ...r };
  });
