// Pure giving helpers shared by the public Give page, the app, and tests.

export const GIVING_MIN_CENTS = 100; // $1.00
export const GIVING_MAX_CENTS = 5_000_000; // $50,000

export const GIVING_PRESETS_DOLLARS = [25, 50, 100, 250];
export const DEFAULT_FUNDS = ["General Fund", "Missions", "Building Fund", "Benevolence"];

/**
 * How a gift is settling.
 *
 *   succeeded  the money arrived. Card gifts are this immediately.
 *   pending    taken but not settled. ACH takes a few days to clear.
 *   failed     it did not arrive — insufficient funds, a closed account.
 *
 * Only `succeeded` counts towards anything a giver is told, and towards
 * anything printed on a tax statement.
 */
export type DonationStatus = "pending" | "succeeded" | "failed";

export const DONATION_STATUS_LABELS: Record<DonationStatus, string> = {
  pending: "Processing",
  succeeded: "Received",
  failed: "Did not go through",
};

export interface DonationLike {
  id: string;
  amount_cents: number;
  fund: string;
  is_recurring: boolean;
  donated_at: string;
  /**
   * A database text column, so it arrives as a plain string. Absent on rows
   * that predate bank transfers, which were all settled cards — so a missing
   * status reads as 'succeeded'. See `donationStatus`.
   */
  status?: string | null;
  payment_method?: string | null;
  failure_reason?: string | null;
}

/** A missing status means a settled card gift, from before ACH existed. */
export function donationStatus(d: { status?: string | null }): DonationStatus {
  const s = (d.status ?? "").trim().toLowerCase();
  if (s === "pending" || s === "failed" || s === "succeeded") return s;
  // Nothing at all means a card gift from before bank transfers existed, and
  // every one of those settled. Anything else is a value this code does not
  // understand — and treating money it cannot explain as "arrived" is the one
  // answer that ends up on somebody's tax return.
  return s === "" ? "succeeded" : "pending";
}

/**
 * Does this gift count?
 *
 * The single most important predicate in this file. A pending ACH gift has not
 * arrived and a failed one never will, so neither belongs in a total a giver is
 * shown — and above all neither belongs on a year-end statement, where counting
 * money the giver never actually gave is a tax problem for them.
 */
export function countsTowardGiving(d: { status?: string | null }): boolean {
  return donationStatus(d) === "succeeded";
}

/** Gifts that have settled. Everything that totals money starts here. */
export function settledOnly<T extends DonationLike>(rows: T[]): T[] {
  return rows.filter(countsTowardGiving);
}

/** Gifts on their way, so a giver can see their bank transfer is in progress. */
export function pendingOnly<T extends DonationLike>(rows: T[]): T[] {
  return rows.filter((d) => donationStatus(d) === "pending");
}

export function failedOnly<T extends DonationLike>(rows: T[]): T[] {
  return rows.filter((d) => donationStatus(d) === "failed");
}

export function fmtMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Parse a typed dollar amount ("25", "25.50", "$1,000") into cents, or null. */
export function parseDollarsToCents(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return Number.isFinite(cents) ? cents : null;
}

export function isValidGiftCents(cents: number | null): cents is number {
  return cents != null && cents >= GIVING_MIN_CENTS && cents <= GIVING_MAX_CENTS;
}

export interface YearSummary {
  year: number;
  total_cents: number;
  count: number;
  by_fund: Array<{ fund: string; total_cents: number; count: number }>;
  donations: DonationLike[];
  /** Gifts in this year that have not settled, reported but never totalled. */
  pending_cents: number;
  pending_count: number;
  failed_count: number;
}

/**
 * Group donations into a year's statement: totals, per-fund breakdown, rows.
 *
 * ONLY SETTLED GIFTS ARE COUNTED. Pending and failed gifts are reported
 * separately so a church can see them, and are excluded from every total and
 * from the rows a statement prints. This is the tax-correctness rule, and it
 * lives here rather than at each call site so it cannot be forgotten at one.
 */
export function summarizeYear<T extends DonationLike>(
  rows: T[],
  year: number,
): YearSummary & { donations: T[] } {
  const inYear = rows.filter((d) => new Date(d.donated_at).getFullYear() === year);
  const donations = settledOnly(inYear).sort((a, b) => a.donated_at.localeCompare(b.donated_at));
  const pending = pendingOnly(inYear);
  const funds = new Map<string, { total_cents: number; count: number }>();
  let total = 0;
  for (const d of donations) {
    total += d.amount_cents;
    const f = funds.get(d.fund) ?? { total_cents: 0, count: 0 };
    f.total_cents += d.amount_cents;
    f.count += 1;
    funds.set(d.fund, f);
  }
  return {
    year,
    total_cents: total,
    count: donations.length,
    by_fund: Array.from(funds.entries())
      .map(([fund, v]) => ({ fund, ...v }))
      .sort((a, b) => b.total_cents - a.total_cents),
    donations,
    pending_cents: pending.reduce((n, d) => n + d.amount_cents, 0),
    pending_count: pending.length,
    failed_count: failedOnly(inYear).length,
  };
}

/** Years that have at least one SETTLED gift, newest first. */
export function givingYears(rows: DonationLike[]): number[] {
  rows = settledOnly(rows);
  return Array.from(new Set(rows.map((d) => new Date(d.donated_at).getFullYear()))).sort(
    (a, b) => b - a,
  );
}

export function ytdTotal(rows: DonationLike[], now = new Date()): number {
  return summarizeYear(rows, now.getFullYear()).total_cents;
}

/**
 * Compact dollar labels for a chart axis. Rounding everything to thousands
 * printed "$0k" on every tick for a church whose weekly giving is under a
 * thousand dollars, which is most of them.
 */
export function formatAxisDollars(dollars: number): string {
  const abs = Math.abs(dollars);
  if (abs >= 1_000_000) return `$${+(dollars / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `$${+(dollars / 1000).toFixed(1)}k`;
  return `$${Math.round(dollars)}`;
}
