// Multi-site campuses: pure scoping logic.
//
// Campuses are an OPTIONAL DIMENSION inside one church's database — not a
// tenant boundary. See the migration header; the framing matters, because the
// rule that falls out of it governs this whole file:
//
//   NULL CAMPUS MEANS CHURCH-WIDE. A row with no campus belongs to everyone.
//
// That single rule is what makes the feature a no-op when it is switched off:
// with no campuses in use every row is church-wide, every filter passes, and a
// single-campus church cannot tell this shipped. `campuses.test.ts` asserts
// that explicitly rather than assuming it.

export interface Campus {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  service_times: string | null;
  timezone: string | null;
  phone: string | null;
  email: string | null;
  contact_name: string | null;
  is_active: boolean;
  sort_order: number;
}

/** What the admin campus switcher is currently set to. */
export type CampusSelection = { kind: "all" } | { kind: "one"; campusId: string };

export const ALL_CAMPUSES: CampusSelection = { kind: "all" };

/** Where the member's chosen campus is remembered between visits. */
export const CAMPUS_STORAGE_KEY = "church.campus";

export function activeCampuses(campuses: Campus[]): Campus[] {
  return campuses
    .filter((c) => c.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}

export function campusById(campuses: Campus[], id: string | null): Campus | null {
  if (!id) return null;
  return campuses.find((c) => c.id === id) ?? null;
}

export function campusBySlug(campuses: Campus[], slug: string | null): Campus | null {
  if (!slug) return null;
  return campuses.find((c) => c.slug === slug) ?? null;
}

// ---------------------------------------------------------------------------
// Is multi-site actually in play?
// ---------------------------------------------------------------------------
/**
 * Should any campus UI appear at all?
 *
 * Two conditions, both required: the church has paid for the tier (the flag),
 * and they have actually set up more than one campus. A church with the flag on
 * and a single campus gets no switcher and no pickers either — a chooser with
 * one option is noise.
 */
export function multiSiteIsLive(flagEnabled: boolean, campuses: Campus[]): boolean {
  return flagEnabled && activeCampuses(campuses).length > 1;
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
export interface CampusScoped {
  campus_id?: string | null;
}

/**
 * Filter a list to a campus selection.
 *
 * Church-wide rows (no campus) are ALWAYS included, whatever is selected. A
 * church-wide announcement is for the north campus too, and hiding it while
 * "North" is selected would quietly lose information.
 *
 * When multi-site is not live this is the identity function — which is the
 * flag-off guarantee in one line.
 */
export function filterByCampus<T extends CampusScoped>(
  rows: T[],
  selection: CampusSelection,
  live = true,
): T[] {
  if (!live || selection.kind === "all") return rows;
  return rows.filter((r) => !r.campus_id || r.campus_id === selection.campusId);
}

/** The same rule for one row, for a guard rather than a list. */
export function rowInCampus(row: CampusScoped, selection: CampusSelection, live = true): boolean {
  if (!live || selection.kind === "all") return true;
  return !row.campus_id || row.campus_id === selection.campusId;
}

/** Rows belonging to this campus ALONE, excluding church-wide ones. */
export function onlyThisCampus<T extends CampusScoped>(rows: T[], campusId: string): T[] {
  return rows.filter((r) => r.campus_id === campusId);
}

// ---------------------------------------------------------------------------
// Staff scoping
// ---------------------------------------------------------------------------
export interface StaffScope {
  /** Campus ids this person is limited to. EMPTY means every campus. */
  campusIds: string[];
}

/** Exactly two cases, as specified: all-campus, or an explicit list. */
export function isRestricted(scope: StaffScope): boolean {
  return scope.campusIds.length > 0;
}

/** May this person see a row with this campus? Mirrors `can_see_campus` in SQL. */
export function canSeeCampus(scope: StaffScope, campusId: string | null): boolean {
  if (!campusId) return true; // church-wide
  if (!isRestricted(scope)) return true; // all-campus access
  return scope.campusIds.includes(campusId);
}

/** The campuses this person may choose between in the switcher. */
export function selectableCampuses(campuses: Campus[], scope: StaffScope): Campus[] {
  const active = activeCampuses(campuses);
  return isRestricted(scope) ? active.filter((c) => scope.campusIds.includes(c.id)) : active;
}

/**
 * What the switcher should start on.
 *
 * Somebody scoped to exactly one campus starts there and is given no "all"
 * option — offering a choice they cannot make is worse than offering none.
 */
export function defaultSelection(campuses: Campus[], scope: StaffScope): CampusSelection {
  const selectable = selectableCampuses(campuses, scope);
  if (isRestricted(scope) && selectable.length === 1) {
    return { kind: "one", campusId: selectable[0].id };
  }
  return ALL_CAMPUSES;
}

/** May this person choose "All campuses"? Only if they are unrestricted. */
export function canSelectAll(scope: StaffScope): boolean {
  return !isRestricted(scope);
}

/**
 * Resolve a remembered or requested selection against what this person may
 * actually see. A stale id — a campus that was deleted, or one they have since
 * been scoped out of — falls back rather than showing an empty screen.
 */
export function resolveSelection(
  requested: CampusSelection | null,
  campuses: Campus[],
  scope: StaffScope,
): CampusSelection {
  if (!requested) return defaultSelection(campuses, scope);
  if (requested.kind === "all") {
    return canSelectAll(scope) ? ALL_CAMPUSES : defaultSelection(campuses, scope);
  }
  const allowed = selectableCampuses(campuses, scope);
  return allowed.some((c) => c.id === requested.campusId)
    ? requested
    : defaultSelection(campuses, scope);
}

// ---------------------------------------------------------------------------
// What a campus shows the public
// ---------------------------------------------------------------------------
/** A campus's own service times, falling back to the church's. */
export function serviceTimesFor(campus: Campus | null, churchServiceTimes: string[]): string[] {
  const raw = campus?.service_times?.trim();
  if (!raw) return churchServiceTimes;
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A campus's own timezone, falling back to the church's. */
export function timezoneFor(campus: Campus | null, churchTimezone: string): string {
  const tz = campus?.timezone?.trim();
  return tz || churchTimezone;
}

/** A campus's own address, falling back to the church's. */
export function addressFor(campus: Campus | null, churchAddress: string): string {
  return campus?.address?.trim() || churchAddress;
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------
export interface CampusBreakdownRow {
  campusId: string | null;
  campusName: string;
  count: number;
  totalCents: number;
}

/**
 * Group rows by campus for a report. Church-wide rows are reported under their
 * own heading rather than being spread across the campuses or dropped — a
 * church reconciling giving by campus needs the unattributed total to be
 * visible, not missing.
 */
export function groupByCampus<T extends CampusScoped>(
  rows: T[],
  campuses: Campus[],
  amountOf: (row: T) => number = () => 0,
): CampusBreakdownRow[] {
  const byId = new Map(campuses.map((c) => [c.id, c.name]));
  const out = new Map<string, CampusBreakdownRow>();
  for (const row of rows) {
    const key = row.campus_id ?? "";
    let entry = out.get(key);
    if (!entry) {
      entry = {
        campusId: row.campus_id ?? null,
        campusName: row.campus_id ? (byId.get(row.campus_id) ?? "Unknown campus") : "Church-wide",
        count: 0,
        totalCents: 0,
      };
      out.set(key, entry);
    }
    entry.count += 1;
    entry.totalCents += amountOf(row);
  }
  return [...out.values()].sort((a, b) => {
    // Church-wide last: it is a footnote to the campuses, not one of them.
    if (a.campusId === null) return 1;
    if (b.campusId === null) return -1;
    return a.campusName.localeCompare(b.campusName);
  });
}
