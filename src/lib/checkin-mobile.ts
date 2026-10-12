// Pure logic for mobile (parent) pre-check-in. The server function and the
// app screen both use these; the tests in checkin-mobile.test.ts cover them.

import { generateSecurityCode } from "@/lib/checkin";
import { zonedDayKey, zonedDayOfWeek } from "@/lib/timezone";

export const DEFAULT_SERVICE_DAYS = [0]; // Sunday
export const DEFAULT_WINDOW_MINUTES = 180;
export const MIN_WINDOW_MINUTES = 15;
export const MAX_WINDOW_MINUTES = 24 * 60;

/** "0,3" → [0, 3]; invalid input falls back to Sunday only. */
export function parseServiceDays(value: string | null | undefined): number[] {
  if (value == null || value.trim() === "") return DEFAULT_SERVICE_DAYS;
  const days = value
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return days.length ? Array.from(new Set(days)).sort() : DEFAULT_SERVICE_DAYS;
}

export function parseWindowMinutes(value: string | null | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_WINDOW_MINUTES;
  return Math.min(MAX_WINDOW_MINUTES, Math.max(MIN_WINDOW_MINUTES, Math.round(n)));
}

/**
 * True when `date` falls on one of the configured service days IN THE CHURCH's
 * timezone. Passing no zone falls back to the server's own clock, which is what
 * this did before the church timezone setting existed — on Vercel that is UTC,
 * so a Saturday-evening pre-check-in on the West Coast used to read as Sunday.
 * Every caller in the app now passes the church zone.
 */
export function isServiceDay(date: Date, serviceDays: number[], timeZone?: string): boolean {
  return serviceDays.includes(timeZone ? zonedDayOfWeek(date, timeZone) : date.getDay());
}

/** YYYY-MM-DD for the service date column, in the church's timezone. */
export function localDateKey(d: Date, timeZone?: string): string {
  if (timeZone) return zonedDayKey(d, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function pendingExpiresAt(now: Date, windowMinutes: number): Date {
  return new Date(now.getTime() + windowMinutes * 60_000);
}

export function isPendingExpired(
  row: { expires_at: string; status: string },
  now = new Date(),
): boolean {
  if (row.status !== "pending") return true;
  const t = new Date(row.expires_at).getTime();
  return !Number.isFinite(t) || t <= now.getTime();
}

/** 6-character short code from the check-in alphabet (no 0/O/1/I). */
export function generatePendingCode(): string {
  return generateSecurityCode(6);
}

export interface EligibleChild {
  id: string;
  household_id: string | null;
}

export interface EligibilityInput {
  /** The requesting person's own household (profiles.household_id). */
  householdId: string | null;
  /** Confirmed child_parents links for this person. */
  linkedChildIds: string[];
  /** Candidate children (the kiosk's household_members rows, member_kind = child). */
  children: EligibleChild[];
}

/**
 * Which children a person may pre-check-in: children in their own household,
 * plus children they are a confirmed parent/guardian of. Nothing else.
 */
export function eligibleChildIds(input: EligibilityInput): string[] {
  const linked = new Set(input.linkedChildIds);
  return input.children
    .filter(
      (c) =>
        (input.householdId != null && c.household_id === input.householdId) || linked.has(c.id),
    )
    .map((c) => c.id);
}

/** Every requested child must be eligible, or the request is refused whole. */
export function allEligible(requested: string[], eligible: string[]): boolean {
  const ok = new Set(eligible);
  return requested.length > 0 && requested.every((id) => ok.has(id));
}

/** Absolute URL the QR encodes; the kiosk page reads `?pending=<token>`. */
export function pendingQrUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/admin/checkin?pending=${encodeURIComponent(token)}`;
}
