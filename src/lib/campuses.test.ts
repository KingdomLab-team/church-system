import { describe, expect, it } from "vitest";
import {
  activeCampuses,
  addressFor,
  ALL_CAMPUSES,
  campusById,
  campusBySlug,
  canSeeCampus,
  canSelectAll,
  defaultSelection,
  filterByCampus,
  groupByCampus,
  isRestricted,
  multiSiteIsLive,
  onlyThisCampus,
  resolveSelection,
  rowInCampus,
  selectableCampuses,
  serviceTimesFor,
  timezoneFor,
  type Campus,
} from "./campuses";

function campus(over: Partial<Campus> & { id: string }): Campus {
  return {
    name: over.id.toUpperCase(),
    slug: over.id,
    address: null,
    service_times: null,
    timezone: null,
    phone: null,
    email: null,
    contact_name: null,
    is_active: true,
    sort_order: 0,
    ...over,
  };
}

const north = campus({ id: "north", name: "North Campus", sort_order: 0 });
const south = campus({ id: "south", name: "South Campus", sort_order: 1 });
const closed = campus({ id: "old", name: "Old Campus", is_active: false, sort_order: 2 });
const all = [south, north, closed];

// ---------------------------------------------------------------------------
// THE flag-off guarantee. A single-campus church must not be able to tell that
// any of this shipped — so it gets its own block, first.
// ---------------------------------------------------------------------------
describe("with multi-site switched off", () => {
  const rows = [
    { id: "a", campus_id: null },
    { id: "b", campus_id: null },
    { id: "c", campus_id: null },
  ];

  it("is not live, whatever the flag says, until there are two campuses", () => {
    expect(multiSiteIsLive(false, [])).toBe(false);
    expect(multiSiteIsLive(false, all)).toBe(false);
    // Flag on, one campus: still nothing to choose between.
    expect(multiSiteIsLive(true, [north])).toBe(false);
    expect(multiSiteIsLive(true, [north, closed])).toBe(false);
    expect(multiSiteIsLive(true, all)).toBe(true);
  });

  it("filters nothing — the filter is the identity function", () => {
    expect(filterByCampus(rows, ALL_CAMPUSES, false)).toEqual(rows);
    expect(filterByCampus(rows, { kind: "one", campusId: "north" }, false)).toEqual(rows);
  });

  it("lets every row through the per-row guard", () => {
    for (const row of rows) {
      expect(rowInCampus(row, { kind: "one", campusId: "north" }, false)).toBe(true);
    }
  });

  it("leaves everybody unrestricted and able to see everything", () => {
    const scope = { campusIds: [] };
    expect(isRestricted(scope)).toBe(false);
    expect(canSeeCampus(scope, null)).toBe(true);
    expect(canSeeCampus(scope, "north")).toBe(true);
    expect(canSelectAll(scope)).toBe(true);
    expect(defaultSelection([], scope)).toEqual(ALL_CAMPUSES);
  });

  it("falls back to the church's own details everywhere", () => {
    expect(serviceTimesFor(null, ["Sunday · 10:30 AM"])).toEqual(["Sunday · 10:30 AM"]);
    expect(timezoneFor(null, "America/Denver")).toBe("America/Denver");
    expect(addressFor(null, "100 Main Street")).toBe("100 Main Street");
  });
});

// ---------------------------------------------------------------------------
// Campus lists
// ---------------------------------------------------------------------------
describe("campus lists", () => {
  it("hides inactive campuses and orders by sort order, then name", () => {
    expect(activeCampuses(all).map((c) => c.id)).toEqual(["north", "south"]);
  });

  it("looks a campus up by id or slug, and copes with a stale one", () => {
    expect(campusById(all, "north")?.name).toBe("North Campus");
    expect(campusById(all, "gone")).toBeNull();
    expect(campusById(all, null)).toBeNull();
    expect(campusBySlug(all, "south")?.id).toBe("south");
    expect(campusBySlug(all, "nope")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
describe("filterByCampus", () => {
  const rows = [
    { id: "churchwide", campus_id: null },
    { id: "n", campus_id: "north" },
    { id: "s", campus_id: "south" },
  ];

  it("returns everything when All campuses is selected", () => {
    expect(filterByCampus(rows, ALL_CAMPUSES).map((r) => r.id)).toEqual(["churchwide", "n", "s"]);
  });

  it("ALWAYS keeps church-wide rows alongside the campus's own", () => {
    // The church picnic is for the north campus too.
    expect(filterByCampus(rows, { kind: "one", campusId: "north" }).map((r) => r.id)).toEqual([
      "churchwide",
      "n",
    ]);
  });

  it("excludes another campus's rows", () => {
    expect(filterByCampus(rows, { kind: "one", campusId: "north" }).map((r) => r.id)).not.toContain(
      "s",
    );
  });

  it("can narrow to one campus alone, excluding church-wide, when a report needs it", () => {
    expect(onlyThisCampus(rows, "north").map((r) => r.id)).toEqual(["n"]);
  });

  it("treats a missing campus_id the same as an explicit null", () => {
    const noColumn: { id: string; campus_id?: string | null }[] = [{ id: "x" }];
    expect(filterByCampus(noColumn, { kind: "one", campusId: "north" })).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Staff scoping — exactly two cases
// ---------------------------------------------------------------------------
describe("staff scoping", () => {
  const unrestricted = { campusIds: [] };
  const northOnly = { campusIds: ["north"] };
  const both = { campusIds: ["north", "south"] };

  it("has exactly two cases: all-campus, or an explicit list", () => {
    expect(isRestricted(unrestricted)).toBe(false);
    expect(isRestricted(northOnly)).toBe(true);
    expect(isRestricted(both)).toBe(true);
  });

  it("always allows church-wide rows, even for a restricted person", () => {
    expect(canSeeCampus(northOnly, null)).toBe(true);
  });

  it("keeps a restricted person out of another campus", () => {
    expect(canSeeCampus(northOnly, "north")).toBe(true);
    expect(canSeeCampus(northOnly, "south")).toBe(false);
    expect(canSeeCampus(both, "south")).toBe(true);
  });

  it("offers only the campuses somebody may actually pick", () => {
    expect(selectableCampuses(all, unrestricted).map((c) => c.id)).toEqual(["north", "south"]);
    expect(selectableCampuses(all, northOnly).map((c) => c.id)).toEqual(["north"]);
  });

  it("offers 'All campuses' only to somebody who is not restricted", () => {
    expect(canSelectAll(unrestricted)).toBe(true);
    expect(canSelectAll(northOnly)).toBe(false);
  });

  it("starts somebody scoped to one campus on that campus, not on a choice they cannot make", () => {
    expect(defaultSelection(all, northOnly)).toEqual({ kind: "one", campusId: "north" });
    expect(defaultSelection(all, unrestricted)).toEqual(ALL_CAMPUSES);
    // Scoped to two: they do get to see both together.
    expect(defaultSelection(all, both)).toEqual(ALL_CAMPUSES);
  });
});

describe("resolveSelection", () => {
  const unrestricted = { campusIds: [] };
  const northOnly = { campusIds: ["north"] };

  it("keeps a valid remembered choice", () => {
    expect(resolveSelection({ kind: "one", campusId: "south" }, all, unrestricted)).toEqual({
      kind: "one",
      campusId: "south",
    });
  });

  it("falls back when the remembered campus no longer exists", () => {
    expect(resolveSelection({ kind: "one", campusId: "deleted" }, all, unrestricted)).toEqual(
      ALL_CAMPUSES,
    );
  });

  it("falls back when somebody has been scoped out of their remembered campus", () => {
    // They used to be able to pick South; now they cannot.
    expect(resolveSelection({ kind: "one", campusId: "south" }, all, northOnly)).toEqual({
      kind: "one",
      campusId: "north",
    });
  });

  it("refuses 'All campuses' to a restricted person, even if it was remembered", () => {
    expect(resolveSelection(ALL_CAMPUSES, all, northOnly)).toEqual({
      kind: "one",
      campusId: "north",
    });
  });

  it("uses the default when nothing was remembered", () => {
    expect(resolveSelection(null, all, unrestricted)).toEqual(ALL_CAMPUSES);
    expect(resolveSelection(null, all, northOnly)).toEqual({ kind: "one", campusId: "north" });
  });
});

// ---------------------------------------------------------------------------
// What a campus shows
// ---------------------------------------------------------------------------
describe("per-campus details", () => {
  const withOwn = campus({
    id: "north",
    service_times: "Sunday · 9:00 AM\nSunday · 11:00 AM",
    timezone: "America/Chicago",
    address: "1 North Road",
  });

  it("uses the campus's own details when it has them", () => {
    expect(serviceTimesFor(withOwn, ["Sunday · 10:30 AM"])).toEqual([
      "Sunday · 9:00 AM",
      "Sunday · 11:00 AM",
    ]);
    expect(timezoneFor(withOwn, "America/Denver")).toBe("America/Chicago");
    expect(addressFor(withOwn, "100 Main Street")).toBe("1 North Road");
  });

  it("falls back to the church's when a campus leaves them blank", () => {
    const blank = campus({ id: "x", service_times: "   ", timezone: "  ", address: "" });
    expect(serviceTimesFor(blank, ["Sunday · 10:30 AM"])).toEqual(["Sunday · 10:30 AM"]);
    expect(timezoneFor(blank, "America/Denver")).toBe("America/Denver");
    expect(addressFor(blank, "100 Main Street")).toBe("100 Main Street");
  });
});

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------
describe("groupByCampus", () => {
  const gifts = [
    { campus_id: "north", cents: 5000 },
    { campus_id: "north", cents: 2500 },
    { campus_id: "south", cents: 1000 },
    { campus_id: null, cents: 9900 },
  ];

  it("totals by campus", () => {
    const rows = groupByCampus(gifts, all, (g) => g.cents);
    expect(rows.map((r) => [r.campusName, r.count, r.totalCents])).toEqual([
      ["North Campus", 2, 7500],
      ["South Campus", 1, 1000],
      ["Church-wide", 1, 9900],
    ]);
  });

  it("reports unattributed rows under their own heading rather than losing them", () => {
    const rows = groupByCampus(gifts, all, (g) => g.cents);
    const churchWide = rows.find((r) => r.campusId === null);
    expect(churchWide?.totalCents).toBe(9900);
    // …and last, because it is a footnote to the campuses, not one of them.
    expect(rows[rows.length - 1].campusId).toBeNull();
  });

  it("names a campus that has since been deleted rather than showing a bare id", () => {
    const rows = groupByCampus([{ campus_id: "gone" }], all);
    expect(rows[0].campusName).toBe("Unknown campus");
  });

  it("counts rows when there is no amount to total", () => {
    expect(groupByCampus([{ campus_id: "north" }, { campus_id: "north" }], all)[0]).toMatchObject({
      count: 2,
      totalCents: 0,
    });
  });

  it("returns nothing for nothing", () => {
    expect(groupByCampus([], all)).toEqual([]);
  });
});
