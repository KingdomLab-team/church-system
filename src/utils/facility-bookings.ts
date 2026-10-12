// Helpers for expanding facility bookings (events / programs / volunteer needs / reservations)
// into busy time blocks for the facility calendar.

import {
  expandOccurrences,
  type EventRow,
  type EventOverrideRow,
  type EventRecurrence,
} from "./events";
import { expandRule, type RecurrenceRule } from "./recurrence";

export interface FacilityBookingRow {
  id: string;
  facility_id: string;
  source_type: "event" | "program" | "volunteer_opportunity" | "reservation";
  source_id: string;
}

export interface ProgramScheduleRow {
  id: string;
  title: string;
  kind?: "mission" | "ministry" | "sunday_school" | null;
  meets_starts_at: string | null;
  meets_duration_minutes: number | null;
  meets_recurrence: EventRecurrence;
  meets_recurrence_until: string | null;
  meets_recurrence_count: number | null;
  recurrence_rule?: RecurrenceRule | null;
}

export interface VolunteerOppRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  recurrence_rule?: RecurrenceRule | null;
}

export type BusyType =
  | "event"
  | "service"
  | "ministry"
  | "mission"
  | "sunday_school"
  | "program"
  | "volunteer"
  | "reservation";

export interface BusyBlock {
  facilityId: string;
  start: Date;
  end: Date;
  title: string;
  type: BusyType;
  sourceId?: string;
}

function programToEventRow(p: ProgramScheduleRow): EventRow | null {
  if (!p.meets_starts_at) return null;
  return {
    id: p.id,
    title: p.title,
    description: null,
    location: null,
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

export function buildBusyBlocks(opts: {
  bookings: FacilityBookingRow[];
  events: EventRow[];
  eventOverrides: EventOverrideRow[];
  programs: ProgramScheduleRow[];
  opportunities: VolunteerOppRow[];
  from: Date;
  to: Date;
}): BusyBlock[] {
  const out: BusyBlock[] = [];
  const eventById = new Map(opts.events.map((e) => [e.id, e]));
  const progById = new Map(opts.programs.map((p) => [p.id, p]));
  const oppById = new Map(opts.opportunities.map((o) => [o.id, o]));

  for (const b of opts.bookings) {
    if (b.source_type === "event") {
      const ev = eventById.get(b.source_id);
      if (!ev) continue;
      const occs = expandOccurrences(ev, opts.eventOverrides, opts.from, opts.to);
      const isSundaySchool = /sunday\s*school/i.test(ev.title);
      for (const o of occs) {
        out.push({
          facilityId: b.facility_id,
          start: o.startsAt,
          end: o.endsAt,
          title: o.title,
          type: isSundaySchool ? "sunday_school" : o.isService ? "service" : "event",
          sourceId: ev.id,
        });
      }
    } else if (b.source_type === "program") {
      const p = progById.get(b.source_id);
      if (!p) continue;
      const ev = programToEventRow(p);
      if (!ev) continue;
      const occs = expandOccurrences(ev, [], opts.from, opts.to);
      for (const o of occs) {
        const t: BusyType =
          p.kind === "sunday_school"
            ? "sunday_school"
            : p.kind === "mission"
              ? "mission"
              : p.kind === "ministry"
                ? "ministry"
                : "program";
        out.push({
          facilityId: b.facility_id,
          start: o.startsAt,
          end: new Date(o.startsAt.getTime() + o.durationMinutes * 60_000),
          title: p.title,
          type: t,
          sourceId: p.id,
        });
      }
    } else if (b.source_type === "volunteer_opportunity") {
      const v = oppById.get(b.source_id);
      if (!v) continue;
      const start = new Date(v.starts_at);
      const end = v.ends_at ? new Date(v.ends_at) : new Date(start.getTime() + 60 * 60_000);
      const durMs = end.getTime() - start.getTime();
      if (v.recurrence_rule) {
        for (const occ of expandRule(v.recurrence_rule, start, opts.from, opts.to)) {
          out.push({
            facilityId: b.facility_id,
            start: occ,
            end: new Date(occ.getTime() + durMs),
            title: v.title,
            type: "volunteer",
            sourceId: v.id,
          });
        }
      } else {
        if (end < opts.from || start > opts.to) continue;
        out.push({
          facilityId: b.facility_id,
          start,
          end,
          title: v.title,
          type: "volunteer",
          sourceId: v.id,
        });
      }
    }
  }
  return out;
}
