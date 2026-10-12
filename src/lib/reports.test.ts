import { describe, expect, it } from "vitest";
import {
  attendanceByWeek,
  csvEscape,
  givingByFund,
  givingYearOverYear,
  groupHealth,
  lastMonths,
  monthKey,
  newPeopleFunnel,
  toCsv,
  volunteerCoverage,
} from "./reports";

const NOW = new Date("2026-09-12T12:00:00Z");

describe("month helpers", () => {
  it("keys and lists months in UTC", () => {
    expect(monthKey("2026-03-31T23:30:00Z")).toBe("2026-03");
    expect(lastMonths(3, NOW)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(lastMonths(14, NOW)[0]).toBe("2025-08");
  });
});

describe("givingByFund", () => {
  it("zero-fills months and orders funds by total", () => {
    const { rows, funds } = givingByFund(
      [
        { donated_at: "2026-09-01T00:00:00Z", amount_cents: 1000, fund: "General Fund" },
        { donated_at: "2026-08-15T00:00:00Z", amount_cents: 5000, fund: "Missions" },
        { donated_at: "2026-08-20T00:00:00Z", amount_cents: 700, fund: null },
        { donated_at: "2025-01-01T00:00:00Z", amount_cents: 99999, fund: "Old" },
      ],
      3,
      NOW,
    );
    expect(rows.map((r) => r.month)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(rows[0].total_cents).toBe(0);
    expect(rows[1].funds).toEqual({ Missions: 5000, Unspecified: 700 });
    expect(rows[2].funds["General Fund"]).toBe(1000);
    expect(funds).toEqual(["Missions", "General Fund", "Unspecified"]);
  });
});

describe("givingYearOverYear", () => {
  it("compares year to date against the same months last year", () => {
    const r = givingYearOverYear(
      [
        { donated_at: "2026-01-10T00:00:00Z", amount_cents: 1000, fund: "g" },
        { donated_at: "2026-09-10T00:00:00Z", amount_cents: 1000, fund: "g" },
        { donated_at: "2025-01-10T00:00:00Z", amount_cents: 1000, fund: "g" },
        { donated_at: "2025-12-10T00:00:00Z", amount_cents: 9000, fund: "g" },
        { donated_at: "2024-06-01T00:00:00Z", amount_cents: 5000, fund: "g" },
      ],
      NOW,
    );
    expect(r.rows).toHaveLength(12);
    expect(r.rows[0]).toMatchObject({ label: "Jan", this_year_cents: 1000, last_year_cents: 1000 });
    expect(r.this_year_total).toBe(2000);
    expect(r.last_year_total).toBe(10000);
    // YTD last year (Jan..Sep) = 1000; this year = 2000 → +100%
    expect(r.ytd_change_pct).toBe(100);
  });
  it("has no percentage without a prior year", () => {
    expect(givingYearOverYear([], NOW).ytd_change_pct).toBeNull();
  });
});

describe("attendanceByWeek", () => {
  it("counts per service date and computes a 4-week trend", () => {
    const rows = [];
    for (let w = 0; w < 8; w++) {
      const d = new Date(NOW.getTime() - w * 7 * 86_400_000).toISOString().slice(0, 10);
      const n = w < 4 ? 12 : 8; // recent weeks busier
      for (let i = 0; i < n; i++) rows.push({ service_date: d, room_id: "r" });
    }
    rows.push({ service_date: "2020-01-05", room_id: "r" }); // outside window
    const r = attendanceByWeek(rows, 26, NOW);
    expect(r.rows).toHaveLength(8);
    expect(r.rows[7].checked_in).toBe(12);
    expect(r.average).toBe(10);
    expect(r.trend_pct).toBe(50);
  });
});

describe("groupHealth", () => {
  const groups = [
    { id: "a", name: "Alpha", group_type: "small_group" },
    { id: "b", name: "Beta", group_type: null },
    { id: "c", name: "Gamma", group_type: null },
  ];
  const members = [
    { group_id: "a", status: "active" },
    { group_id: "a", status: "active" },
    { group_id: "a", status: "active" },
    { group_id: "a", status: "active" },
    { group_id: "a", status: "inactive" },
    { group_id: "b", status: "active" },
    { group_id: "b", status: "active" },
    { group_id: "c", status: "active" },
    { group_id: "c", status: "active" },
    { group_id: "c", status: "active" },
  ];
  const wk = (n: number) => new Date(NOW.getTime() - n * 7 * 86_400_000).toISOString();
  const meetings = [
    { id: "m1", group_id: "a", meets_at: wk(1) },
    { id: "m2", group_id: "a", meets_at: wk(2) },
    { id: "m3", group_id: "a", meets_at: wk(3) },
    { id: "m4", group_id: "b", meets_at: wk(1) },
    { id: "m5", group_id: "c", meets_at: wk(30) },
  ];
  const attendance = [
    { meeting_id: "m1", present: true },
    { meeting_id: "m1", present: true },
    { meeting_id: "m1", present: true },
    { meeting_id: "m2", present: true },
    { meeting_id: "m2", present: false },
    { meeting_id: "m4", present: true },
  ];
  it("computes size, cadence, attendance and a health flag", () => {
    const r = groupHealth(groups, members, meetings, attendance, NOW);
    const a = r.find((g) => g.id === "a")!;
    expect(a.members).toBe(4);
    expect(a.meetings_90d).toBe(3);
    expect(a.cadence_days).toBe(7);
    expect(a.avg_present).toBe(2); // (3 + 1) / 2 recorded meetings
    expect(a.attendance_pct).toBe(50);
    expect(a.health).toBe("healthy");
    const b = r.find((g) => g.id === "b")!;
    expect(b.health).toBe("watch"); // fewer than 3 members
    const c = r.find((g) => g.id === "c")!;
    expect(c.meetings_90d).toBe(0);
    expect(c.health).toBe("inactive");
    expect(c.last_met).toBe(wk(30));
  });
});

describe("newPeopleFunnel", () => {
  it("stages people recorded in the window", () => {
    const r = newPeopleFunnel(
      [
        {
          created_at: "2026-09-01T00:00:00Z",
          contact_type: "visitor",
          source: "connect_card",
          email: "a@x.org",
        },
        {
          created_at: "2026-08-01T00:00:00Z",
          contact_type: "guest",
          source: "connect_card",
          email: "b@x.org",
        },
        {
          created_at: "2026-07-01T00:00:00Z",
          contact_type: "member",
          source: "manual",
          email: "c@x.org",
        },
        {
          created_at: "2026-06-01T00:00:00Z",
          contact_type: "visitor",
          source: "manual",
          email: null,
        },
        {
          created_at: "2024-06-01T00:00:00Z",
          contact_type: "member",
          source: "manual",
          email: "old@x.org",
        },
      ],
      [
        { email: "A@x.org", affiliation: "visitor", created_at: "2026-09-02T00:00:00Z" },
        { email: "c@x.org", affiliation: "member", created_at: "2026-07-02T00:00:00Z" },
      ],
      12,
      NOW,
    );
    expect(r.stages.map((s) => s.count)).toEqual([4, 2, 2, 2, 1]);
    expect(r.stages[1].pct).toBe(50);
    expect(r.by_month[r.by_month.length - 1]).toEqual({
      month: "2026-09",
      new_contacts: 1,
      connect_cards: 1,
      app_signups: 1,
    });
  });
});

describe("volunteerCoverage", () => {
  it("reports open seats for upcoming slots only", () => {
    const soon = new Date(NOW.getTime() + 3 * 86_400_000).toISOString();
    const later = new Date(NOW.getTime() + 100 * 86_400_000).toISOString();
    const past = new Date(NOW.getTime() - 86_400_000).toISOString();
    const r = volunteerCoverage(
      [
        { id: "1", title: "Nursery", starts_at: soon, capacity: 3, role: null, program_id: null },
        { id: "2", title: "Greeters", starts_at: soon, capacity: 2, role: null, program_id: null },
        { id: "3", title: "Coffee", starts_at: soon, capacity: null, role: null, program_id: null },
        { id: "4", title: "Empty", starts_at: soon, capacity: 2, role: null, program_id: null },
        { id: "5", title: "Far", starts_at: later, capacity: 2, role: null, program_id: null },
        { id: "6", title: "Past", starts_at: past, capacity: 2, role: null, program_id: null },
      ],
      [
        { opportunity_id: "1", signup_count: 1 },
        { opportunity_id: "2", signup_count: 2 },
        { opportunity_id: "3", signup_count: 5 },
      ],
      60,
      NOW,
    );
    expect(r.rows.map((x) => x.status)).toEqual(["short", "full", "uncapped", "empty"]);
    expect(r.open_total).toBe(4);
    expect(r.short_count).toBe(2);
    expect(r.rows[0].pct).toBe(33);
  });
});

describe("csv", () => {
  it("escapes and orders columns", () => {
    expect(csvEscape('a "b", c')).toBe('"a ""b"", c"');
    expect(csvEscape(null)).toBe("");
    const csv = toCsv(
      [
        { n: "x", v: 1 },
        { n: "y,z", v: 2 },
      ],
      [
        { key: "n", header: "Name" },
        { key: "v", header: "Value" },
      ],
    );
    expect(csv).toBe('Name,Value\nx,1\n"y,z",2\n');
  });
});
