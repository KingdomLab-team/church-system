// Scheduler worker: claims due jobs atomically and dispatches by kind.
// Called by /api/jobs/run (external cron with the service-role key) and by
// the admin "Run now" button. Every handler is idempotent: running a job
// twice sends nothing twice.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  RECURRING_JOBS,
  dailyRunAt,
  dayKey,
  dedupeKey,
  retryDecision,
  serveReminderWindow,
  type JobData,
  type JobKind,
  type ScheduledJob,
} from "@/lib/scheduler";
import { resolveTimeZone, TIMEZONE_SETTING_KEY } from "@/lib/timezone";
import { pushAnnouncementById } from "./announcements.functions";
import { sendBackgroundCheckReminders } from "./background-checks.functions";
import { runWorkflowNotifications } from "./workflows.functions";
import { sendPushToUsers } from "./push.server";
import { sendServiceAssignmentReminders } from "./services.server";
import { promoteWaitlists } from "./registrations.server";

export const LAST_RUN_KEY = "scheduler.last_run_at";
/**
 * When the AUTOMATIC cron last called in. Deliberately separate from
 * LAST_RUN_KEY, which also moves when an admin clicks "Run now": a church
 * clicking that button every Sunday would otherwise look healthy while the
 * automation was dead. The Scheduler panel and Diagnostics read this one.
 */
export const LAST_CRON_KEY = "scheduler.last_cron_at";
/** Setting key for the church's IANA timezone (Settings → Church Info). */
export const TIMEZONE_KEY = TIMEZONE_SETTING_KEY;

/** The church's timezone, or the default when it has not been set. */
export async function churchTimeZone(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", TIMEZONE_KEY)
    .maybeSingle();
  return resolveTimeZone(data?.value ?? null);
}

type JobResult = JobData;

/** Errors that will not get better by retrying (bad payload, missing record). */
class PermanentJobError extends Error {
  permanent = true as const;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------
async function handleAnnouncementPush(job: ScheduledJob): Promise<JobResult> {
  const id = typeof job.payload.announcement_id === "string" ? job.payload.announcement_id : null;
  if (!id) throw new PermanentJobError("payload.announcement_id missing");
  const r = await pushAnnouncementById(id, { requireLive: false });
  if (r.ok) return { pushed: true, sent: r.sent, failed: r.failed, people: r.people };
  if (r.reason === "not_found" || r.reason === "already_sent")
    return { pushed: false, reason: r.reason };
  if (r.reason === "not_configured")
    return { pushed: false, reason: "push not configured (no VAPID keys)" };
  throw new Error(`announcement push failed: ${r.reason}`);
}

async function handleServeReminder(): Promise<JobResult> {
  const { from, to } = serveReminderWindow(new Date());
  const { data: opps } = await supabaseAdmin
    .from("volunteer_opportunities")
    .select("id, title, starts_at, location")
    .eq("is_active", true)
    .gte("starts_at", from.toISOString())
    .lte("starts_at", to.toISOString());
  if (!opps || opps.length === 0) return { opportunities: 0, reminded: 0 };
  const { data: signups } = await supabaseAdmin
    .from("volunteer_signups")
    .select("id, opportunity_id, user_id")
    .in(
      "opportunity_id",
      opps.map((o) => o.id),
    )
    .is("reminder_sent_at", null)
    .not("user_id", "is", null);
  let reminded = 0;
  for (const o of opps) {
    const mine = (signups ?? []).filter((s) => s.opportunity_id === o.id);
    if (mine.length === 0) continue;
    const when = new Date(o.starts_at).toLocaleString("en-US", {
      weekday: "long",
      hour: "numeric",
      minute: "2-digit",
    });
    const r = await sendPushToUsers({
      userIds: mine.map((s) => s.user_id!).filter(Boolean),
      category: "serve",
      title: `Serving soon: ${o.title}`,
      body: `${when}${o.location ? ` · ${o.location}` : ""}. Thank you for serving!`,
      url: "/app/serve",
      tag: `serve-reminder-${o.id}`,
    });
    // Mark even when push is not configured or the person opted out: the
    // reminder window has been handled for this signup either way.
    await supabaseAdmin
      .from("volunteer_signups")
      .update({ reminder_sent_at: new Date().toISOString() })
      .in(
        "id",
        mine.map((s) => s.id),
      );
    reminded += r.sent;
  }
  return { opportunities: opps.length, signups: (signups ?? []).length, reminded };
}

async function handleWorkflowNotify(): Promise<JobResult> {
  return runWorkflowNotifications();
}

async function handleBackgroundCheckExpiring(): Promise<JobResult> {
  return sendBackgroundCheckReminders();
}

async function handleServiceAssignmentReminder(): Promise<JobResult> {
  return sendServiceAssignmentReminders();
}

async function handleRegistrationWaitlist(): Promise<JobResult> {
  return promoteWaitlists();
}

const HANDLERS: Record<JobKind, (job: ScheduledJob) => Promise<JobResult>> = {
  "announcement.push": handleAnnouncementPush,
  "serve.reminder": handleServeReminder,
  "workflow.notify": handleWorkflowNotify,
  "background_check.expiring": handleBackgroundCheckExpiring,
  "service.assignment_reminder": handleServiceAssignmentReminder,
  "registration.waitlist": handleRegistrationWaitlist,
};

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------
/**
 * Make sure today's recurring jobs exist (idempotent by dedupe_key). "Today"
 * and the run hour are both in the CHURCH's timezone, so a West Coast church
 * gets its 9am reminders at 9am Pacific.
 */
export async function ensureRecurringJobs(now = new Date(), timeZone?: string): Promise<number> {
  const tz = timeZone ?? (await churchTimeZone());
  let created = 0;
  for (const r of RECURRING_JOBS) {
    const key = dedupeKey(r.kind, dayKey(now, tz));
    const { data, error } = await supabaseAdmin
      .from("scheduled_jobs")
      .upsert(
        {
          kind: r.kind,
          run_at: dailyRunAt(now, r.hourLocal, tz).toISOString(),
          dedupe_key: key,
          payload: { day: dayKey(now, tz) },
        },
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      )
      .select("id");
    if (!error && data && data.length) created += data.length;
  }
  return created;
}

export interface RunSummary {
  claimed: number;
  succeeded: number;
  retried: number;
  dead: number;
  results: { id: string; kind: JobKind; status: string; error?: string }[];
}

export async function runDueJobs(
  opts: { limit?: number; worker?: string; fromCron?: boolean } = {},
): Promise<RunSummary> {
  const worker = opts.worker ?? `worker-${process.pid}`;
  const now = new Date();
  await ensureRecurringJobs(now);
  const stamps = [{ key: LAST_RUN_KEY, value: now.toISOString(), updated_at: now.toISOString() }];
  // Only an automatic call updates the cron heartbeat; "Run now" must not be
  // able to make a dead cron look alive.
  if (opts.fromCron) {
    stamps.push({ key: LAST_CRON_KEY, value: now.toISOString(), updated_at: now.toISOString() });
  }
  await supabaseAdmin.from("app_settings").upsert(stamps);

  const { data: claimed, error } = await supabaseAdmin.rpc("claim_scheduled_jobs", {
    _limit: opts.limit ?? 20,
    _worker: worker,
  });
  if (error) throw new Error(`claim failed: ${error.message}`);
  const summary: RunSummary = {
    claimed: claimed?.length ?? 0,
    succeeded: 0,
    retried: 0,
    dead: 0,
    results: [],
  };

  for (const raw of claimed ?? []) {
    const job = raw as unknown as ScheduledJob;
    const handler = HANDLERS[job.kind];
    try {
      if (!handler) throw new PermanentJobError(`unknown job kind ${job.kind}`);
      const result = await handler(job);
      await supabaseAdmin
        .from("scheduled_jobs")
        .update({
          status: "succeeded",
          completed_at: new Date().toISOString(),
          last_result: result,
          last_error: null,
          locked_at: null,
        })
        .eq("id", job.id);
      summary.succeeded++;
      summary.results.push({ id: job.id, kind: job.kind, status: "succeeded" });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const permanent = Boolean(e && typeof e === "object" && "permanent" in e);
      const decision = retryDecision(job, new Date(), permanent);
      await supabaseAdmin
        .from("scheduled_jobs")
        .update(
          decision.status === "dead"
            ? { status: "dead", last_error: message, locked_at: null }
            : {
                status: "pending",
                run_at: decision.runAt.toISOString(),
                last_error: message,
                locked_at: null,
              },
        )
        .eq("id", job.id);
      if (decision.status === "dead") summary.dead++;
      else summary.retried++;
      summary.results.push({ id: job.id, kind: job.kind, status: decision.status, error: message });
      console.error("scheduled job failed", {
        id: job.id,
        kind: job.kind,
        attempts: job.attempts,
        message,
      });
    }
  }
  return summary;
}
