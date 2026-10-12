import { describe, expect, it } from "vitest";
import {
  allEligible,
  eligibleChildIds,
  generatePendingCode,
  isPendingExpired,
  isServiceDay,
  localDateKey,
  parseServiceDays,
  parseWindowMinutes,
  pendingExpiresAt,
  pendingQrUrl,
} from "./checkin-mobile";

describe("eligibleChildIds", () => {
  const children = [
    { id: "c1", household_id: "h1" },
    { id: "c2", household_id: "h1" },
    { id: "c3", household_id: "h2" },
    { id: "c4", household_id: null },
  ];
  it("includes children in the person's household", () => {
    expect(eligibleChildIds({ householdId: "h1", linkedChildIds: [], children })).toEqual([
      "c1",
      "c2",
    ]);
  });
  it("includes children linked through a confirmed parent link, even in another household", () => {
    expect(eligibleChildIds({ householdId: "h1", linkedChildIds: ["c3"], children })).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
    expect(eligibleChildIds({ householdId: null, linkedChildIds: ["c4"], children })).toEqual([
      "c4",
    ]);
  });
  it("gives nothing to someone with no household and no links", () => {
    expect(eligibleChildIds({ householdId: null, linkedChildIds: [], children })).toEqual([]);
  });
  it("refuses a request that includes any child outside the eligible set", () => {
    const eligible = eligibleChildIds({ householdId: "h1", linkedChildIds: [], children });
    expect(allEligible(["c1"], eligible)).toBe(true);
    expect(allEligible(["c1", "c3"], eligible)).toBe(false);
    expect(allEligible([], eligible)).toBe(false);
  });
});

describe("service days and windows", () => {
  it("parses configured service days with a Sunday fallback", () => {
    expect(parseServiceDays("0")).toEqual([0]);
    expect(parseServiceDays("3, 0")).toEqual([0, 3]);
    expect(parseServiceDays("")).toEqual([0]);
    expect(parseServiceDays("banana,9")).toEqual([0]);
    expect(parseServiceDays(null)).toEqual([0]);
  });
  it("checks the weekday", () => {
    const sunday = new Date(2026, 8, 13, 9, 0); // Sep 13 2026 is a Sunday
    const monday = new Date(2026, 8, 14, 9, 0);
    expect(isServiceDay(sunday, [0])).toBe(true);
    expect(isServiceDay(monday, [0])).toBe(false);
    expect(isServiceDay(monday, [0, 1])).toBe(true);
  });
  it("clamps the pending window", () => {
    expect(parseWindowMinutes("180")).toBe(180);
    expect(parseWindowMinutes("5")).toBe(15);
    expect(parseWindowMinutes("99999")).toBe(1440);
    expect(parseWindowMinutes("abc")).toBe(180);
  });
});

describe("pending expiry", () => {
  const now = new Date("2026-09-13T14:00:00Z");
  it("computes expires_at from the window", () => {
    expect(pendingExpiresAt(now, 180).toISOString()).toBe("2026-09-13T17:00:00.000Z");
  });
  it("is expired once past expires_at or when no longer pending", () => {
    expect(isPendingExpired({ expires_at: "2026-09-13T17:00:00Z", status: "pending" }, now)).toBe(
      false,
    );
    expect(isPendingExpired({ expires_at: "2026-09-13T13:59:00Z", status: "pending" }, now)).toBe(
      true,
    );
    expect(isPendingExpired({ expires_at: "2026-09-13T17:00:00Z", status: "confirmed" }, now)).toBe(
      true,
    );
    expect(isPendingExpired({ expires_at: "not a date", status: "pending" }, now)).toBe(true);
  });
});

describe("codes and QR", () => {
  it("makes 6-character codes from the unambiguous alphabet", () => {
    for (let i = 0; i < 50; i++) {
      const code = generatePendingCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });
  it("builds the kiosk URL", () => {
    expect(pendingQrUrl("https://church.example/", "tok en")).toBe(
      "https://church.example/admin/checkin?pending=tok%20en",
    );
  });
});

describe("service day in the church timezone", () => {
  const sundayOnly = [0];
  // 03:00 UTC on Sunday is still 20:00 Saturday in Los Angeles.
  const lateSaturdayPacific = new Date("2026-06-07T03:00:00Z");
  // 23:00 UTC on Sunday is still 19:00 Sunday in New York.
  const lateSundayEastern = new Date("2026-06-07T23:00:00Z");

  it("does not treat a West Coast Saturday evening as Sunday", () => {
    expect(isServiceDay(lateSaturdayPacific, sundayOnly, "UTC")).toBe(true);
    expect(isServiceDay(lateSaturdayPacific, sundayOnly, "America/Los_Angeles")).toBe(false);
  });

  it("keeps a Sunday evening on Sunday for an East Coast church", () => {
    expect(isServiceDay(lateSundayEastern, sundayOnly, "America/New_York")).toBe(true);
  });

  it("files the service_date under the church's day", () => {
    expect(localDateKey(lateSaturdayPacific, "UTC")).toBe("2026-06-07");
    expect(localDateKey(lateSaturdayPacific, "America/Los_Angeles")).toBe("2026-06-06");
  });

  it("falls back to the server clock when no zone is given", () => {
    const d = new Date(2026, 5, 7, 10, 0, 0); // local time, whatever the runner's zone is
    expect(isServiceDay(d, [d.getDay()])).toBe(true);
    expect(localDateKey(d)).toBe("2026-06-07");
  });
});
