// Batch entry, reconciliation, campaigns and pledges: pure logic.
import { summarizeYear, type DonationLike } from "./giving";

export type BatchStatus = "open" | "closed";
export const MANUAL_METHODS = ["cash", "check", "other"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export interface BatchEntryLike {
  amount_cents: number;
  payment_method: string | null;
  check_number?: string | null;
}

export interface Reconciliation {
  entered_cents: number;
  expected_cents: number | null;
  difference_cents: number | null; // entered - expected
  count: number;
  cash_cents: number;
  check_cents: number;
  reconciled: boolean;
}

/** Running totals for a batch, and whether it may be closed. */
export function reconcileBatch(
  expectedCents: number | null,
  entries: BatchEntryLike[],
): Reconciliation {
  let entered = 0;
  let cash = 0;
  let check = 0;
  for (const e of entries) {
    entered += e.amount_cents;
    if (e.payment_method === "cash") cash += e.amount_cents;
    if (e.payment_method === "check") check += e.amount_cents;
  }
  const difference = expectedCents === null ? null : entered - expectedCents;
  return {
    entered_cents: entered,
    expected_cents: expectedCents,
    difference_cents: difference,
    count: entries.length,
    cash_cents: cash,
    check_cents: check,
    reconciled: expectedCents !== null && difference === 0,
  };
}

export type EntryValidation = { ok: true } | { ok: false; error: string };

/** What the quick-entry form accepts. Donor is optional (loose cash / anonymous). */
export function validateBatchEntry(input: {
  amount_cents: number | null;
  payment_method: string;
  check_number: string;
  fund: string;
}): EntryValidation {
  if (
    input.amount_cents === null ||
    !Number.isInteger(input.amount_cents) ||
    input.amount_cents <= 0
  ) {
    return { ok: false, error: "Enter an amount" };
  }
  if (!MANUAL_METHODS.includes(input.payment_method as ManualMethod)) {
    return { ok: false, error: "Method must be cash, check or other" };
  }
  if (input.payment_method === "check" && input.check_number.trim().length > 20) {
    return { ok: false, error: "Check number is too long" };
  }
  if (!input.fund.trim()) return { ok: false, error: "Choose a fund" };
  return { ok: true };
}

export const ANONYMOUS_DONOR = "Loose cash / anonymous";

// ---------------------------------------------------------------------------
// Campaigns and pledges
// ---------------------------------------------------------------------------
export type PledgeFrequency = "one_time" | "weekly" | "monthly" | "yearly";
export const PLEDGE_FREQUENCY_LABELS: Record<PledgeFrequency, string> = {
  one_time: "One time",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export interface CampaignLike {
  id: string;
  name: string;
  fund: string;
  goal_cents: number;
  starts_on: string | null;
  ends_on: string | null;
}

export interface PledgeLike {
  amount_cents: number;
  frequency: PledgeFrequency;
  start_on: string | null;
  end_on: string | null;
}

/** Does a gift count toward a campaign? Tagged gifts always; untagged gifts by fund and date window. */
export function giftCountsToward(
  c: CampaignLike,
  d: Pick<DonationLike, "fund" | "donated_at"> & { campaign_id?: string | null },
): boolean {
  if (d.campaign_id) return d.campaign_id === c.id;
  if (d.fund !== c.fund) return false;
  const t = new Date(d.donated_at).getTime();
  if (c.starts_on && t < new Date(`${c.starts_on}T00:00:00Z`).getTime()) return false;
  if (c.ends_on && t >= new Date(`${c.ends_on}T00:00:00Z`).getTime() + 86_400_000) return false;
  return true;
}

export function campaignPercent(raisedCents: number, goalCents: number): number {
  if (goalCents <= 0) return 0;
  return Math.min(100, Math.round((raisedCents / goalCents) * 100));
}

/**
 * Total amount a pledge commits to over its schedule (for progress against
 * a goal). Recurring pledges without an end date run to the campaign end;
 * with neither, one period is assumed.
 */
export function pledgeTotalCents(p: PledgeLike, campaign: Pick<CampaignLike, "ends_on">): number {
  if (p.frequency === "one_time") return p.amount_cents;
  const start = p.start_on ?? null;
  const end = p.end_on ?? campaign.ends_on ?? null;
  if (!start || !end) return p.amount_cents;
  const periods = periodsBetween(start, end, p.frequency);
  return p.amount_cents * Math.max(1, periods);
}

export function periodsBetween(startOn: string, endOn: string, frequency: PledgeFrequency): number {
  const s = new Date(`${startOn}T00:00:00Z`);
  const e = new Date(`${endOn}T00:00:00Z`);
  if (e < s) return 0;
  if (frequency === "weekly") return Math.floor((e.getTime() - s.getTime()) / (7 * 86_400_000)) + 1;
  if (frequency === "monthly") {
    return (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth()) + 1;
  }
  if (frequency === "yearly") return e.getUTCFullYear() - s.getUTCFullYear() + 1;
  return 1;
}

/** Statement totals must include manual gifts: they are ordinary donations. */
export function statementIncludesManualGifts(
  rows: (DonationLike & { payment_method: string | null })[],
  year: number,
): { total_cents: number; manual_cents: number; online_cents: number } {
  const s = summarizeYear(rows, year);
  let manual = 0;
  for (const d of s.donations) {
    if (d.payment_method === "cash" || d.payment_method === "check" || d.payment_method === "other")
      manual += d.amount_cents;
  }
  return { total_cents: s.total_cents, manual_cents: manual, online_cents: s.total_cents - manual };
}
