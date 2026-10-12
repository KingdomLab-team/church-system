// Service attendance: the headcount somebody takes on Sunday.
//
// Reports only ever counted children's check-in, so attendance trends missed
// most of the congregation — a church could look like it was shrinking because
// fewer toddlers came. This adds the count of everybody else.
//
// Deliberately simple. A date, a service name, and four numbers. The person
// doing this is standing at the back of a room on a Sunday morning with a
// phone in one hand, and anything more elaborate does not get filled in at all.

export interface AttendanceRow {
  id: string;
  service_date: string; // YYYY-MM-DD
  service_name: string;
  campus_id?: string | null;
  adults: number;
  children: number;
  youth: number;
  online: number;
  children_from_checkin?: boolean;
  notes?: string | null;
}

export const ATTENDANCE_CATEGORIES = ["adults", "youth", "children", "online"] as const;
export type AttendanceCategory = (typeof ATTENDANCE_CATEGORIES)[number];

export const ATTENDANCE_CATEGORY_LABELS: Record<AttendanceCategory, string> = {
  adults: "Adults",
  youth: "Youth",
  children: "Children",
  online: "Online",
};

/** Everybody physically in the building. Online is counted, but counted apart. */
export function inPersonTotal(row: Pick<AttendanceRow, "adults" | "youth" | "children">): number {
  return Math.max(0, row.adults) + Math.max(0, row.youth) + Math.max(0, row.children);
}

/** Everybody, in the room or watching. */
export function totalAttendance(row: AttendanceRow): number {
  return inPersonTotal(row) + Math.max(0, row.online);
}

/**
 * Merge the children's check-in count into a row that asked for it.
 *
 * A church that already checks children in should not have to count them
 * twice. When `children_from_checkin` is set, the typed number is ignored and
 * the check-in count wins — so the two can never disagree on a report.
 */
export function applyCheckinCount(row: AttendanceRow, checkedInChildren: number): AttendanceRow {
  if (!row.children_from_checkin) return row;
  return { ...row, children: Math.max(0, checkedInChildren) };
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------
export interface AttendancePoint {
  date: string;
  /** Everybody in the building, across every service that day. */
  inPerson: number;
  online: number;
  total: number;
  adults: number;
  youth: number;
  children: number;
  /**
   * Children's check-in for that date, kept as its OWN series rather than
   * folded into `children`. A church watching its children's ministry needs
   * that line to stay legible even once the congregation total exists.
   */
  checkedInChildren: number;
  /** How many separate services were counted that day. */
  services: number;
}

/**
 * One point per date, summing every service that day.
 *
 * Two services of 100 is a congregation of 200, not an average of 100 — a
 * church adding a second service must not appear to have halved.
 */
export function attendanceSeries(
  rows: AttendanceRow[],
  checkinByDate: Record<string, number> = {},
): AttendancePoint[] {
  const byDate = new Map<string, AttendancePoint>();
  for (const row of rows) {
    const date = row.service_date.slice(0, 10);
    let point = byDate.get(date);
    if (!point) {
      point = {
        date,
        inPerson: 0,
        online: 0,
        total: 0,
        adults: 0,
        youth: 0,
        children: 0,
        checkedInChildren: checkinByDate[date] ?? 0,
        services: 0,
      };
      byDate.set(date, point);
    }
    point.adults += Math.max(0, row.adults);
    point.youth += Math.max(0, row.youth);
    point.children += Math.max(0, row.children);
    point.online += Math.max(0, row.online);
    point.inPerson += inPersonTotal(row);
    point.total += totalAttendance(row);
    point.services += 1;
  }

  // Dates with a check-in count but no headcount still deserve a point: the
  // children's line must not vanish on a Sunday nobody counted the adults.
  for (const [date, count] of Object.entries(checkinByDate)) {
    if (!byDate.has(date)) {
      byDate.set(date, {
        date,
        inPerson: 0,
        online: 0,
        total: 0,
        adults: 0,
        youth: 0,
        children: 0,
        checkedInChildren: count,
        services: 0,
      });
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface AttendanceSummary {
  sundays: number;
  averageInPerson: number;
  averageOnline: number;
  averageTotal: number;
  highest: AttendancePoint | null;
  lowest: AttendancePoint | null;
}

/**
 * Averages over the series.
 *
 * Dates where nobody was counted are excluded from the average rather than
 * counted as zero. A Sunday somebody forgot to count is missing data, and
 * treating it as an empty church would drag the trend down and make the number
 * useless — which is how attendance reports lose a church's trust.
 */
export function summarizeAttendance(points: AttendancePoint[]): AttendanceSummary {
  const counted = points.filter((p) => p.services > 0);
  if (counted.length === 0) {
    return {
      sundays: 0,
      averageInPerson: 0,
      averageOnline: 0,
      averageTotal: 0,
      highest: null,
      lowest: null,
    };
  }
  const sum = (pick: (p: AttendancePoint) => number) => counted.reduce((n, p) => n + pick(p), 0);
  const sorted = [...counted].sort((a, b) => a.total - b.total);
  return {
    sundays: counted.length,
    averageInPerson: Math.round(sum((p) => p.inPerson) / counted.length),
    averageOnline: Math.round(sum((p) => p.online) / counted.length),
    averageTotal: Math.round(sum((p) => p.total) / counted.length),
    highest: sorted[sorted.length - 1],
    lowest: sorted[0],
  };
}

/** CSV rows for the attendance export, header first. */
export function attendanceCsvRows(points: AttendancePoint[]): string[][] {
  return [
    ["Date", "Adults", "Youth", "Children", "In person", "Online", "Total", "Children checked in"],
    ...points.map((p) => [
      p.date,
      String(p.adults),
      String(p.youth),
      String(p.children),
      String(p.inPerson),
      String(p.online),
      String(p.total),
      String(p.checkedInChildren),
    ]),
  ];
}

/** A blank row for the entry screen, dated today in the church's own day. */
export function blankAttendance(dayKey: string, serviceName = "Sunday Service"): AttendanceRow {
  return {
    id: "",
    service_date: dayKey,
    service_name: serviceName,
    campus_id: null,
    adults: 0,
    children: 0,
    youth: 0,
    online: 0,
    children_from_checkin: false,
    notes: null,
  };
}
