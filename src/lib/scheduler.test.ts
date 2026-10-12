import { describe, expect, it } from "vitest";
import {
  backoffSeconds,
  cronHealth,
  dailyRunAt,
  dayKey,
  dedupeKey,
  isStaleLock,
  retryDecision,
  schedulerIsHealthy,
  serveReminderWindow,
  sortJobsForPanel,
  type ScheduledJob,
} from "./scheduler";

const now = new Date("2026-06-01T12:00:00Z");

function job(p: Partial<ScheduledJob>): ScheduledJob {
  return {
    id: "j",
    kind: "workflow.notify",
    run_at: "2026-06-01T12:00:00Z",
    payload: {},
    status: "pending",
    attempts: 0,
    max_attempts: 5,
    last_error: null,
    last_result: null,
    locked_at: null,
    locked_by: null,
    dedupe_key: null,
    completed_at: null,
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    ...p,
  };
}

describe("retry and backoff", () => {
  it("doubles from one minute and caps at 30", () => {
    expect(backoffSeconds(1)).toBe(60);
    expect(backoffSeconds(2)).toBe(120);
    expect(backoffSeconds(5)).toBe(960);
    expect(backoffSeconds(9)).toBe(1800);
    expect(backoffSeconds(0)).toBe(60);
  });
  it("retries with backoff until attempts are exhausted, then dies", () => {
    expect(retryDecision(job({ attempts: 1 }), now)).toEqual({
      status: "pending",
      runAt: new Date("2026-06-01T12:01:00Z"),
    });
    expect(retryDecision(job({ attempts: 3 }), now)).toEqual({
      status: "pending",
      runAt: new Date("2026-06-01T12:04:00Z"),
    });
    expect(retryDecision(job({ attempts: 5 }), now)).toEqual({ status: "dead" });
  });
  it("permanent failures die immediately", () => {
    expect(retryDecision(job({ attempts: 1 }), now, true)).toEqual({ status: "dead" });
  });
});

describe("locks and keys", () => {
  it("detects stale locks after ten minutes", () => {
    expect(isStaleLock(null, now)).toBe(false);
    expect(isStaleLock("2026-06-01T11:51:00Z", now)).toBe(false);
    expect(isStaleLock("2026-06-01T11:49:00Z", now)).toBe(true);
  });
  it("builds idempotency keys", () => {
    expect(dedupeKey("announcement.push", "abc")).toBe("announcement.push:abc");
    expect(dedupeKey("serve.reminder", dayKey(now))).toBe("serve.reminder:2026-06-01");
  });
});

describe("daily jobs", () => {
  it("run at the church-local hour, or immediately if the hour has passed", () => {
    // 12:00 UTC on 1 June is 08:00 in New York (EDT, UTC-4).
    expect(dailyRunAt(now, 14, "America/New_York").toISOString()).toBe("2026-06-01T18:00:00.000Z");
    expect(dailyRunAt(now, 9, "America/New_York").toISOString()).toBe("2026-06-01T13:00:00.000Z");
    // Already past 05:00 New York, so the job is due now.
    expect(dailyRunAt(now, 5, "America/New_York").toISOString()).toBe(now.toISOString());
  });
  it("gives a West Coast church its own morning, not the server's", () => {
    // The same 9am job lands three hours later in Los Angeles than in New York.
    expect(dailyRunAt(now, 9, "America/Los_Angeles").toISOString()).toBe(
      "2026-06-01T16:00:00.000Z",
    );
  });
  it("falls back to the default zone when none is given", () => {
    expect(dailyRunAt(now, 14).toISOString()).toBe(
      dailyRunAt(now, 14, "America/New_York").toISOString(),
    );
  });
  it("serve reminders look 36 hours ahead", () => {
    const w = serveReminderWindow(now);
    expect(w.from).toEqual(now);
    expect(w.to.toISOString()).toBe("2026-06-03T00:00:00.000Z");
  });
});

describe("panel", () => {
  it("sorts running first, then due soonest, then recent failures", () => {
    const out = sortJobsForPanel([
      job({ id: "done", status: "succeeded", updated_at: "2026-06-01T10:00:00Z" }),
      job({ id: "later", status: "pending", run_at: "2026-06-02T00:00:00Z" }),
      job({ id: "dead", status: "dead", updated_at: "2026-06-01T09:00:00Z" }),
      job({ id: "soon", status: "pending", run_at: "2026-06-01T13:00:00Z" }),
      job({ id: "run", status: "running" }),
    ]).map((j) => j.id);
    expect(out).toEqual(["run", "soon", "later", "dead", "done"]);
  });
  it("reports health from the last run", () => {
    expect(schedulerIsHealthy(null, now)).toBe(false);
    expect(schedulerIsHealthy("2026-06-01T11:50:00Z", now)).toBe(true);
    // The shipped cron is DAILY (Vercel's Hobby plan refuses anything more
    // frequent), so a full day between runs is healthy and two days is not.
    expect(schedulerIsHealthy("2026-05-31T13:00:00Z", now)).toBe(true);
    expect(schedulerIsHealthy("2026-05-30T12:00:00Z", now)).toBe(false);
    // …and an explicit interval still wins.
    expect(schedulerIsHealthy("2026-06-01T11:00:00Z", now, 15)).toBe(false);
  });
});

describe("cronHealth", () => {
  it("says so, in plain language, when the cron has never called in", () => {
    const h = cronHealth(null, now);
    expect(h.status).toBe("never");
    expect(h.message).toMatch(/never called in/);
  });
  it("is happy while the cron calls in within the grace period", () => {
    expect(cronHealth("2026-06-01T11:15:00Z", now).status).toBe("ok");
    // A daily cron that ran yesterday is working exactly as designed.
    expect(cronHealth("2026-05-31T13:00:00Z", now).status).toBe("ok");
  });
  it("warns, with the age, once the cron goes quiet for more than a day", () => {
    const h = cronHealth("2026-05-31T06:00:00Z", now);
    expect(h.status).toBe("late");
    expect(h.message).toMatch(/1 day/);
  });
  it("reports a multi-day outage in days", () => {
    expect(cronHealth("2026-05-29T12:00:00Z", now).message).toMatch(/3 day/);
  });
  it("still warns promptly when a church runs a more frequent cron", () => {
    // A church on Vercel Pro or self-hosting can pass its own expectation.
    expect(cronHealth("2026-06-01T06:00:00Z", now, 90).status).toBe("late");
  });
  it("treats an unreadable timestamp as never", () => {
    expect(cronHealth("not-a-date", now).status).toBe("never");
  });
});
