import { describe, expect, it } from "vitest";
import { describeRule, expandRule, legacyToRule, type RecurrenceRule } from "./recurrence";

// All dates are constructed in local time (matching how the engine works), so
// these tests are deterministic in any timezone.
const at = (y: number, m1: number, d: number, h = 10) => new Date(y, m1 - 1, d, h, 0, 0, 0);
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

describe("expandRule · daily", () => {
  it("expands every day within the window", () => {
    const rule: RecurrenceRule = { freq: "daily", interval: 1, end: { type: "never" } };
    const dates = expandRule(rule, at(2026, 7, 1), at(2026, 7, 1, 0), at(2026, 7, 5, 23));
    expect(dates.map(ymd)).toEqual([
      "2026-07-01",
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
    ]);
  });

  it("honors interval and keeps the start time of day", () => {
    const rule: RecurrenceRule = { freq: "daily", interval: 3, end: { type: "never" } };
    const dates = expandRule(rule, at(2026, 7, 1, 18), at(2026, 7, 1, 0), at(2026, 7, 10, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-01", "2026-07-04", "2026-07-07", "2026-07-10"]);
    expect(dates.every((d) => d.getHours() === 18)).toBe(true);
  });

  it("stops at an until date", () => {
    const rule: RecurrenceRule = {
      freq: "daily",
      interval: 1,
      end: { type: "until", date: "2026-07-03" },
    };
    const dates = expandRule(rule, at(2026, 7, 1), at(2026, 7, 1, 0), at(2026, 7, 31, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-01", "2026-07-02", "2026-07-03"]);
  });

  it("stops after N occurrences (count end rule)", () => {
    const rule: RecurrenceRule = { freq: "daily", interval: 1, end: { type: "count", n: 4 } };
    const dates = expandRule(rule, at(2026, 7, 1), at(2026, 7, 1, 0), at(2026, 7, 31, 23));
    expect(dates).toHaveLength(4);
  });

  it("counts occurrences from the series start, not the query window", () => {
    const rule: RecurrenceRule = { freq: "daily", interval: 1, end: { type: "count", n: 5 } };
    // Series: Jul 1–5. Window starts Jul 4 → only Jul 4–5 fall inside.
    const dates = expandRule(rule, at(2026, 7, 1), at(2026, 7, 4, 0), at(2026, 7, 31, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-04", "2026-07-05"]);
  });
});

describe("expandRule · weekly", () => {
  it("expands chosen weekdays and never emits before the series start", () => {
    // Wed Jul 1 2026 start; rule = Mon + Wed.
    const rule: RecurrenceRule = {
      freq: "weekly",
      interval: 1,
      byweekday: ["MO", "WE"],
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2026, 7, 1), at(2026, 6, 1, 0), at(2026, 7, 14, 23));
    // Mon Jun 29 is in the start's week but before start → excluded.
    expect(dates.map(ymd)).toEqual(["2026-07-01", "2026-07-06", "2026-07-08", "2026-07-13"]);
    expect(dates.map((d) => d.getDay())).toEqual([3, 1, 3, 1]);
  });

  it("defaults to the start's weekday when byweekday is empty", () => {
    const rule: RecurrenceRule = { freq: "weekly", interval: 1, end: { type: "never" } };
    const start = at(2026, 7, 5); // a Sunday
    const dates = expandRule(rule, start, at(2026, 7, 1, 0), at(2026, 7, 31, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-05", "2026-07-12", "2026-07-19", "2026-07-26"]);
  });

  it("honors a multi-week interval", () => {
    const rule: RecurrenceRule = {
      freq: "weekly",
      interval: 2,
      byweekday: ["SU"],
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2026, 7, 5), at(2026, 7, 1, 0), at(2026, 8, 16, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-05", "2026-07-19", "2026-08-02", "2026-08-16"]);
  });
});

describe("expandRule · monthly", () => {
  it("expands a fixed day of month and skips months that are too short", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      monthlyMode: "day_of_month",
      bymonthday: 31,
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2026, 1, 31), at(2026, 1, 1, 0), at(2026, 5, 31, 23));
    // Feb + Apr have no 31st → skipped entirely (no rollover into March/May).
    expect(dates.map(ymd)).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
  });

  it("expands nth-weekday rules (2nd Sunday)", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      monthlyMode: "nth_weekday",
      weekday: "SU",
      nth: 2,
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2026, 7, 12), at(2026, 7, 1, 0), at(2026, 9, 30, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-12", "2026-08-09", "2026-09-13"]);
    expect(dates.every((d) => d.getDay() === 0)).toBe(true);
  });

  it("expands last-weekday rules (last Friday)", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      monthlyMode: "nth_weekday",
      weekday: "FR",
      nth: -1,
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2026, 7, 31), at(2026, 7, 1, 0), at(2026, 9, 30, 23));
    expect(dates.map(ymd)).toEqual(["2026-07-31", "2026-08-28", "2026-09-25"]);
    expect(dates.every((d) => d.getDay() === 5)).toBe(true);
  });
});

describe("expandRule · yearly", () => {
  it("recurs on the same date each year", () => {
    const rule: RecurrenceRule = { freq: "yearly", interval: 1, end: { type: "never" } };
    const dates = expandRule(rule, at(2026, 12, 24), at(2026, 1, 1, 0), at(2028, 12, 31, 23));
    expect(dates.map(ymd)).toEqual(["2026-12-24", "2027-12-24", "2028-12-24"]);
  });

  it("only emits Feb 29 in leap years", () => {
    const rule: RecurrenceRule = {
      freq: "yearly",
      interval: 1,
      bymonth: 2,
      bymonthday2: 29,
      end: { type: "never" },
    };
    const dates = expandRule(rule, at(2028, 2, 29), at(2028, 1, 1, 0), at(2033, 12, 31, 23));
    expect(dates.map(ymd)).toEqual(["2028-02-29", "2032-02-29"]);
  });
});

describe("describeRule", () => {
  it("summarizes common rules in plain English", () => {
    expect(describeRule(null)).toBe("Does not repeat");
    expect(describeRule({ freq: "daily", interval: 1, end: { type: "never" } })).toBe("Daily");
    expect(
      describeRule({
        freq: "weekly",
        interval: 1,
        byweekday: ["MO", "WE"],
        end: { type: "never" },
      }),
    ).toBe("Weekly on Mon, Wed");
    expect(
      describeRule({
        freq: "monthly",
        interval: 1,
        monthlyMode: "nth_weekday",
        weekday: "SU",
        nth: 2,
        end: { type: "count", n: 6 },
      }),
    ).toBe("Monthly on the 2nd Sun, 6 times");
  });
});

describe("legacyToRule", () => {
  it("maps weekly onto the start's weekday", () => {
    const rule = legacyToRule("weekly", at(2026, 7, 5), null, null); // Sunday
    expect(rule).toMatchObject({ freq: "weekly", byweekday: ["SU"] });
  });

  it("computes the nth weekday for monthly_nth_weekday", () => {
    const rule = legacyToRule("monthly_nth_weekday", at(2026, 7, 12), null, null); // 2nd Sunday
    expect(rule).toMatchObject({
      freq: "monthly",
      monthlyMode: "nth_weekday",
      weekday: "SU",
      nth: 2,
    });
  });

  it("returns null for none", () => {
    expect(legacyToRule("none", at(2026, 7, 1), null, null)).toBeNull();
  });
});
