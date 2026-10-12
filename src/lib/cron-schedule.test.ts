import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRON_EXPECTED_INTERVAL_MINUTES, SHIPPED_CRON_SCHEDULE } from "./scheduler";

// Why this file exists.
//
// The first version of vercel.json shipped an HOURLY cron. Vercel's Hobby plan
// — which is exactly what a small church is on — refuses any cron that runs
// more than once a day, and it does not refuse it quietly: the whole deployment
// fails. A church would push a perfectly good change and their website would
// simply stop deploying, with an error about billing plans that has nothing to
// do with anything they did.
//
// So the schedule this repository ships is a fact worth asserting, not a
// detail. These tests read the real vercel.json.

const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
  crons?: { path: string; schedule: string }[];
};

/** Parse the minute and hour fields of a 5-field cron expression. */
function fields(schedule: string) {
  const [minute, hour, dayOfMonth, month, dayOfWeek] = schedule.trim().split(/\s+/);
  return { minute, hour, dayOfMonth, month, dayOfWeek };
}

/**
 * Would Vercel's Hobby plan accept this? It allows at most one run per day,
 * which means a single fixed minute AND a single fixed hour — anything with a
 * wildcard, a step, a list or a range in those two fields runs more often.
 */
function runsAtMostOncePerDay(schedule: string): boolean {
  const { minute, hour } = fields(schedule);
  const fixed = (f: string) => /^\d+$/.test(f);
  return fixed(minute) && fixed(hour);
}

describe("the cron schedule this repository ships", () => {
  it("declares exactly one cron, pointed at the worker", () => {
    expect(vercel.crons).toHaveLength(1);
    expect(vercel.crons?.[0].path).toBe("/api/jobs/run");
  });

  it("agrees with SHIPPED_CRON_SCHEDULE, so the health window matches reality", () => {
    expect(vercel.crons?.[0].schedule).toBe(SHIPPED_CRON_SCHEDULE);
  });

  it("runs at most once a day, so a Hobby-plan deployment does not fail", () => {
    // A church on the free plan must be able to deploy. An hourly schedule
    // fails the whole deployment, not just the cron.
    expect(runsAtMostOncePerDay(SHIPPED_CRON_SCHEDULE)).toBe(true);
    expect(runsAtMostOncePerDay(vercel.crons?.[0].schedule ?? "")).toBe(true);
  });

  it("rejects the schedules that would break a Hobby deployment", () => {
    // Guards the guard: these are the shapes that caused the original failure.
    expect(runsAtMostOncePerDay("0 * * * *")).toBe(false); // hourly
    expect(runsAtMostOncePerDay("*/5 * * * *")).toBe(false); // every 5 minutes
    expect(runsAtMostOncePerDay("0 */4 * * *")).toBe(false); // every 4 hours
    expect(runsAtMostOncePerDay("0 9,17 * * *")).toBe(false); // twice a day
    expect(runsAtMostOncePerDay("0 9-17 * * *")).toBe(false); // hourly in a range
    // …and accepts the ones that are fine.
    expect(runsAtMostOncePerDay("0 17 * * *")).toBe(true); // daily
    expect(runsAtMostOncePerDay("30 6 * * 1")).toBe(true); // weekly
  });

  it("runs late enough in the UTC day to catch every US church's morning jobs", () => {
    // Daily jobs become due at the church's own local hour (08:00/09:00), and
    // the worker sends everything already due when it runs. A single daily pass
    // therefore has to come after the latest US morning — 09:00 Pacific, which
    // is 16:00 UTC in summer and 17:00 UTC in winter.
    const { hour } = fields(SHIPPED_CRON_SCHEDULE);
    expect(Number(hour)).toBeGreaterThanOrEqual(17);
  });

  it("leaves a health window that a daily cron can actually satisfy", () => {
    // 24 hours between runs must not read as "the cron is broken".
    expect(CRON_EXPECTED_INTERVAL_MINUTES).toBeGreaterThan(24 * 60);
  });

  it("DECLARES THE CRON IN EXACTLY ONE PLACE PER DEPLOY PATH", () => {
    // A Git deploy reads vercel.json before the build; the post-build script
    // must then leave the build output alone, or the same schedule is declared
    // twice through two mechanisms with different rules about what a cron path
    // may point at. Vercel failed every deploy on this branch, after the build
    // completed, until the script learned to stand down inside Vercel.
    const script = readFileSync(`${process.cwd()}/scripts/add-vercel-crons.mjs`, "utf8");
    expect(script).toMatch(/process\.env\.VERCEL/);
  });
});
