// Background checks: pure status logic shared by the admin page, the
// contact card, the Serve pages, the expiry reminder job and the tests.

export type StoredStatus = "pending" | "cleared" | "not_cleared";
export type EffectiveStatus = StoredStatus | "expired" | "none";

export interface BackgroundCheckLike {
  status: StoredStatus;
  checked_on: string | null;
  expires_on: string | null;
}

export const STATUS_LABELS: Record<EffectiveStatus, string> = {
  none: "No check on file",
  pending: "In progress",
  cleared: "Cleared",
  expired: "Expired",
  not_cleared: "Not cleared",
};

/** Mirrors background_check_effective_status() in the database. */
export function effectiveStatus(
  row: BackgroundCheckLike | null | undefined,
  today = new Date(),
): EffectiveStatus {
  if (!row) return "none";
  if (row.status === "cleared" && row.expires_on && row.expires_on < isoDate(today))
    return "expired";
  return row.status;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Whole days from today until `expires_on` (negative when past), or null. */
export function daysUntilExpiry(row: BackgroundCheckLike, today = new Date()): number | null {
  if (!row.expires_on) return null;
  const a = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const [y, m, d] = row.expires_on.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86_400_000);
}

/** Cleared checks that lapse within `days` days (0 = today), not yet expired. */
export function expiresWithin(row: BackgroundCheckLike, days: number, today = new Date()): boolean {
  if (row.status !== "cleared") return false;
  const n = daysUntilExpiry(row, today);
  return n != null && n >= 0 && n <= days;
}

/** The default renewal date: `years` after the check date. */
export function defaultExpiry(checkedOn: string, years = 3): string {
  const [y, m, d] = checkedOn.split("-").map(Number);
  return isoDate(new Date(Date.UTC(y + years, m - 1, d)));
}

/**
 * Which people the daily reminder should mention today. It fires on exact
 * milestones (30, 14, 7 days before, and the day after expiry) so a daily job
 * never nags twice about the same person for the same reason.
 */
export const REMINDER_MILESTONES = [30, 14, 7, -1] as const;

export function reminderMilestone(row: BackgroundCheckLike, today = new Date()): number | null {
  if (row.status !== "cleared") return null;
  const n = daysUntilExpiry(row, today);
  if (n == null) return null;
  return (REMINDER_MILESTONES as readonly number[]).includes(n) ? n : null;
}

export function milestoneLabel(days: number): string {
  if (days < 0) return "expired yesterday";
  if (days === 0) return "expires today";
  return `expires in ${days} days`;
}

/** Sort for the admin list: expired, then soonest expiry, then pending, then the rest. */
export function sortForList<T extends BackgroundCheckLike & { name: string }>(
  rows: T[],
  today = new Date(),
): T[] {
  const rank = (r: T) => {
    const s = effectiveStatus(r, today);
    if (s === "expired") return 0;
    if (s === "cleared" && expiresWithin(r, 60, today)) return 1;
    if (s === "pending") return 2;
    if (s === "not_cleared") return 3;
    return 4;
  };
  return [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.expires_on ?? "9999").localeCompare(b.expires_on ?? "9999") ||
      a.name.localeCompare(b.name),
  );
}

/** Can this person be scheduled into a role that requires a check? */
export function canServeWithChildren(status: EffectiveStatus): boolean {
  return status === "cleared";
}
