import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildDiagnostics,
  type DiagnosticFacts,
  type DiagnosticItem,
  type IntegrationFact,
} from "@/lib/diagnostics";
import { resolveTimeZone, TIMEZONE_SETTING_KEY } from "@/lib/timezone";
import { MIGRATION_COUNT, versionStamp } from "@/lib/version";
import { installEmailWorkerCron } from "./email-worker.server";
import { LAST_CRON_KEY, LAST_RUN_KEY } from "./scheduler.server";

// Admin → Settings → Diagnostics. Deliberately a server function and NOT a
// public endpoint like /api/version: the answers name which integrations exist
// and how much mail is stuck, which is nobody's business but the church's.
//
// Everything is read with the service-role client because several of the facts
// (the migration ledger, the email queues, the integration keys) are not
// readable from a browser session by design. Only booleans and counts come
// back — never a credential, and never a message body.

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: { role: string }) => r.role === "admin")) throw new Error("Forbidden");
}

/** Provider errors can be long; keep the panel readable and log-free. */
function shortError(e: string | null): string | null {
  if (!e) return null;
  const one = e.replace(/\s+/g, " ").trim();
  return one.length > 160 ? `${one.slice(0, 157)}…` : one;
}

function settingsMap(rows: { key: string; value: string | null }[] | null) {
  const map: Record<string, string> = {};
  for (const r of rows ?? []) map[r.key] = (r.value ?? "").trim();
  return map;
}

export interface DiagnosticsReport {
  items: DiagnosticItem[];
  generatedAt: string;
}

/**
 * Everything a church's own tech person needs to see, in one admin-only call.
 * Each probe is independent and failure-tolerant: one unreachable subsystem
 * reports itself as unknown rather than blanking the whole panel.
 */
export const getDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DiagnosticsReport> => {
    await assertAdmin(context.userId);
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();

    const [
      settingsRes,
      schedulerCountsRes,
      lastEmailRes,
      emailFailuresRes,
      suppressedRes,
      lastSmsRes,
      lastDonationRes,
      pushCountRes,
      queuesRes,
      workerRes,
      appliedRes,
      bucketsRes,
    ] = await Promise.allSettled([
      supabaseAdmin
        .from("app_settings")
        .select("key, value")
        .in("key", [
          LAST_RUN_KEY,
          LAST_CRON_KEY,
          TIMEZONE_SETTING_KEY,
          "twilio.account_sid",
          "twilio.auth_token",
          "twilio.from_number",
          "resend.api_key",
          "resend.from_address",
          "stripe.secret_key",
          "stripe.publishable_key",
          "stripe.webhook_secret",
          "youtube.channel_id",
          "llm.api_key",
          "app.vapid_public_key",
          "push.vapid_private_key",
        ]),
      supabaseAdmin.from("scheduled_jobs").select("status"),
      supabaseAdmin
        .from("email_send_log")
        .select("status, error_message, created_at")
        .order("created_at", { ascending: false })
        .limit(1),
      supabaseAdmin
        .from("email_send_log")
        .select("id", { count: "exact", head: true })
        .in("status", ["failed", "bounced", "dlq"])
        .gte("created_at", sevenDaysAgo),
      supabaseAdmin.from("suppressed_emails").select("email", { count: "exact", head: true }),
      supabaseAdmin
        .from("sms_messages")
        .select("status, error_message, created_at")
        .order("created_at", { ascending: false })
        .limit(1),
      supabaseAdmin
        .from("donations")
        .select("donated_at")
        .not("stripe_payment_intent_id", "is", null)
        .order("donated_at", { ascending: false })
        .limit(1),
      supabaseAdmin.from("push_subscriptions").select("id", { count: "exact", head: true }),
      supabaseAdmin.rpc("email_queue_depths"),
      supabaseAdmin.rpc("email_worker_cron_status"),
      supabaseAdmin.rpc("applied_migration_count"),
      supabaseAdmin.storage.listBuckets(),
    ]);

    const settings = settingsMap(
      settingsRes.status === "fulfilled"
        ? ((settingsRes.value.data ?? []) as { key: string; value: string | null }[])
        : null,
    );
    const has = (k: string) => Boolean(settings[k]);

    // --- scheduler counts ---------------------------------------------------
    const jobRows =
      schedulerCountsRes.status === "fulfilled"
        ? ((schedulerCountsRes.value.data ?? []) as { status: string }[])
        : [];
    const countJobs = (s: string) => jobRows.filter((j) => j.status === s).length;

    // --- integrations -------------------------------------------------------
    const lastEmail =
      lastEmailRes.status === "fulfilled"
        ? ((lastEmailRes.value.data ?? [])[0] as
            | { status: string; error_message: string | null; created_at: string }
            | undefined)
        : undefined;
    const lastSms =
      lastSmsRes.status === "fulfilled"
        ? ((lastSmsRes.value.data ?? [])[0] as
            | { status: string; error_message: string | null; created_at: string }
            | undefined)
        : undefined;
    const lastDonation =
      lastDonationRes.status === "fulfilled"
        ? ((lastDonationRes.value.data ?? [])[0] as { donated_at: string } | undefined)
        : undefined;

    const integrations: IntegrationFact[] = [
      {
        id: "resend",
        label: "Resend (email)",
        configured: has("resend.api_key") && has("resend.from_address"),
        lastOutcome: !lastEmail
          ? "none"
          : ["sent", "pending", "suppressed"].includes(lastEmail.status)
            ? "ok"
            : "failed",
        lastAt: lastEmail?.created_at ?? null,
        lastError: shortError(lastEmail?.error_message ?? null),
        powers: "Sends receipts, invitations, password resets and staff notifications.",
        where: "Settings → Integrations",
      },
      {
        id: "twilio",
        label: "Twilio (text messages)",
        configured:
          has("twilio.account_sid") && has("twilio.auth_token") && has("twilio.from_number"),
        lastOutcome: !lastSms ? "none" : lastSms.status === "sent" ? "ok" : "failed",
        lastAt: lastSms?.created_at ?? null,
        lastError: shortError(lastSms?.error_message ?? null),
        powers: "Sends SMS broadcasts and forwards calls to the office.",
        where: "Settings → Integrations",
      },
      {
        id: "stripe",
        label: "Stripe (online giving)",
        configured: has("stripe.secret_key") && has("stripe.publishable_key"),
        lastOutcome: lastDonation ? "ok" : "none",
        lastAt: lastDonation?.donated_at ?? null,
        lastError: null,
        powers: "Takes online gifts into the church's own Stripe account.",
        where: "Settings → Integrations",
      },
      {
        id: "stripe-webhook",
        label: "Stripe webhook signing secret",
        configured: has("stripe.webhook_secret"),
        lastOutcome: "none",
        lastAt: null,
        lastError: null,
        powers:
          "Without it, online gifts are taken by Stripe but never recorded here, so giving records and statements will be wrong.",
        where: "Settings → Integrations",
      },
      {
        id: "youtube",
        label: "YouTube (sermon sync)",
        configured: has("youtube.channel_id"),
        lastOutcome: "none",
        lastAt: null,
        lastError: null,
        powers: "Pulls sermons from the church's channel onto the website.",
        where: "Settings → Integrations",
      },
      {
        id: "llm",
        label: "AI assistant",
        configured: has("llm.api_key"),
        lastOutcome: "none",
        lastAt: null,
        lastError: null,
        powers: "Powers the assistant in the admin area. Entirely optional.",
        where: "Settings → Integrations",
      },
    ];

    // --- email queues -------------------------------------------------------
    const queues =
      queuesRes.status === "fulfilled" && !queuesRes.value.error
        ? ((queuesRes.value.data ?? []) as { queue_name: string; depth: number }[]).map((q) => ({
            name: q.queue_name,
            depth: Number(q.depth) || 0,
          }))
        : null;

    // Null (pg_cron unreadable) and { present: false } are different answers;
    // keep them apart so the panel can say "unknown" honestly.
    const worker =
      workerRes.status === "fulfilled" && !workerRes.value.error && workerRes.value.data
        ? (workerRes.value.data as unknown as DiagnosticFacts["email"]["worker"])
        : null;

    const applied =
      appliedRes.status === "fulfilled" && !appliedRes.value.error
        ? ((appliedRes.value.data as number | null) ?? null)
        : null;

    const buckets =
      bucketsRes.status === "fulfilled" && !bucketsRes.value.error
        ? (bucketsRes.value.data ?? []).map((b: { name: string }) => b.name)
        : null;
    const bucketError =
      bucketsRes.status === "rejected"
        ? String(bucketsRes.reason)
        : bucketsRes.status === "fulfilled" && bucketsRes.value.error
          ? bucketsRes.value.error.message
          : null;

    const count = (r: PromiseSettledResult<{ count: number | null }>): number =>
      r.status === "fulfilled" ? (r.value.count ?? 0) : 0;

    const stamp = versionStamp();
    const facts: DiagnosticFacts = {
      version: {
        templateVersion: stamp.template_version,
        commit: stamp.commit,
        builtAt: stamp.built_at,
      },
      timezone: resolveTimeZone(settings[TIMEZONE_SETTING_KEY]),
      scheduler: {
        lastRunAt: settings[LAST_RUN_KEY] || null,
        lastCronAt: settings[LAST_CRON_KEY] || null,
        pending: countJobs("pending") + countJobs("running"),
        failed: countJobs("failed"),
        dead: countJobs("dead"),
        cronSecretConfigured: Boolean((process.env.CRON_SECRET ?? "").trim()),
        onVercel: Boolean(process.env.VERCEL),
      },
      integrations,
      email: {
        worker,
        siteUrl: (process.env.PUBLIC_SITE_URL ?? "").trim() || null,
        queues,
        recentFailures: count(emailFailuresRes as PromiseSettledResult<{ count: number | null }>),
        suppressed: count(suppressedRes as PromiseSettledResult<{ count: number | null }>),
      },
      push: {
        vapidConfigured: has("app.vapid_public_key") && has("push.vapid_private_key"),
        subscriptions: count(pushCountRes as PromiseSettledResult<{ count: number | null }>),
      },
      storage: {
        reachable: buckets != null,
        buckets: buckets ?? [],
        error: shortError(bucketError),
      },
      migrations: { applied, expected: MIGRATION_COUNT },
    };

    return { items: buildDiagnostics(facts, now), generatedAt: now.toISOString() };
  });

/**
 * Schedule (or repair) the email-queue worker. Wired to the "Set up now"
 * button on the Diagnostics row and run once, best-effort, when the owner
 * claims the install. Admin only; the URL and key come from the server's own
 * environment, never from the caller.
 */
export const installEmailWorker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    return installEmailWorkerCron();
  });
