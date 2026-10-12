import { describe, expect, it } from "vitest";
import {
  applyCheckinCount,
  attendanceCsvRows,
  attendanceSeries,
  blankAttendance,
  inPersonTotal,
  summarizeAttendance,
  totalAttendance,
  type AttendanceRow,
} from "./service-attendance";

function row(over: Partial<AttendanceRow> = {}): AttendanceRow {
  return {
    id: "a",
    service_date: "2026-06-07",
    service_name: "Sunday Service",
    campus_id: null,
    adults: 100,
    children: 30,
    youth: 20,
    online: 15,
    children_from_checkin: false,
    notes: null,
    ...over,
  };
}

describe("totals", () => {
  it("counts everybody in the building, and online apart from them", () => {
    expect(inPersonTotal(row())).toBe(150);
    expect(totalAttendance(row())).toBe(165);
  });

  it("ignores a negative number somebody fat-fingered", () => {
    expect(inPersonTotal(row({ adults: -50 }))).toBe(50);
    expect(totalAttendance(row({ online: -10 }))).toBe(150);
  });

  it("totals an empty count as zero rather than throwing", () => {
    expect(totalAttendance(blankAttendance("2026-06-07"))).toBe(0);
  });
});

describe("applyCheckinCount", () => {
  it("leaves a typed count alone", () => {
    expect(applyCheckinCount(row({ children: 30 }), 42).children).toBe(30);
  });

  it("lets the check-in count win when the church asked it to", () => {
    // The church already checks children in; making them count twice is how
    // the two numbers end up disagreeing on a report.
    expect(applyCheckinCount(row({ children: 30, children_from_checkin: true }), 42).children).toBe(
      42,
    );
  });

  it("treats a nonsense check-in count as zero", () => {
    expect(applyCheckinCount(row({ children_from_checkin: true }), -5).children).toBe(0);
  });
});

describe("attendanceSeries", () => {
  it("ADDS UP multiple services on one day rather than averaging them", () => {
    // A church adding a second service must not appear to have halved.
    const points = attendanceSeries([
      row({ id: "1", service_name: "9am", adults: 100, youth: 0, children: 0, online: 0 }),
      row({ id: "2", service_name: "11am", adults: 100, youth: 0, children: 0, online: 0 }),
    ]);
    expect(points).toHaveLength(1);
    expect(points[0].inPerson).toBe(200);
    expect(points[0].services).toBe(2);
  });

  it("keeps children's check-in as its OWN series, not folded into children", () => {
    const points = attendanceSeries([row({ children: 30 })], { "2026-06-07": 25 });
    expect(points[0].children).toBe(30);
    expect(points[0].checkedInChildren).toBe(25);
  });

  it("still plots a date that has a check-in count but no headcount", () => {
    // The children's ministry line must not vanish on a Sunday nobody counted
    // the adults.
    const points = attendanceSeries([], { "2026-06-14": 18 });
    expect(points).toHaveLength(1);
    expect(points[0].checkedInChildren).toBe(18);
    expect(points[0].services).toBe(0);
  });

  it("orders by date ascending", () => {
    const points = attendanceSeries([
      row({ id: "b", service_date: "2026-06-14" }),
      row({ id: "a", service_date: "2026-06-07" }),
    ]);
    expect(points.map((p) => p.date)).toEqual(["2026-06-07", "2026-06-14"]);
  });

  it("copes with a timestamp where a date was expected", () => {
    expect(attendanceSeries([row({ service_date: "2026-06-07T10:00:00Z" })])[0].date).toBe(
      "2026-06-07",
    );
  });

  it("returns nothing for nothing", () => {
    expect(attendanceSeries([])).toEqual([]);
  });
});

describe("summarizeAttendance", () => {
  const points = attendanceSeries([
    row({ id: "1", service_date: "2026-06-07", adults: 100, youth: 0, children: 0, online: 10 }),
    row({ id: "2", service_date: "2026-06-14", adults: 140, youth: 0, children: 0, online: 20 }),
    row({ id: "3", service_date: "2026-06-21", adults: 120, youth: 0, children: 0, online: 0 }),
  ]);

  it("averages the Sundays that were actually counted", () => {
    const s = summarizeAttendance(points);
    expect(s.sundays).toBe(3);
    expect(s.averageInPerson).toBe(120);
    expect(s.averageOnline).toBe(10);
    expect(s.averageTotal).toBe(130);
  });

  it("EXCLUDES a Sunday nobody counted, rather than counting it as an empty church", () => {
    // A forgotten count is missing data. Treating it as zero drags the trend
    // down and makes the whole number untrustworthy.
    const withGap = attendanceSeries(
      [row({ id: "1", adults: 100, youth: 0, children: 0, online: 0 })],
      { "2026-06-14": 20 }, // check-in only, nobody counted the room
    );
    const s = summarizeAttendance(withGap);
    expect(s.sundays).toBe(1);
    expect(s.averageInPerson).toBe(100);
  });

  it("finds the best and worst attended Sundays", () => {
    const s = summarizeAttendance(points);
    expect(s.highest?.date).toBe("2026-06-14");
    expect(s.lowest?.date).toBe("2026-06-07");
  });

  it("is all zeroes, and null, when nothing has been counted at all", () => {
    expect(summarizeAttendance([])).toEqual({
      sundays: 0,
      averageInPerson: 0,
      averageOnline: 0,
      averageTotal: 0,
      highest: null,
      lowest: null,
    });
  });
});

describe("attendanceCsvRows", () => {
  it("exports a header and a row per date", () => {
    const csv = attendanceCsvRows(attendanceSeries([row()], { "2026-06-07": 25 }));
    expect(csv[0][0]).toBe("Date");
    expect(csv[1]).toEqual(["2026-06-07", "100", "20", "30", "150", "15", "165", "25"]);
  });
});
