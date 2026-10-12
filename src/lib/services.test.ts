import { describe, expect, it } from "vitest";
import {
  aggregateCcliUsage,
  assignmentTally,
  blockoutConflict,
  buildMatrix,
  ccliUsageCsvRows,
  changedOrder,
  formatDuration,
  isBlockedOut,
  layOutPlan,
  parseSequence,
  planDayKey,
  planTotalSeconds,
  reorderItems,
  respondToAssignment,
  searchSongs,
  sequenceSummary,
  sortItems,
  timeAgainstTarget,
  usageBySong,
  type MatrixAssignment,
  type PlanItemTiming,
  type UsageInput,
} from "./services";

// ---------------------------------------------------------------------------
// Sequences
// ---------------------------------------------------------------------------
describe("parseSequence", () => {
  it("reads a well-formed sequence", () => {
    expect(
      parseSequence([
        { id: "a", label: "Verse 1", type: "verse" },
        { id: "b", label: "Chorus", type: "chorus" },
      ]),
    ).toEqual([
      { id: "a", label: "Verse 1", type: "verse" },
      { id: "b", label: "Chorus", type: "chorus" },
    ]);
  });

  it("reads it from a JSON string too, since jsonb comes back either way", () => {
    expect(parseSequence('[{"id":"a","label":"Intro","type":"intro"}]')).toEqual([
      { id: "a", label: "Intro", type: "intro" },
    ]);
  });

  it("never throws on a bad row — a worship leader's Sunday must not blank", () => {
    expect(parseSequence(null)).toEqual([]);
    expect(parseSequence("not json")).toEqual([]);
    expect(parseSequence({ not: "an array" })).toEqual([]);
    expect(parseSequence([null, 3, "x"])).toEqual([]);
    expect(parseSequence([{ label: "   " }])).toEqual([]);
  });

  it("falls back to 'other' for an unknown section type and fills a missing id", () => {
    expect(parseSequence([{ label: "Rap solo", type: "breakdance" }])).toEqual([
      { id: "0", label: "Rap solo", type: "other" },
    ]);
  });

  it("summarizes for a one-line display", () => {
    expect(
      sequenceSummary(
        parseSequence([
          { label: "Verse 1", type: "verse" },
          { label: "Chorus", type: "chorus" },
        ]),
      ),
    ).toBe("Verse 1 · Chorus");
  });
});

// ---------------------------------------------------------------------------
// Running time
// ---------------------------------------------------------------------------
function item(id: string, sort_order: number, duration_seconds: number): PlanItemTiming {
  return { id, sort_order, duration_seconds };
}

describe("running time", () => {
  const items = [item("c", 2, 300), item("a", 0, 120), item("b", 1, 240)];

  it("orders by sort_order regardless of the order given", () => {
    expect(sortItems(items).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("lays items out on a running clock", () => {
    const out = layOutPlan(items);
    expect(out.items.map((t) => t.offsetSeconds)).toEqual([0, 120, 360]);
    expect(out.totalSeconds).toBe(660);
    expect(out.endsAt).toBeNull();
  });

  it("gives each item a real clock time when the plan has a start", () => {
    const start = new Date("2026-06-07T14:00:00Z");
    const out = layOutPlan(items, start);
    expect(out.items[0].startsAt?.toISOString()).toBe("2026-06-07T14:00:00.000Z");
    expect(out.items[1].startsAt?.toISOString()).toBe("2026-06-07T14:02:00.000Z");
    expect(out.items[2].startsAt?.toISOString()).toBe("2026-06-07T14:06:00.000Z");
    expect(out.endsAt?.toISOString()).toBe("2026-06-07T14:11:00.000Z");
  });

  it("treats a missing or negative duration as zero rather than running backwards", () => {
    const odd = [item("a", 0, -60), { id: "b", sort_order: 1 } as PlanItemTiming, item("c", 2, 60)];
    const out = layOutPlan(odd);
    expect(out.items.map((t) => t.offsetSeconds)).toEqual([0, 0, 0]);
    expect(out.totalSeconds).toBe(60);
  });

  it("totals an empty plan as zero", () => {
    expect(layOutPlan([]).totalSeconds).toBe(0);
    expect(planTotalSeconds([])).toBe(0);
  });

  it("formats a duration the way a planner reads it", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(45)).toBe("0:45");
    expect(formatDuration(660)).toBe("11:00");
    expect(formatDuration(3930)).toBe("1:05:30");
    expect(formatDuration(-5)).toBe("0:00");
  });

  it("says how far over or under a target the plan is", () => {
    expect(timeAgainstTarget(4200, 3600).label).toBe("10 minutes over");
    expect(timeAgainstTarget(3300, 3600).label).toBe("5 minutes under");
    expect(timeAgainstTarget(3610, 3600).label).toBe("on time");
    expect(timeAgainstTarget(3660, 3600).label).toBe("1 minute over");
  });
});

// ---------------------------------------------------------------------------
// Reordering
// ---------------------------------------------------------------------------
describe("reorderItems", () => {
  const items = [item("a", 0, 60), item("b", 1, 60), item("c", 2, 60), item("d", 3, 60)];

  it("moves an item down and renumbers the whole list", () => {
    expect(reorderItems(items, "a", 2).map((i) => [i.id, i.sort_order])).toEqual([
      ["b", 0],
      ["c", 1],
      ["a", 2],
      ["d", 3],
    ]);
  });

  it("moves an item up", () => {
    expect(reorderItems(items, "d", 0).map((i) => i.id)).toEqual(["d", "a", "b", "c"]);
  });

  it("clamps an index past either end instead of dropping the item", () => {
    expect(reorderItems(items, "a", 99).map((i) => i.id)).toEqual(["b", "c", "d", "a"]);
    expect(reorderItems(items, "d", -5).map((i) => i.id)).toEqual(["d", "a", "b", "c"]);
  });

  it("is a no-op for an unknown id, but still leaves a clean 0..n-1", () => {
    const gappy = [item("a", 5, 60), item("b", 9, 60)];
    expect(reorderItems(gappy, "nope", 0).map((i) => [i.id, i.sort_order])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
  });

  it("always renumbers contiguously from zero, whatever it started from", () => {
    const messy = [item("a", 7, 60), item("b", 7, 60), item("c", -3, 60)];
    const out = reorderItems(messy, "a", 0);
    expect(out.map((i) => i.sort_order)).toEqual([0, 1, 2]);
    expect(new Set(out.map((i) => i.id)).size).toBe(3);
  });

  it("reports only the rows that actually moved, so a save writes the minimum", () => {
    const after = reorderItems(items, "c", 3);
    expect(changedOrder(items, after)).toEqual([
      { id: "d", sort_order: 2 },
      { id: "c", sort_order: 3 },
    ]);
    expect(changedOrder(items, reorderItems(items, "a", 0))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Assignment transitions
// ---------------------------------------------------------------------------
describe("respondToAssignment", () => {
  const mine = { status: "pending" as const, person_id: "me" };

  it("lets a person accept their own assignment", () => {
    expect(respondToAssignment(mine, "me", "accepted")).toEqual({
      ok: true,
      status: "accepted",
      declineReason: null,
    });
  });

  it("keeps a decline reason when one is given", () => {
    expect(respondToAssignment(mine, "me", "declined", "  out of town  ")).toEqual({
      ok: true,
      status: "declined",
      declineReason: "out of town",
    });
  });

  it("allows declining with no reason at all", () => {
    expect(respondToAssignment(mine, "me", "declined")).toEqual({
      ok: true,
      status: "declined",
      declineReason: null,
    });
    const blank = respondToAssignment(mine, "me", "declined", "   ");
    expect(blank.ok && blank.declineReason).toBeNull();
  });

  it("drops a stale decline reason when someone changes their mind", () => {
    const declined = { status: "declined" as const, person_id: "me" };
    expect(respondToAssignment(declined, "me", "accepted", "was out of town")).toEqual({
      ok: true,
      status: "accepted",
      declineReason: null,
    });
  });

  it("refuses to answer somebody else's assignment", () => {
    expect(respondToAssignment(mine, "someone-else", "accepted")).toEqual({
      ok: false,
      reason: "not-yours",
    });
  });

  it("refuses a no-op, so a double tap does not look like a fresh answer", () => {
    expect(respondToAssignment({ status: "accepted", person_id: "me" }, "me", "accepted")).toEqual({
      ok: false,
      reason: "same-status",
    });
  });

  it("allows going back to pending (a scheduler un-asking someone)", () => {
    expect(respondToAssignment({ status: "declined", person_id: "me" }, "me", "pending")).toEqual({
      ok: true,
      status: "pending",
      declineReason: null,
    });
  });
});

describe("assignmentTally", () => {
  it("counts who has not replied", () => {
    expect(
      assignmentTally([
        { status: "pending" },
        { status: "accepted" },
        { status: "accepted" },
        { status: "declined" },
      ]),
    ).toEqual({ pending: 1, accepted: 2, declined: 1, total: 4, allAnswered: false });
  });

  it("is only 'all answered' once somebody was actually asked", () => {
    expect(assignmentTally([]).allAnswered).toBe(false);
    expect(assignmentTally([{ status: "accepted" }]).allAnswered).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Blockout dates
// ---------------------------------------------------------------------------
describe("blockout dates", () => {
  const blockouts = [
    { person_id: "dana", starts_on: "2026-07-03", ends_on: "2026-07-10", reason: "vacation" },
    { person_id: "sam", starts_on: "2026-07-05", ends_on: "2026-07-05" },
  ];

  it("is inclusive at both ends, as a person means it", () => {
    expect(isBlockedOut(blockouts, "dana", "2026-07-03")).toBe(true);
    expect(isBlockedOut(blockouts, "dana", "2026-07-10")).toBe(true);
    expect(isBlockedOut(blockouts, "dana", "2026-07-02")).toBe(false);
    expect(isBlockedOut(blockouts, "dana", "2026-07-11")).toBe(false);
  });

  it("handles a single-day blockout", () => {
    expect(isBlockedOut(blockouts, "sam", "2026-07-05")).toBe(true);
    expect(isBlockedOut(blockouts, "sam", "2026-07-06")).toBe(false);
  });

  it("does not confuse one person's dates with another's", () => {
    expect(isBlockedOut(blockouts, "sam", "2026-07-08")).toBe(false);
    expect(isBlockedOut(blockouts, "nobody", "2026-07-05")).toBe(false);
  });

  it("hands back the conflicting row so the warning can say why", () => {
    expect(blockoutConflict(blockouts, "dana", "2026-07-06")?.reason).toBe("vacation");
    expect(blockoutConflict(blockouts, "dana", "2026-08-01")).toBeNull();
  });

  it("takes the plan's day from the church's calendar, not the server's", () => {
    expect(planDayKey({ service_date: "2026-07-05", starts_at: null }, "UTC")).toBe("2026-07-05");
    // 02:00 UTC Monday is still Sunday evening in Los Angeles.
    expect(
      planDayKey({ service_date: null, starts_at: "2026-07-06T02:00:00Z" }, "America/Los_Angeles"),
    ).toBe("2026-07-05");
    expect(planDayKey({ service_date: null, starts_at: null }, "UTC")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The matrix
// ---------------------------------------------------------------------------
describe("buildMatrix", () => {
  const plans = [
    { id: "p2", title: "14th", service_date: "2026-07-14" },
    { id: "p1", title: "7th", service_date: "2026-07-07" },
  ];
  const positions = [
    { id: "drums", name: "Drums", team_id: "w", sort_order: 1 },
    { id: "wl", name: "Worship Leader", team_id: "w", sort_order: 0 },
  ];
  const assignments: MatrixAssignment[] = [
    { plan_id: "p1", position_id: "wl", person_id: "wendy", status: "accepted" },
    { plan_id: "p1", position_id: "drums", person_id: "dana", status: "declined" },
  ];

  it("puts dates in order across and positions in order down", () => {
    const m = buildMatrix(plans, positions, assignments);
    expect(m.plans.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(m.positions.map((p) => p.id)).toEqual(["wl", "drums"]);
  });

  it("counts every unfilled slot, which is the point of the screen", () => {
    const m = buildMatrix(plans, positions, assignments);
    // 2 positions x 2 dates = 4 cells; only wl/p1 is filled.
    expect(m.holes).toBe(3);
  });

  it("marks a declined-and-unreplaced slot as needing attention, not merely empty", () => {
    const m = buildMatrix(plans, positions, assignments);
    const drumsRow = m.rows[1];
    expect(drumsRow[0].isHole).toBe(true);
    expect(drumsRow[0].needsAttention).toBe(true); // somebody declined
    expect(drumsRow[1].isHole).toBe(true);
    expect(drumsRow[1].needsAttention).toBe(false); // nobody was ever asked
  });

  it("treats a pending reply as filled — the scheduler has done their part", () => {
    const m = buildMatrix(plans, positions, [
      { plan_id: "p2", position_id: "drums", person_id: "dana", status: "pending" },
    ]);
    expect(m.rows[1][1].isHole).toBe(false);
  });

  it("copes with no plans and no positions", () => {
    expect(buildMatrix([], positions, []).holes).toBe(0);
    expect(buildMatrix(plans, [], []).rows).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// CCLI usage
// ---------------------------------------------------------------------------
function use(songId: string, serviceDate: string, title = songId): UsageInput {
  return {
    songId,
    title,
    ccliNumber: `ccli-${songId}`,
    author: "A Writer",
    copyrightHolder: "A Publisher",
    serviceDate,
  };
}

describe("aggregateCcliUsage", () => {
  const uses = [
    use("s1", "2026-01-04"),
    use("s1", "2026-02-01"),
    use("s1", "2026-03-29"),
    use("s2", "2026-02-01"),
    use("s3", "2025-12-28"), // before the range
    use("s4", "2026-04-05"), // after the range
  ];
  const q1 = { from: "2026-01-01", to: "2026-03-31" };

  it("counts uses inside an inclusive range and drops what falls outside", () => {
    const rows = aggregateCcliUsage(uses, q1);
    expect(rows.map((r) => r.songId)).toEqual(["s1", "s2"]);
    expect(rows[0].timesUsed).toBe(3);
    expect(rows[1].timesUsed).toBe(1);
  });

  it("includes songs used exactly on the boundary dates", () => {
    const rows = aggregateCcliUsage([use("s1", "2026-01-01"), use("s2", "2026-03-31")], q1);
    expect(rows).toHaveLength(2);
  });

  it("counts a song used twice in ONE service once, which is what CCLI asks", () => {
    const rows = aggregateCcliUsage([use("s1", "2026-02-01"), use("s1", "2026-02-01")], q1);
    expect(rows[0].timesUsed).toBe(1);
    expect(rows[0].dates).toEqual(["2026-02-01"]);
  });

  it("lists the dates ascending and reports the most recent", () => {
    const rows = aggregateCcliUsage(uses, q1);
    expect(rows[0].dates).toEqual(["2026-01-04", "2026-02-01", "2026-03-29"]);
    expect(rows[0].lastUsed).toBe("2026-03-29");
  });

  it("sorts most-used first, then by title", () => {
    const rows = aggregateCcliUsage(
      [
        use("b", "2026-01-04", "Bravo"),
        use("a", "2026-01-04", "Alpha"),
        use("c", "2026-01-04", "Charlie"),
        use("c", "2026-01-11", "Charlie"),
      ],
      q1,
    );
    expect(rows.map((r) => r.title)).toEqual(["Charlie", "Alpha", "Bravo"]);
  });

  it("carries the fields a church has to file", () => {
    const row = aggregateCcliUsage(uses, q1)[0];
    expect(row.ccliNumber).toBe("ccli-s1");
    expect(row.author).toBe("A Writer");
    expect(row.copyrightHolder).toBe("A Publisher");
  });

  it("tolerates a timestamp where a date was expected", () => {
    const rows = aggregateCcliUsage([use("s1", "2026-02-01T10:30:00Z")], q1);
    expect(rows[0].dates).toEqual(["2026-02-01"]);
  });

  it("returns nothing for an empty range or empty input", () => {
    expect(aggregateCcliUsage([], q1)).toEqual([]);
    expect(aggregateCcliUsage(uses, { from: "2026-06-01", to: "2026-06-30" })).toEqual([]);
  });

  it("produces CSV rows with a header", () => {
    const csv = ccliUsageCsvRows(aggregateCcliUsage([use("s1", "2026-01-04")], q1));
    expect(csv[0]).toEqual([
      "Song",
      "CCLI number",
      "Author",
      "Copyright holder",
      "Times used",
      "Dates",
    ]);
    expect(csv[1]).toEqual(["s1", "ccli-s1", "A Writer", "A Publisher", "1", "2026-01-04"]);
  });
});

describe("usageBySong", () => {
  it("gives the library its count and last-used date, over all time", () => {
    const map = usageBySong([
      use("s1", "2020-01-05"),
      use("s1", "2026-03-01"),
      use("s2", "2026-01-01"),
    ]);
    expect(map.get("s1")).toEqual({ count: 2, last: "2026-03-01" });
    expect(map.get("s2")).toEqual({ count: 1, last: "2026-01-01" });
    expect(map.get("never-used")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
describe("searchSongs", () => {
  const songs = [
    {
      id: "1",
      title: "Great Is Thy Faithfulness",
      author: "Chisholm",
      ccli_number: "18723",
      themes: ["faithfulness", "morning"],
      alternate_titles: ["Morning By Morning"],
    },
    { id: "2", title: "Cornerstone", author: "Hillsong", ccli_number: "6158927", themes: ["hope"] },
  ];

  it("matches on title, alternate title, author, CCLI number and theme", () => {
    expect(searchSongs(songs, "faithful").map((s) => s.id)).toEqual(["1"]);
    expect(searchSongs(songs, "morning by").map((s) => s.id)).toEqual(["1"]);
    expect(searchSongs(songs, "hillsong").map((s) => s.id)).toEqual(["2"]);
    expect(searchSongs(songs, "6158927").map((s) => s.id)).toEqual(["2"]);
    expect(searchSongs(songs, "hope").map((s) => s.id)).toEqual(["2"]);
  });

  it("ignores case and surrounding space", () => {
    expect(searchSongs(songs, "  CORNERSTONE ").map((s) => s.id)).toEqual(["2"]);
  });

  it("returns everything for a blank query", () => {
    expect(searchSongs(songs, "   ")).toHaveLength(2);
  });

  it("cannot match by straddling two fields", () => {
    // "Chisholm 18723" is author + CCLI adjacent; it must not match.
    expect(searchSongs(songs, "chisholm 18723")).toEqual([]);
  });

  it("copes with missing optional fields", () => {
    expect(searchSongs([{ id: "3", title: "Bare" }], "bare")).toHaveLength(1);
  });
});
