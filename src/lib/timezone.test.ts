import { describe, expect, it } from "vitest";
import { dailyRunAt, dayKey } from "./scheduler";
import {
  COMMON_TIMEZONES,
  DEFAULT_TIMEZONE,
  formatInTimeZone,
  isValidTimeZone,
  resolveTimeZone,
  TIMEZONE_OPTIONS,
  timeZoneOffsetLabel,
  timeZoneOffsetMs,
  zonedDayKey,
  zonedDayOfWeek,
  zonedParts,
  zonedTimeToUtc,
} from "./timezone";

describe("isValidTimeZone / resolveTimeZone", () => {
  it("accepts real IANA names and rejects anything else", () => {
    expect(isValidTimeZone("America/Chicago")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
  it("falls back to the default for blank or bogus settings", () => {
    expect(resolveTimeZone("America/Denver")).toBe("America/Denver");
    expect(resolveTimeZone("  America/Denver  ")).toBe("America/Denver");
    expect(resolveTimeZone("")).toBe(DEFAULT_TIMEZONE);
    expect(resolveTimeZone(null)).toBe(DEFAULT_TIMEZONE);
    expect(resolveTimeZone("Nowhere/Special")).toBe(DEFAULT_TIMEZONE);
  });
  it("ships a picker list that is entirely valid", () => {
    for (const tz of COMMON_TIMEZONES) expect(isValidTimeZone(tz)).toBe(true);
    for (const o of TIMEZONE_OPTIONS) expect(isValidTimeZone(o.value)).toBe(true);
    // Every zone in the list is offered in the picker, and vice versa.
    expect(TIMEZONE_OPTIONS.map((o) => o.value).sort()).toEqual([...COMMON_TIMEZONES].sort());
  });
});

describe("zonedParts", () => {
  it("reads the wall clock in the zone", () => {
    const d = new Date("2026-06-01T12:00:00Z");
    expect(zonedParts(d, "America/New_York")).toMatchObject({
      year: 2026,
      month: 6,
      day: 1,
      hour: 8,
    });
    expect(zonedParts(d, "America/Los_Angeles")).toMatchObject({ day: 1, hour: 5 });
    expect(zonedParts(d, "UTC")).toMatchObject({ day: 1, hour: 12 });
  });
  it("rolls the date backwards for a zone behind UTC just after midnight", () => {
    const d = new Date("2026-06-02T03:00:00Z");
    expect(zonedDayKey(d, "America/Los_Angeles")).toBe("2026-06-01");
    expect(zonedDayKey(d, "UTC")).toBe("2026-06-02");
  });
  it("reports midnight as hour 0, never 24", () => {
    expect(zonedParts(new Date("2026-06-01T04:00:00Z"), "America/New_York").hour).toBe(0);
  });
});

describe("timeZoneOffsetMs", () => {
  it("is negative west of UTC and shifts with DST", () => {
    const winter = new Date("2026-01-15T12:00:00Z");
    const summer = new Date("2026-07-15T12:00:00Z");
    expect(timeZoneOffsetMs(winter, "America/New_York")).toBe(-5 * 3_600_000);
    expect(timeZoneOffsetMs(summer, "America/New_York")).toBe(-4 * 3_600_000);
    expect(timeZoneOffsetMs(summer, "UTC")).toBe(0);
  });
  it("labels the offset for the settings picker", () => {
    expect(timeZoneOffsetLabel("America/New_York", new Date("2026-01-15T12:00:00Z"))).toBe(
      "UTC-05:00",
    );
    expect(timeZoneOffsetLabel("Asia/Kolkata", new Date("2026-01-15T12:00:00Z"))).toBe("UTC+05:30");
  });
});

describe("zonedDayOfWeek", () => {
  it("matches the church's calendar, not the server's", () => {
    // 22:00 Saturday in Los Angeles is already Sunday in UTC.
    const d = new Date("2026-06-07T05:00:00Z"); // Sunday 05:00 UTC
    expect(zonedDayOfWeek(d, "UTC")).toBe(0);
    expect(zonedDayOfWeek(d, "America/Los_Angeles")).toBe(6);
  });
});

// The reason this file exists: a daily job must land on the church's morning on
// every day of the year, including the two weekends when the clocks move.
describe("DST transitions", () => {
  describe("spring forward (2nd Sunday in March, 2am → 3am)", () => {
    const tz = "America/New_York";
    it("resolves 9am the day before, the day of, and the day after", () => {
      // 2026-03-08 is the US spring-forward Sunday.
      expect(zonedTimeToUtc({ year: 2026, month: 3, day: 7, hour: 9 }, tz).toISOString()).toBe(
        "2026-03-07T14:00:00.000Z", // EST, UTC-5
      );
      expect(zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 9 }, tz).toISOString()).toBe(
        "2026-03-08T13:00:00.000Z", // EDT, UTC-4
      );
      expect(zonedTimeToUtc({ year: 2026, month: 3, day: 9, hour: 9 }, tz).toISOString()).toBe(
        "2026-03-09T13:00:00.000Z",
      );
    });
    it("handles the hour that does not exist without throwing or drifting a day", () => {
      // 02:30 never happens on spring-forward morning; it must still land on
      // that morning rather than silently jumping to another date.
      const at = zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, tz);
      expect(zonedDayKey(at, tz)).toBe("2026-03-08");
      expect(at.toISOString()).toBe("2026-03-08T06:30:00.000Z");
    });
    it("keeps a daily job on the church morning across the transition", () => {
      const before = dailyRunAt(new Date("2026-03-07T05:00:00Z"), 9, tz);
      const after = dailyRunAt(new Date("2026-03-08T05:00:00Z"), 9, tz);
      expect(zonedParts(before, tz).hour).toBe(9);
      expect(zonedParts(after, tz).hour).toBe(9);
      // The UTC instants differ by 23 hours — that is the lost hour.
      expect(after.getTime() - before.getTime()).toBe(23 * 3_600_000);
    });
  });

  describe("fall back (1st Sunday in November, 2am → 1am)", () => {
    const tz = "America/New_York";
    it("resolves 9am the day before, the day of, and the day after", () => {
      // 2026-11-01 is the US fall-back Sunday.
      expect(zonedTimeToUtc({ year: 2026, month: 10, day: 31, hour: 9 }, tz).toISOString()).toBe(
        "2026-10-31T13:00:00.000Z", // EDT, UTC-4
      );
      expect(zonedTimeToUtc({ year: 2026, month: 11, day: 1, hour: 9 }, tz).toISOString()).toBe(
        "2026-11-01T14:00:00.000Z", // EST, UTC-5
      );
      expect(zonedTimeToUtc({ year: 2026, month: 11, day: 2, hour: 9 }, tz).toISOString()).toBe(
        "2026-11-02T14:00:00.000Z",
      );
    });
    it("resolves the repeated hour to its first occurrence", () => {
      // 01:30 happens twice; the earlier (EDT) instant is the conventional answer.
      expect(
        zonedTimeToUtc({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, tz).toISOString(),
      ).toBe("2026-11-01T05:30:00.000Z");
    });
    it("keeps a daily job on the church morning across the transition", () => {
      const before = dailyRunAt(new Date("2026-10-31T05:00:00Z"), 9, tz);
      const after = dailyRunAt(new Date("2026-11-01T05:00:00Z"), 9, tz);
      expect(zonedParts(before, tz).hour).toBe(9);
      expect(zonedParts(after, tz).hour).toBe(9);
      // 25 hours apart — the repeated hour.
      expect(after.getTime() - before.getTime()).toBe(25 * 3_600_000);
    });
  });

  describe("southern hemisphere, where the transitions run the other way", () => {
    const tz = "Australia/Sydney";
    it("still lands a daily job on 9am local either side of the April fall-back", () => {
      // Early enough in the Sydney morning that 9am is still ahead of "now".
      const before = dailyRunAt(new Date("2026-04-03T20:00:00Z"), 9, tz);
      const after = dailyRunAt(new Date("2026-04-04T21:00:00Z"), 9, tz);
      expect(zonedParts(before, tz).hour).toBe(9);
      expect(zonedParts(after, tz).hour).toBe(9);
    });
  });

  describe("a zone with no DST at all", () => {
    it("is unaffected", () => {
      for (const day of [1, 8, 9]) {
        const at = zonedTimeToUtc({ year: 2026, month: 3, day, hour: 9 }, "America/Phoenix");
        expect(zonedParts(at, "America/Phoenix").hour).toBe(9);
      }
    });
  });
});

describe("dayKey in the church zone", () => {
  it("dedupes per church day, not per UTC day", () => {
    // 02:00 UTC Monday is still Sunday evening in Los Angeles.
    const d = new Date("2026-06-08T02:00:00Z");
    expect(dayKey(d, "UTC")).toBe("2026-06-08");
    expect(dayKey(d, "America/Los_Angeles")).toBe("2026-06-07");
  });
});

describe("formatInTimeZone", () => {
  it("renders an instant as the church would read it", () => {
    const s = formatInTimeZone(new Date("2026-06-01T13:00:00Z"), "America/New_York");
    expect(s).toContain("9:00");
  });
});
