// Scheduler: pure decisions shared by the worker route, the admin panel and
// the tests. Nothing here touches the database.

import { resolveTimeZone, zonedDayKey, zonedParts, zonedTimeToUtc } from "@/lib/timezone";

export const JOB_KINDS = [
  "announcement.push",
  "serve.reminder",
  "workflow.notify",
  "background_check.expiring",
  "service.assignment_reminder",
  "registration.waitlist",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export const JOB_KIND_LABELS: Record<JobKind, string> = {
  "announcement.push": "Announcement push",
  "serve.reminder": "Serve reminders",
  "workflow.notify": "Workflow reminders",
  "background_check.expiring": "Background check expiry reminders",
  "service.assignment_reminder": "Worship team reminders",
  "registration.waitlist": "Event waitlist promotions",
};

export type JobStatus = "pending" | "running" | "succeeded" | "failed" | "dead";

/** Flat JSON so payloads and results serialize through server functions. */
export type JobData = Record<string, string | number | boolean | null>;

export interface ScheduledJob {
  id: string;
  kind: JobKind;
  run_at: string;
  payload: JobData;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  last_result: JobData | null;
  locked_at: string | null;
  locked_by: string | null;
  dedupe_key: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Exponential backoff with a cap: 1m, 2m, 4m, 8m, 16m, then 30m. */
export function backoffSeconds(attempts: number): number {
  const n = Math.max(1, attempts);
  return Math.min(60 * 2 ** (n - 1), 1800);
}

export type RetryDecision = { status: "pending"; runAt: Date } | { status: "dead" };

/** After a failure: retry later, or give up once attempts are exhausted. */
export function retryDecision(
  job: Pick<ScheduledJob, "attempts" | "max_attempts">,
  now: Date,
  isPermanent = false,
): RetryDecision {
  if (isPermanent || job.attempts >= job.max_attempts) return { status: "dead" };
  return {
    status: "pending",
    runAt: new Date(now.getTime() + backoffSeconds(job.attempts) * 1000),
  };
}

/** A job left 'running' this long belongs to a crashed worker. */
export const STALE_LOCK_MINUTES = 10;

export function isStaleLock(lockedAt: string | null, now: Date): boolean {
  if (!lockedAt) return false;
  return now.getTime() - new Date(lockedAt).getTime() > STALE_LOCK_MINUTES * 60_000;
}

/** Idempotency keys for each kind. */
export function dedupeKey(kind: "announcement.push", announcementId: string): string;
export function dedupeKey(
  kind:
    | "serve.reminder"
    | "workflow.notify"
    | "background_check.expiring"
    | "service.assignment_reminder"
    | "registration.waitlist",
  day: string,
): string;
export function dedupeKey(kind: JobKind, id: string): string {
  return `${kind}:${id}`;
}

/**
 * YYYY-MM-DD for the daily recurring keys, in the CHURCH's timezone. One job
 * per church day: a West Coast church's Monday starts at 08:00 UTC, not at
 * midnight UTC, and the dedupe key has to agree with the run time or the
 * worker would queue the same reminder twice around midnight.
 */
export function dayKey(d: Date, timeZone: string = DEFAULT_JOB_TIMEZONE): string {
  return zonedDayKey(d, timeZone);
}

/**
 * Daily recurring jobs run once per church day at `hourLocal` in the church's
 * own timezone — so a West Coast church gets 9am reminders at 9am Pacific, not
 * at 6am. If that time has already passed today the job is due now (so a church
 * that sets up the cron in the afternoon still gets today's reminders).
 *
 * This is the single chokepoint where a local hour becomes an instant. Both the
 * DST transitions are handled by `zonedTimeToUtc`; see timezone.test.ts.
 */
export function dailyRunAt(
  now: Date,
  hourLocal: number,
  timeZone: string = DEFAULT_JOB_TIMEZONE,
): Date {
  const tz = resolveTimeZone(timeZone);
  const today = zonedParts(now, tz);
  const at = zonedTimeToUtc(
    { year: today.year, month: today.month, day: today.day, hour: hourLocal, minute: 0 },
    tz,
  );
  return at.getTime() <= now.getTime() ? now : at;
}

/**
 * Zone used when a caller has not loaded the church's setting yet. Mirrors
 * `DEFAULT_TIMEZONE` in `src/lib/timezone.ts`; the worker always passes the
 * resolved `church.timezone` value.
 */
export const DEFAULT_JOB_TIMEZONE = "America/New_York";

/**
 * Recurring jobs the worker makes sure exist for today. Hours are CHURCH-LOCAL
 * (see `dailyRunAt`): mid-morning, when a volunteer will actually read the
 * notification.
 */
export const RECURRING_JOBS: {
  kind:
    | "serve.reminder"
    | "workflow.notify"
    | "background_check.expiring"
    | "service.assignment_reminder"
    | "registration.waitlist";
  hourLocal: number;
}[] = [
  { kind: "serve.reminder", hourLocal: 9 },
  { kind: "workflow.notify", hourLocal: 8 },
  { kind: "background_check.expiring", hourLocal: 8 },
  // Worship teams rehearse midweek, so the nudge goes out mid-morning with the
  // rest. Reuses the `serve` push category and the existing preference checks.
  { kind: "service.assignment_reminder", hourLocal: 9 },
  // Sweeps abandoned checkout holds and promotes whoever the freed places
  // reach. Runs early: somebody who got a place should hear about it before
  // the day gets going.
  { kind: "registration.waitlist", hourLocal: 7 },
];

/** Volunteer slots starting in this window get "tomorrow" reminders. */
export function serveReminderWindow(now: Date): { from: Date; to: Date } {
  return { from: now, to: new Date(now.getTime() + 36 * 3_600_000) };
}

/**
 * How far ahead a worship-team member is chased.
 *
 * Two different nudges, because they answer different questions:
 *   * an UNANSWERED invitation is chased a week out, while the scheduler still
 *     has time to find somebody else;
 *   * an ACCEPTED slot gets a plain "you are on this Sunday" the day before.
 */
export const ASSIGNMENT_REPLY_CHASE_DAYS = 7;
export const ASSIGNMENT_DAY_BEFORE_DAYS = 1;

export function assignmentReminderWindow(
  today: string,
  days: number,
): { from: string; to: string } {
  const base = new Date(`${today}T00:00:00Z`);
  const to = new Date(base.getTime() + days * 86_400_000);
  return { from: today, to: to.toISOString().slice(0, 10) };
}

/** Sort for the admin panel: running, then due soonest, then most recent. */
export function sortJobsForPanel(jobs: ScheduledJob[]): ScheduledJob[] {
  const rank: Record<JobStatus, number> = {
    running: 0,
    pending: 1,
    failed: 2,
    dead: 3,
    succeeded: 4,
  };
  return [...jobs].sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    if (a.status === "pending" || a.status === "running") return a.run_at.localeCompare(b.run_at);
    return b.updated_at.localeCompare(a.updated_at);
  });
}

/** Is the scheduler healthy? True when a worker ran within the expected interval. */
export function schedulerIsHealthy(
  lastRunAt: string | null,
  now: Date,
  expectedIntervalMinutes = CRON_EXPECTED_INTERVAL_MINUTES,
): boolean {
  if (!lastRunAt) return false;
  return now.getTime() - new Date(lastRunAt).getTime() <= expectedIntervalMinutes * 60_000;
}

/**
 * How long the cron may stay silent before the product says something is wrong.
 *
 * The shipped schedule is DAILY (see vercel.json), because Vercel's Hobby plan
 * — which is what a small church is on — refuses any cron that runs more than
 * once a day and fails the whole deployment if it finds one. So the default
 * grace period is a day plus two hours: long enough that a daily cron running
 * a little late is not an alarm, short enough that a dead cron is noticed the
 * next day rather than never.
 *
 * A church on Vercel Pro, or self-hosting, can run the worker as often as they
 * like (see docs/ONBOARDING.md step 5d); a more frequent cron simply keeps this
 * check comfortably green.
 */
export const CRON_EXPECTED_INTERVAL_MINUTES = 26 * 60;

/**
 * The cron schedule this repository ships with, as a standard 5-field cron
 * expression in UTC. Kept here as well as in vercel.json so a test can assert
 * the two agree and that the schedule stays within the Hobby plan's limit —
 * getting that wrong does not degrade the product, it stops the site deploying
 * at all.
 */
export const SHIPPED_CRON_SCHEDULE = "0 17 * * *";

export type CronHealth = {
  status: "ok" | "late" | "never";
  /** Plain language for a church staff member, not for a developer. */
  message: string;
};

/**
 * Has the automatic cron called in? Kept separate from `schedulerIsHealthy`,
 * which also counts the admin "Run now" button: a church clicking Run now every
 * Sunday would otherwise look healthy while the automation was dead.
 */
export function cronHealth(
  lastCronAt: string | null,
  now: Date,
  expectedIntervalMinutes = CRON_EXPECTED_INTERVAL_MINUTES,
): CronHealth {
  if (!lastCronAt) {
    return {
      status: "never",
      message:
        "The automatic scheduler has never called in. Scheduled announcements, serve reminders and expiry warnings will not send until it does. On Vercel this is set up automatically on the next deploy — it may take until tomorrow to run for the first time. Self-hosted, add the cron job from the onboarding guide (step 5d).",
    };
  }
  const ageMs = now.getTime() - new Date(lastCronAt).getTime();
  if (!Number.isFinite(ageMs)) {
    return { status: "never", message: "The last automatic run could not be read." };
  }
  if (ageMs <= expectedIntervalMinutes * 60_000) {
    return { status: "ok", message: "The automatic scheduler is calling in on time." };
  }
  const hours = Math.floor(ageMs / 3_600_000);
  const age = hours >= 24 ? `${Math.floor(hours / 24)} day(s)` : `${Math.max(1, hours)} hour(s)`;
  return {
    status: "late",
    message: `The automatic scheduler has not called in for ${age}. Scheduled announcements, serve reminders and expiry warnings are not sending. Check the cron job (Vercel → Settings → Cron Jobs, or your own cron) and use Run now in the meantime.`,
  };
}
