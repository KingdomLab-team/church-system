import { describe, expect, it } from "vitest";
import {
  buildDiagnostics,
  overallStatus,
  summaryLine,
  type DiagnosticFacts,
  type DiagnosticItem,
} from "./diagnostics";

const now = new Date("2026-06-01T12:00:00Z");

function facts(over: Partial<DiagnosticFacts> = {}): DiagnosticFacts {
  return {
    version: { templateVersion: "1.1.0", commit: "abcdef1234567", builtAt: "" },
    timezone: "America/New_York",
    scheduler: {
      lastRunAt: "2026-06-01T11:30:00Z",
      lastCronAt: "2026-06-01T11:30:00Z",
      pending: 2,
      failed: 0,
      dead: 0,
      cronSecretConfigured: true,
      onVercel: true,
    },
    integrations: [
      {
        id: "resend",
        label: "Resend (email)",
        configured: true,
        lastOutcome: "ok",
        lastAt: "2026-06-01T10:00:00Z",
        lastError: null,
        powers: "Sends receipts, invitations and password resets.",
        where: "Settings → Integrations",
      },
    ],
    email: {
      worker: {
        present: true,
        active: true,
        schedule: "* * * * *",
        url: "https://grace.example.org/api/email/queue/process",
      },
      siteUrl: "https://grace.example.org",
      queues: [
        { name: "transactional_emails", depth: 1 },
        { name: "transactional_emails_dlq", depth: 0 },
      ],
      recentFailures: 0,
      suppressed: 3,
    },
    push: { vapidConfigured: true, subscriptions: 12 },
    storage: { reachable: true, buckets: ["site-assets"], error: null },
    migrations: { applied: 87, expected: 87 },
    ...over,
  };
}

function item(items: DiagnosticItem[], id: string): DiagnosticItem {
  const found = items.find((i) => i.id === id);
  if (!found) throw new Error(`no diagnostic ${id}`);
  return found;
}

describe("buildDiagnostics", () => {
  it("is all green on a healthy install", () => {
    const items = buildDiagnostics(facts(), now);
    expect(items.every((i) => i.status === "ok")).toBe(true);
    expect(overallStatus(items)).toBe("ok");
    expect(summaryLine(items)).toBe("Everything checked out.");
  });

  it("gives every item something to do about it", () => {
    for (const i of buildDiagnostics(facts(), now)) {
      expect(i.advice.length).toBeGreaterThan(20);
      expect(i.label.length).toBeGreaterThan(0);
    }
  });

  it("calls a silent cron an error, not a warning", () => {
    const items = buildDiagnostics(
      facts({
        scheduler: { ...facts().scheduler, lastCronAt: "2026-05-30T12:00:00Z" },
      }),
      now,
    );
    expect(item(items, "cron").status).toBe("error");
    expect(item(items, "cron").advice).toMatch(/not calling in|has not called in/);
    expect(overallStatus(items)).toBe("error");
  });

  it("warns, rather than errors, when the cron has simply never run yet", () => {
    const items = buildDiagnostics(
      facts({ scheduler: { ...facts().scheduler, lastCronAt: null } }),
      now,
    );
    expect(item(items, "cron").status).toBe("warn");
  });

  it("hides the cron-secret row off Vercel, where it means nothing", () => {
    const on = buildDiagnostics(facts(), now);
    const off = buildDiagnostics(
      facts({ scheduler: { ...facts().scheduler, onVercel: false } }),
      now,
    );
    expect(on.some((i) => i.id === "cron-secret")).toBe(true);
    expect(off.some((i) => i.id === "cron-secret")).toBe(false);
  });

  it("flags a job the scheduler has given up on", () => {
    const items = buildDiagnostics(
      facts({ scheduler: { ...facts().scheduler, failed: 1, dead: 2 } }),
      now,
    );
    expect(item(items, "scheduler-queue").status).toBe("error");
    expect(item(items, "scheduler-queue").value).toContain("2 given up");
  });

  it("separates 'not configured' from 'configured but failing'", () => {
    const missing = buildDiagnostics(
      facts({ integrations: [{ ...facts().integrations[0], configured: false }] }),
      now,
    );
    expect(item(missing, "integration-resend").status).toBe("warn");
    expect(item(missing, "integration-resend").value).toBe("not configured");

    const failing = buildDiagnostics(
      facts({
        integrations: [
          { ...facts().integrations[0], lastOutcome: "failed", lastError: "domain not verified" },
        ],
      }),
      now,
    );
    expect(item(failing, "integration-resend").status).toBe("error");
    expect(item(failing, "integration-resend").advice).toContain("domain not verified");
  });

  it("reports an unreadable email queue as unknown, never as ok", () => {
    const items = buildDiagnostics(facts({ email: { ...facts().email, queues: null } }), now);
    expect(item(items, "email-queue").status).toBe("unknown");
    expect(overallStatus(items)).toBe("unknown");
  });

  it("makes a missing email worker an error with the SQL step named", () => {
    const items = buildDiagnostics(
      facts({ email: { ...facts().email, worker: { present: false } } }),
      now,
    );
    const w = item(items, "email-worker");
    expect(w.status).toBe("error");
    expect(w.advice).toContain("step 5c");
  });

  it("warns when the email worker posts to a different domain than this deploy", () => {
    const items = buildDiagnostics(
      facts({
        email: {
          ...facts().email,
          worker: {
            present: true,
            active: true,
            schedule: "* * * * *",
            url: "https://old-name.vercel.app/api/email/queue/process",
          },
        },
      }),
      now,
    );
    expect(item(items, "email-worker").status).toBe("warn");
  });

  it("does not guess about the email worker when pg_cron cannot be read", () => {
    const items = buildDiagnostics(facts({ email: { ...facts().email, worker: null } }), now);
    expect(item(items, "email-worker").status).toBe("unknown");
  });

  it("never puts a credential in the email worker row", () => {
    const items = buildDiagnostics(facts(), now);
    const w = item(items, "email-worker");
    expect(`${w.value} ${w.advice}`).not.toMatch(/Bearer|whsec_|sb_secret/);
  });

  it("treats undelivered mail as an error and a backlog as a warning", () => {
    const items = buildDiagnostics(
      facts({
        email: {
          ...facts().email,
          queues: [
            { name: "transactional_emails", depth: 400 },
            { name: "transactional_emails_dlq", depth: 3 },
          ],
        },
      }),
      now,
    );
    expect(item(items, "email-queue").status).toBe("warn");
    expect(item(items, "email-dlq").status).toBe("error");
  });

  it("says so when push is set up but nobody has subscribed", () => {
    const items = buildDiagnostics(
      facts({ push: { vapidConfigured: true, subscriptions: 0 } }),
      now,
    );
    expect(item(items, "push").status).toBe("warn");
    expect(item(items, "push").advice).toMatch(/allowed notifications/);
  });

  it("makes an un-migrated database an error with the fix attached", () => {
    const behind = buildDiagnostics(facts({ migrations: { applied: 80, expected: 87 } }), now);
    expect(item(behind, "migrations").status).toBe("error");
    expect(item(behind, "migrations").advice).toContain("UPDATING.md");

    const ahead = buildDiagnostics(facts({ migrations: { applied: 90, expected: 87 } }), now);
    expect(item(ahead, "migrations").status).toBe("warn");

    const unknown = buildDiagnostics(facts({ migrations: { applied: null, expected: 87 } }), now);
    expect(item(unknown, "migrations").status).toBe("unknown");
  });

  it("makes unreachable storage an error", () => {
    const items = buildDiagnostics(
      facts({ storage: { reachable: false, buckets: [], error: "project is paused" } }),
      now,
    );
    expect(item(items, "storage").status).toBe("error");
    expect(item(items, "storage").advice).toContain("project is paused");
  });
});

describe("summaryLine", () => {
  it("counts what needs attention", () => {
    const items = buildDiagnostics(
      facts({
        scheduler: { ...facts().scheduler, lastCronAt: null, dead: 1 },
        push: { vapidConfigured: false, subscriptions: 0 },
      }),
      now,
    );
    expect(summaryLine(items)).toMatch(/^1 thing\(s\) need attention, and 2 could be better\.$/);
  });
});
