// Unified upcoming-events helpers for public site (homepage + events page).
// Combines worship services, regular events, programs (mission/ministry/sunday school),
// and volunteer opportunities into one chronologically sorted list.

import {
  expandOccurrences,
  type EventRow,
  type EventOverrideRow,
  type EventRecurrence,
} from "./events";
import { expandRule, type RecurrenceRule } from "./recurrence";

export type PublicCalKind =
  | "service"
  | "event"
  | "retreat"
  | "ministry"
  | "mission"
  | "sunday_school"
  | "volunteer";

export interface PublicCalItem {
  id: string;
  /** The underlying events row, for items that come from one (built-in registration). */
  eventId?: string;
  kind: PublicCalKind;
  title: string;
  description: string | null;
  location: string | null;
  startsAt: Date;
  endsAt: Date | null;
  allDay?: boolean;
  registrationMode?: "none" | "rsvp" | "registration";
  registrationDeadline?: string | null;
  registrationUrl?: string | null;
  /**
   * Multi-site: null/undefined means church-wide, which is what every item is
   * unless a church has campuses and marked it otherwise.
   */
  campus_id?: string | null;
}

export interface PublicProgramRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  kind: "mission" | "ministry" | "sunday_school" | null;
  meets_starts_at: string | null;
  meets_duration_minutes: number | null;
  meets_recurrence: EventRecurrence;
  meets_recurrence_until: string | null;
  meets_recurrence_count: number | null;
  recurrence_rule?: RecurrenceRule | null;
}

export interface PublicVolunteerRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  recurrence_rule?: RecurrenceRule | null;
}

function programToEvent(p: PublicProgramRow): EventRow | null {
  if (!p.meets_starts_at) return null;
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    location: p.location,
    starts_at: p.meets_starts_at,
    duration_minutes: p.meets_duration_minutes ?? 60,
    recurrence: p.meets_recurrence ?? "none",
    recurrence_until: p.meets_recurrence_until,
    recurrence_count: p.meets_recurrence_count,
    recurrence_rule: p.recurrence_rule ?? null,
    is_service: false,
    published: true,
  };
}

export function buildPublicCalendarItems(opts: {
  events: EventRow[];
  eventOverrides: EventOverrideRow[];
  programs: PublicProgramRow[];
  opportunities: PublicVolunteerRow[];
  from: Date;
  to: Date;
  /** When true, drop routine (un-overridden) recurring services to keep list interesting. */
  excludeRoutineServices?: boolean;
}): PublicCalItem[] {
  const out: PublicCalItem[] = [];

  for (const ev of opts.events) {
    const occs = expandOccurrences(ev, opts.eventOverrides, opts.from, opts.to);
    for (const o of occs) {
      if (opts.excludeRoutineServices && o.isService && o.isRecurring && !o.isOverride) continue;
      const kind: PublicCalKind =
        o.eventType === "retreat" ? "retreat" : o.isService ? "service" : "event";
      out.push({
        id: `${ev.id}-${o.occurrenceDate}`,
        eventId: ev.id,
        kind,
        title: o.title,
        description: o.description,
        location: o.location,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
        allDay: o.allDay,
        registrationMode: o.registrationMode,
        registrationDeadline: o.registrationDeadline,
        registrationUrl: o.registrationUrl,
        campus_id: ev.campus_id ?? null,
      });
    }
  }

  for (const p of opts.programs) {
    const ev = programToEvent(p);
    if (!ev) continue;
    const occs = expandOccurrences(ev, [], opts.from, opts.to);
    const kind: PublicCalKind =
      p.kind === "sunday_school"
        ? "sunday_school"
        : p.kind === "mission"
          ? "mission"
          : p.kind === "ministry"
            ? "ministry"
            : "event";
    for (const o of occs) {
      out.push({
        id: `${p.id}-${o.occurrenceDate}`,
        kind,
        title: p.title,
        description: p.description,
        location: p.location,
        startsAt: o.startsAt,
        endsAt: new Date(o.startsAt.getTime() + o.durationMinutes * 60_000),
      });
    }
  }

  for (const v of opts.opportunities) {
    const start = new Date(v.starts_at);
    const dur = v.ends_at ? new Date(v.ends_at).getTime() - start.getTime() : null;
    const dates = v.recurrence_rule
      ? expandRule(v.recurrence_rule, start, opts.from, opts.to)
      : start >= opts.from && start <= opts.to
        ? [start]
        : [];
    for (const d of dates) {
      out.push({
        id: `${v.id}-${d.toISOString()}`,
        kind: "volunteer",
        title: v.title,
        description: v.description,
        location: v.location,
        startsAt: d,
        endsAt: dur != null ? new Date(d.getTime() + dur) : null,
      });
    }
  }

  out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return out;
}

export const KIND_BADGE: Record<PublicCalKind, { label: string; className: string }> = {
  service: { label: "Worship", className: "bg-primary/10 text-primary" },
  event: { label: "Event", className: "bg-gold/15 text-gold" },
  retreat: { label: "Retreat", className: "bg-purple-500/15 text-purple-700 dark:text-purple-400" },
  ministry: { label: "Ministry", className: "bg-accent text-foreground" },
  mission: { label: "Mission", className: "bg-orange-500/15 text-orange-700 dark:text-orange-400" },
  sunday_school: {
    label: "Sunday School",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  volunteer: {
    label: "Volunteer",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
};

export async function loadPublicCalendarData(supabase: {
  from: (t: string) => {
    select: (...args: unknown[]) => unknown;
  };
}) {
  // Helper not actually used; routes call supabase directly. Kept for type symmetry.
  return supabase;
}
