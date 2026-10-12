import { describe, expect, it } from "vitest";
import {
  canServeWithChildren,
  daysUntilExpiry,
  defaultExpiry,
  effectiveStatus,
  expiresWithin,
  reminderMilestone,
  sortForList,
} from "./background-checks";

const TODAY = new Date("2026-09-12T15:00:00Z");

describe("effectiveStatus", () => {
  it("derives expired from a past expiry on a cleared check only", () => {
    expect(effectiveStatus(null)).toBe("none");
    expect(
      effectiveStatus(
        { status: "cleared", checked_on: "2024-01-01", expires_on: "2026-09-11" },
        TODAY,
      ),
    ).toBe("expired");
    expect(
      effectiveStatus(
        { status: "cleared", checked_on: "2024-01-01", expires_on: "2026-09-12" },
        TODAY,
      ),
    ).toBe("cleared");
    expect(
      effectiveStatus({ status: "cleared", checked_on: "2024-01-01", expires_on: null }, TODAY),
    ).toBe("cleared");
    expect(
      effectiveStatus({ status: "pending", checked_on: null, expires_on: "2020-01-01" }, TODAY),
    ).toBe("pending");
    expect(
      effectiveStatus({ status: "not_cleared", checked_on: "2026-01-01", expires_on: null }, TODAY),
    ).toBe("not_cleared");
  });
});

describe("expiry arithmetic", () => {
  it("counts whole days and windows", () => {
    const row = { status: "cleared" as const, checked_on: "2023-10-12", expires_on: "2026-10-12" };
    expect(daysUntilExpiry(row, TODAY)).toBe(30);
    expect(expiresWithin(row, 30, TODAY)).toBe(true);
    expect(expiresWithin(row, 29, TODAY)).toBe(false);
    expect(expiresWithin({ ...row, status: "pending" }, 365, TODAY)).toBe(false);
    expect(expiresWithin({ ...row, expires_on: "2026-09-01" }, 365, TODAY)).toBe(false); // already expired
    expect(defaultExpiry("2026-02-28")).toBe("2029-02-28");
  });
  it("fires reminders only on milestones", () => {
    const at = (expires_on: string) =>
      reminderMilestone({ status: "cleared", checked_on: null, expires_on }, TODAY);
    expect(at("2026-10-12")).toBe(30);
    expect(at("2026-09-26")).toBe(14);
    expect(at("2026-09-19")).toBe(7);
    expect(at("2026-09-11")).toBe(-1);
    expect(at("2026-09-20")).toBeNull();
    expect(at("2026-09-12")).toBeNull();
    expect(
      reminderMilestone({ status: "pending", checked_on: null, expires_on: "2026-10-12" }, TODAY),
    ).toBeNull();
  });
});

describe("sortForList and gating", () => {
  it("puts expired first, then expiring soon, then pending", () => {
    const rows = [
      {
        name: "Fine",
        status: "cleared" as const,
        checked_on: "2026-01-01",
        expires_on: "2029-01-01",
      },
      {
        name: "Soon",
        status: "cleared" as const,
        checked_on: "2023-10-01",
        expires_on: "2026-10-01",
      },
      { name: "Pending", status: "pending" as const, checked_on: null, expires_on: null },
      {
        name: "Lapsed",
        status: "cleared" as const,
        checked_on: "2023-01-01",
        expires_on: "2026-01-01",
      },
      { name: "Nope", status: "not_cleared" as const, checked_on: "2026-05-01", expires_on: null },
    ];
    expect(sortForList(rows, TODAY).map((r) => r.name)).toEqual([
      "Lapsed",
      "Soon",
      "Pending",
      "Nope",
      "Fine",
    ]);
    expect(canServeWithChildren("cleared")).toBe(true);
    expect(canServeWithChildren("expired")).toBe(false);
    expect(canServeWithChildren("none")).toBe(false);
  });
});
