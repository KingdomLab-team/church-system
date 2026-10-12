// Server-only Web Push helpers. The VAPID keypair lives in app_settings
// (`app.vapid_public_key` is public; `push.vapid_private_key` is a secret
// behind is_secret_setting_key()). Sending goes through the `web-push`
// package — the one new runtime dependency in the church-app build.

import webpush from "web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import {
  buildPushPayload,
  canSendPush,
  shouldPruneSubscription,
  VAPID_PRIVATE_KEY_SETTING,
  VAPID_PUBLIC_KEY_SETTING,
  type PushCategory,
  type PushPayloadInput,
  type PushPrefsRow,
} from "@/lib/push";

export { VAPID_PRIVATE_KEY_SETTING, VAPID_PUBLIC_KEY_SETTING };

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** `mailto:` contact required by the push services. */
  subject: string;
  churchName: string;
}

export async function getVapidConfig(): Promise<VapidConfig | null> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", [
      VAPID_PUBLIC_KEY_SETTING,
      VAPID_PRIVATE_KEY_SETTING,
      "church.email",
      "church.name",
    ]);
  const cfg: Record<string, string> = {};
  for (const r of data ?? []) cfg[r.key] = (r.value ?? "").trim();
  const publicKey = cfg[VAPID_PUBLIC_KEY_SETTING];
  const privateKey = cfg[VAPID_PRIVATE_KEY_SETTING];
  if (!publicKey || !privateKey) return null;
  const email = cfg["church.email"] || "office@example.org";
  return {
    publicKey,
    privateKey,
    subject: `mailto:${email}`,
    churchName: cfg["church.name"] || DEFAULT_CHURCH_NAME,
  };
}

/** Generate a fresh VAPID keypair (the admin button calls this). */
export function generateVapidKeypair(): { publicKey: string; privateKey: string } {
  return webpush.generateVAPIDKeys();
}

export interface SendPushInput extends PushPayloadInput {
  /** Recipients (profile ids). Preferences are honored per person. */
  userIds: string[];
  category: PushCategory;
  /** Test sends bypass preferences so a person can verify their device. */
  ignorePreferences?: boolean;
}

export interface SendPushResult {
  sent: number;
  failed: number;
  pruned: number;
  skipped: number;
  /** False when VAPID keys are not configured yet. */
  configured: boolean;
}

/**
 * Fan a notification out to every subscription of the given people, honoring
 * their per-category push preferences, and prune subscriptions the push
 * service reports as gone (404/410).
 */
export async function sendPushToUsers(input: SendPushInput): Promise<SendPushResult> {
  const result: SendPushResult = { sent: 0, failed: 0, pruned: 0, skipped: 0, configured: true };
  const userIds = Array.from(new Set(input.userIds.filter(Boolean)));
  if (userIds.length === 0) return result;

  const vapid = await getVapidConfig();
  if (!vapid) return { ...result, configured: false };

  const [{ data: prefs }, { data: subs }] = await Promise.all([
    supabaseAdmin.from("communication_preferences").select("*").in("user_id", userIds),
    supabaseAdmin
      .from("push_subscriptions")
      .select("id, person_id, endpoint, p256dh, auth")
      .in("person_id", userIds),
  ]);
  const prefsByUser = new Map<string, PushPrefsRow>();
  for (const p of prefs ?? []) prefsByUser.set(p.user_id, p as PushPrefsRow);

  const payload = JSON.stringify(buildPushPayload(input));
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const pruneIds: string[] = [];
  for (const sub of subs ?? []) {
    if (
      !input.ignorePreferences &&
      !canSendPush(prefsByUser.get(sub.person_id) ?? null, input.category)
    ) {
      result.skipped++;
      continue;
    }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 60 * 60 * 24, urgency: "normal" },
      );
      result.sent++;
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode;
      if (shouldPruneSubscription(status)) {
        pruneIds.push(sub.id);
        result.pruned++;
      } else {
        result.failed++;
      }
    }
  }
  if (pruneIds.length) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", pruneIds);
  }
  return result;
}
