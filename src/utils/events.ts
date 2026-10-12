// Pure helpers for expanding recurring events into concrete occurrences.
// Safe to import from client and server.

import { expandRule, legacyToRule, type RecurrenceRule } from "./recurrence";

export type EventRecurrence = "none" | "daily" | "weekly" | "monthly_nth_weekday";
export type EventType = "event" | "service" | "retreat";
export type RegistrationMode = "none" | "rsvp" | "registration";

export interface EventRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string; // ISO
  duration_minutes: number;
  recurrence: EventRecurrence;
  recurrence_until: string | null; // YYYY-MM-DD
  recurrence_count: number | null;
  recurrence_rule?: RecurrenceRule | null;
  is_service: boolean;
  published: boolean;
  /** Multi-site: null means church-wide. Absent entirely when the tier is off. */
  campus_id?: string | null;
  event_type?: EventType | null;
  ends_at?: string | null;
  all_day?: boolean | null;
  registration_mode?: RegistrationMode | null;
  registration_deadline?: string | null;
  registration_url?: string | null;
}

export interface EventOverrideRow {
  id: string;
  event_id: string;
  occurrence_date: string; // YYYY-MM-DD
  cancelled: boolean;
  title: string | null;
  description: string | null;
  location: string | null;
  starts_at: string | null;
  duration_minutes: number | null;
}

export interface Occurrence {
  eventId: string;
  occurrenceDate: string; // YYYY-MM-DD (the originally scheduled date)
  startsAt: Date;
  endsAt: Date;
  durationMinutes: number;
  title: string;
  description: string | null;
  location: string | null;
  isService: boolean;
  isOverride: boolean;
  isRecurring: boolean;
  eventType: EventType;
  allDay: boolean;
  registrationMode: RegistrationMode;
  registrationDeadline: string | null;
  registrationUrl: string | null;
}

function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nthWeekdayOfMonth(year: number, month0: number, weekday: number, n: number): Date {
  // n is 1-5 (1st..5th occurrence of weekday in month)
  const first = new Date(year, month0, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  return new Date(year, month0, day);
}

function nthWeekdayOfDate(d: Date): number {
  // Returns which occurrence of its weekday this date is in its month (1-5).
  return Math.floor((d.getDate() - 1) / 7) + 1;
}

export function expandOccurrences(
  ev: EventRow,
  overrides: EventOverrideRow[],
  from: Date,
  to: Date,
): Occurrence[] {
  const overridesByDate = new Map<string, EventOverrideRow>();
  for (const o of overrides) {
    if (o.event_id === ev.id) overridesByDate.set(o.occurrence_date, o);
  }

  const out: Occurrence[] = [];
  const start = new Date(ev.starts_at);
  const eventType: EventType = (ev.event_type ??
    (ev.is_service ? "service" : "event")) as EventType;
  const registrationMode: RegistrationMode = (ev.registration_mode ?? "none") as RegistrationMode;
  const allDay = !!ev.all_day;

  // Retreats: single occurrence spanning starts_at -> ends_at, ignore recurrence.
  if (eventType === "retreat") {
    const endsAt = ev.ends_at
      ? new Date(ev.ends_at)
      : new Date(start.getTime() + (ev.duration_minutes ?? 60) * 60_000);
    if (endsAt >= from && start <= to) {
      out.push({
        eventId: ev.id,
        occurrenceDate: ymd(start),
        startsAt: start,
        endsAt,
        durationMinutes: Math.max(0, Math.round((endsAt.getTime() - start.getTime()) / 60_000)),
        title: ev.title,
        description: ev.description,
        location: ev.location,
        isService: false,
        isOverride: false,
        isRecurring: false,
        eventType,
        allDay,
        registrationMode,
        registrationDeadline: ev.registration_deadline ?? null,
        registrationUrl: ev.registration_url ?? null,
      });
    }
    return out;
  }

  // Resolve to a unified RecurrenceRule (prefer new column; fall back to legacy enum).
  const rule: RecurrenceRule | null =
    ev.recurrence_rule ??
    legacyToRule(ev.recurrence, start, ev.recurrence_until, ev.recurrence_count);

  const isRecurring = !!rule;

  const push = (occDate: Date) => {
    const key = ymd(occDate);
    const ov = overridesByDate.get(key);
    if (ov?.cancelled) return;
    const startsAt = ov?.starts_at ? new Date(ov.starts_at) : occDate;
    if (startsAt < from || startsAt > to) return;
    const dur = ov?.duration_minutes ?? ev.duration_minutes;
    out.push({
      eventId: ev.id,
      occurrenceDate: key,
      startsAt,
      endsAt: new Date(startsAt.getTime() + dur * 60_000),
      durationMinutes: dur,
      title: ov?.title ?? ev.title,
      description: ov?.description ?? ev.description,
      location: ov?.location ?? ev.location,
      isService: ev.is_service,
      isOverride: !!ov,
      isRecurring,
      eventType,
      allDay,
      registrationMode,
      registrationDeadline: ev.registration_deadline ?? null,
      registrationUrl: ev.registration_url ?? null,
    });
  };

  if (!rule) {
    if (start >= from && start <= to) push(start);
    return out;
  }

  for (const d of expandRule(rule, start, from, to)) push(d);
  return out;
}

export function expandMany(
  events: EventRow[],
  overrides: EventOverrideRow[],
  from: Date,
  to: Date,
): Occurrence[] {
  const all = events.flatMap((e) => expandOccurrences(e, overrides, from, to));
  all.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return all;
}

export const RECURRENCE_LABELS: Record<EventRecurrence, string> = {
  none: "Does not repeat",
  daily: "Daily",
  weekly: "Weekly",
  monthly_nth_weekday: "Monthly (same weekday)",
};
