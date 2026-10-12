// Self-service diagnostics.
//
// This module turns raw facts about a running install into a list a church's
// own tech person can read top to bottom — what is wrong, and what to do about
// it — because after handover there is nobody to email. Everything here is
// pure: the facts are gathered in `src/utils/diagnostics.functions.ts` and the
// classification is tested in diagnostics.test.ts.
//
// Rules for anything added here:
//   * every item says what to DO when it is wrong, in plain language;
//   * "unknown" is an honest answer and must never be dressed up as "ok";
//   * nothing that could carry a credential goes into a value or a message.

import { cronHealth } from "@/lib/scheduler";

export type DiagnosticStatus = "ok" | "warn" | "error" | "unknown";

export interface DiagnosticItem {
  id: string;
  /** Panel grouping; see `DIAGNOSTIC_GROUPS` for the render order. */
  group: DiagnosticGroup;
  label: string;
  /** The current reading, e.g. "Last run 9:05 AM" or "3 failed". */
  value: string;
  status: DiagnosticStatus;
  /** What to do about it. Shown whenever the status is not "ok". */
  advice: string;
}

export const DIAGNOSTIC_GROUPS = [
  "Deployment",
  "Scheduler",
  "Integrations",
  "Email",
  "Notifications",
  "Storage",
  "Database",
] as const;
export type DiagnosticGroup = (typeof DIAGNOSTIC_GROUPS)[number];

export interface IntegrationFact {
  id: string;
  label: string;
  configured: boolean;
  /** Outcome of the most recent recorded call, when the product records one. */
  lastOutcome: "ok" | "failed" | "none";
  lastAt: string | null;
  /** Provider error text, already trimmed of anything secret by the caller. */
  lastError: string | null;
  /** Plain-language line telling the church what this integration powers. */
  powers: string;
  /** Where to set it up. */
  where: string;
}

export interface DiagnosticFacts {
  version: { templateVersion: string; commit: string; builtAt: string };
  timezone: string;
  scheduler: {
    lastRunAt: string | null;
    lastCronAt: string | null;
    pending: number;
    failed: number;
    dead: number;
    cronSecretConfigured: boolean;
    /** True when the deploy is on Vercel, where the cron is automatic. */
    onVercel: boolean;
  };
  integrations: IntegrationFact[];
  email: {
    /**
     * The pg_cron job that drains the queues; null when pg_cron could not be
     * read. `url` is where the job posts (never the key it posts with).
     */
    worker: { present: boolean; active?: boolean; schedule?: string; url?: string } | null;
    /** PUBLIC_SITE_URL of this deploy, to spot a worker pointed at an old domain. */
    siteUrl: string | null;
    /** Depth per pgmq queue; null when the queues could not be read. */
    queues: { name: string; depth: number }[] | null;
    recentFailures: number;
    suppressed: number;
  };
  push: { vapidConfigured: boolean; subscriptions: number };
  storage: { reachable: boolean; buckets: string[]; error: string | null };
  migrations: { applied: number | null; expected: number };
}

function fmt(at: string | null): string {
  if (!at) return "never";
  const d = new Date(at);
  return Number.isFinite(d.getTime()) ? d.toLocaleString() : "unreadable";
}

const EMAIL_WORKER_FIX =
  "Press Set up now below: the site schedules the job itself. If that fails, run the `cron.schedule('process-email-queue', ...)` snippet from docs/ONBOARDING.md step 5c in the Supabase SQL Editor (or ask your AI assistant). Until then every sign-in, reset, and receipt email just waits in the queue.";

/**
 * The pg_cron job that drains the email queues. Missing or pointed at the wrong
 * domain is the most common reason "no email ever arrives", and nothing else
 * on the panel says so directly.
 */
function emailWorkerItem(
  worker: DiagnosticFacts["email"]["worker"],
  siteUrl: string | null,
): DiagnosticItem {
  const base = {
    id: "email-worker",
    group: "Email" as const,
    label: "Email worker (every minute)",
  };
  if (worker === null) {
    return {
      ...base,
      value: "could not be read",
      status: "unknown",
      advice:
        "The pg_cron schedule was not reachable, so it is unknown whether queued email is being sent. Check `select * from cron.job` in the Supabase SQL Editor.",
    };
  }
  if (!worker.present) {
    return { ...base, value: "not scheduled", status: "error", advice: EMAIL_WORKER_FIX };
  }
  if (worker.active === false) {
    return {
      ...base,
      value: "scheduled but paused",
      status: "error",
      advice: `The job exists but is inactive. ${EMAIL_WORKER_FIX}`,
    };
  }
  const origin = (siteUrl ?? "").replace(/\/$/, "");
  if (origin && worker.url && !worker.url.startsWith(`${origin}/`)) {
    return {
      ...base,
      value: `posting to ${worker.url}`,
      status: "warn",
      advice: `The worker posts to a different address than this site (${origin}). If you changed domains, re-run the step 5c snippet with the new domain; the old address may stop working.`,
    };
  }
  return {
    ...base,
    value: `scheduled (${worker.schedule ?? "* * * * *"})`,
    status: "ok",
    advice: "Queued email is drained once a minute. Nothing to do.",
  };
}

/**
 * Turn the gathered facts into the panel's rows. Order matters: the things most
 * likely to be silently broken come first.
 */
export function buildDiagnostics(facts: DiagnosticFacts, now: Date = new Date()): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];

  // --- Deployment ---------------------------------------------------------
  items.push({
    id: "version",
    group: "Deployment",
    label: "Template version",
    value: `${facts.version.templateVersion} · ${facts.version.commit.slice(0, 7)}${
      facts.version.builtAt ? ` · built ${fmt(facts.version.builtAt)}` : ""
    }`,
    status: facts.version.templateVersion === "0.0.0-dev" ? "unknown" : "ok",
    advice:
      "This is the release your site is running. Quote it if you ever ask for help, and see docs/UPDATING.md before taking a newer one.",
  });
  items.push({
    id: "timezone",
    group: "Deployment",
    label: "Church time zone",
    value: facts.timezone,
    status: "ok",
    advice:
      "Reminders, scheduled announcements and the check-in service day all follow this clock. Change it in Settings → Church Info.",
  });

  // --- Scheduler ----------------------------------------------------------
  const cron = cronHealth(facts.scheduler.lastCronAt, now);
  items.push({
    id: "cron",
    group: "Scheduler",
    label: "Automatic scheduler (cron)",
    value: `last automatic run ${fmt(facts.scheduler.lastCronAt)}`,
    status: cron.status === "ok" ? "ok" : cron.status === "late" ? "error" : "warn",
    advice: cron.message,
  });
  items.push({
    id: "scheduler-last-run",
    group: "Scheduler",
    label: "Worker last ran",
    value: fmt(facts.scheduler.lastRunAt),
    status: facts.scheduler.lastRunAt ? "ok" : "warn",
    advice:
      "Includes the Run now button in Settings → Scheduler. If this is never, nothing scheduled has ever been sent.",
  });
  items.push({
    id: "scheduler-queue",
    group: "Scheduler",
    label: "Queued / failed jobs",
    value: `${facts.scheduler.pending} queued · ${facts.scheduler.failed} failed · ${facts.scheduler.dead} given up`,
    status: facts.scheduler.dead > 0 ? "error" : facts.scheduler.failed > 0 ? "warn" : "ok",
    advice:
      "Open Settings → Scheduler to read the error on each one and press Retry. A job that has given up will never run on its own.",
  });
  if (facts.scheduler.onVercel) {
    items.push({
      id: "cron-secret",
      group: "Scheduler",
      label: "Cron secret",
      value: facts.scheduler.cronSecretConfigured ? "set" : "not set",
      status: facts.scheduler.cronSecretConfigured ? "ok" : "error",
      advice:
        "Add an environment variable named CRON_SECRET in your Vercel project (any long random string) and redeploy. Until it is set the scheduler endpoint rejects Vercel's cron, so reminders, scheduled announcements and queued email will not go out.",
    });
  }

  // --- Integrations -------------------------------------------------------
  for (const i of facts.integrations) {
    const status: DiagnosticStatus = !i.configured
      ? "warn"
      : i.lastOutcome === "failed"
        ? "error"
        : "ok";
    const value = !i.configured
      ? "not configured"
      : i.lastOutcome === "none"
        ? "configured · nothing sent yet"
        : `configured · last call ${i.lastOutcome === "ok" ? "succeeded" : "FAILED"} ${fmt(i.lastAt)}`;
    items.push({
      id: `integration-${i.id}`,
      group: "Integrations",
      label: i.label,
      value,
      status,
      advice:
        status === "error"
          ? `The last call failed${i.lastError ? `: ${i.lastError}` : ""}. Check the credentials in ${i.where}, then send a test.`
          : status === "warn"
            ? `${i.powers} Set it up in ${i.where}, or ignore this if your church does not use it.`
            : i.powers,
    });
  }

  // --- Email --------------------------------------------------------------
  items.push(emailWorkerItem(facts.email.worker, facts.email.siteUrl));
  if (facts.email.queues === null) {
    items.push({
      id: "email-queue",
      group: "Email",
      label: "Email queue",
      value: "could not be read",
      status: "unknown",
      advice:
        "The queue tables were not reachable. This is normal on a database restored without the queue extension; email will not send until it is back. See docs/BACKUPS.md.",
    });
  } else {
    const live = facts.email.queues.filter((q) => !q.name.endsWith("_dlq"));
    const dead = facts.email.queues.filter((q) => q.name.endsWith("_dlq"));
    const waiting = live.reduce((n, q) => n + q.depth, 0);
    const deadCount = dead.reduce((n, q) => n + q.depth, 0);
    items.push({
      id: "email-queue",
      group: "Email",
      label: "Email waiting to send",
      value: `${waiting} message(s)`,
      status: waiting > EMAIL_BACKLOG_WARN ? "warn" : "ok",
      advice:
        "Mail should drain within a minute or two. A backlog that does not shrink means the email worker has stopped — check the Resend credentials in Settings → Integrations.",
    });
    items.push({
      id: "email-dlq",
      group: "Email",
      label: "Email that could not be delivered",
      value: `${deadCount} message(s)`,
      status: deadCount > 0 ? "error" : "ok",
      advice:
        "These were given up on after repeated failures and nobody received them. The usual cause is an unverified sending domain in Resend.",
    });
  }
  items.push({
    id: "email-failures",
    group: "Email",
    label: "Recent send failures",
    value: `${facts.email.recentFailures} in the last 7 days`,
    status: facts.email.recentFailures > 0 ? "warn" : "ok",
    advice:
      "A handful of bounces is normal (wrong addresses). A steady stream means the sending domain or API key needs attention.",
  });
  items.push({
    id: "email-suppressed",
    group: "Email",
    label: "Suppressed addresses",
    value: `${facts.email.suppressed}`,
    status: "ok",
    advice:
      "Addresses that bounced or complained and are no longer emailed. This is normal and protects your sending reputation.",
  });

  // --- Notifications ------------------------------------------------------
  items.push({
    id: "push",
    group: "Notifications",
    label: "Push notifications",
    value: facts.push.vapidConfigured
      ? `${facts.push.subscriptions} device(s) subscribed`
      : "not set up",
    status: !facts.push.vapidConfigured ? "warn" : facts.push.subscriptions === 0 ? "warn" : "ok",
    advice: !facts.push.vapidConfigured
      ? "Generate the push keys in Settings → App → Push. Until then the church app can never send a notification."
      : facts.push.subscriptions === 0
        ? "Nobody has allowed notifications yet. Ask a staff member to install the church app and turn notifications on."
        : "Members receive announcements and serve reminders on their phones.",
  });

  // --- Storage ------------------------------------------------------------
  items.push({
    id: "storage",
    group: "Storage",
    label: "File storage",
    value: facts.storage.reachable
      ? `reachable · ${facts.storage.buckets.length} bucket(s)`
      : "unreachable",
    status: facts.storage.reachable ? "ok" : "error",
    advice: facts.storage.reachable
      ? "Logos, hero images and uploads live here."
      : `Supabase Storage did not answer${facts.storage.error ? `: ${facts.storage.error}` : ""}. Images and uploads will be broken until it does. Check the project is not paused at supabase.com.`,
  });

  // --- Database -----------------------------------------------------------
  const { applied, expected } = facts.migrations;
  items.push({
    id: "migrations",
    group: "Database",
    label: "Database updates applied",
    value:
      applied == null
        ? `unknown (this build expects ${expected})`
        : `${applied} applied · ${expected} expected by this build`,
    status:
      applied == null || expected === 0
        ? "unknown"
        : applied < expected
          ? "error"
          : applied > expected
            ? "warn"
            : "ok",
    advice:
      applied != null && expected > 0 && applied < expected
        ? "The website has been updated but the database has not. Some screens will error until the updates are applied — follow docs/UPDATING.md, step 'apply database migrations'."
        : applied != null && expected > 0 && applied > expected
          ? "The database is ahead of the website. This is usually harmless and means a newer version was deployed and then rolled back."
          : "The database could not report its update history. Run npm run db:verify locally, or see docs/DB_VERIFICATION.md.",
  });

  return items;
}

/** More than this waiting to send means the worker is probably stuck. */
export const EMAIL_BACKLOG_WARN = 25;

/** The worst status present, for the panel's one-line summary. */
export function overallStatus(items: DiagnosticItem[]): DiagnosticStatus {
  if (items.some((i) => i.status === "error")) return "error";
  if (items.some((i) => i.status === "warn")) return "warn";
  if (items.some((i) => i.status === "unknown")) return "unknown";
  return "ok";
}

/** One line a church can read without opening anything. */
export function summaryLine(items: DiagnosticItem[]): string {
  const bad = items.filter((i) => i.status === "error").length;
  const warn = items.filter((i) => i.status === "warn").length;
  if (bad > 0) {
    return `${bad} thing(s) need attention${warn > 0 ? `, and ${warn} could be better` : ""}.`;
  }
  if (warn > 0) return `Everything essential is working; ${warn} thing(s) could be better.`;
  return "Everything checked out.";
}
