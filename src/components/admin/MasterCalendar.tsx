import { useEffect, useMemo, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  buildBusyBlocks,
  type BusyBlock,
  type BusyType,
  type FacilityBookingRow,
  type ProgramScheduleRow,
  type VolunteerOppRow,
} from "@/utils/facility-bookings";
import { expandMany, type EventOverrideRow, type EventRow } from "@/utils/events";

type Facility = { id: string; name: string };

type ReservationRow = {
  id: string;
  facility_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  requester_name: string;
  organization: string | null;
  purpose: string | null;
};

type RentalRequestRow = {
  id: string;
  facility_id: string | null;
  facility_name_snapshot: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  requester_name: string;
  organization: string | null;
  purpose: string | null;
};

type Item = {
  key: string;
  type: BusyType | "rental_request";
  title: string;
  start: Date;
  end: Date;
  facilityId: string | null;
  facilityName?: string;
  link?: { to: string; label: string };
  detail?: string;
};

const TYPE_META: Record<Item["type"], { label: string; cssVar: string; adminTo?: string }> = {
  service: { label: "Service", cssVar: "var(--cal-service)", adminTo: "/admin/events" },
  event: { label: "Event", cssVar: "var(--cal-event)", adminTo: "/admin/events" },
  ministry: { label: "Ministry", cssVar: "var(--cal-ministry)", adminTo: "/admin/programs" },
  mission: { label: "Mission", cssVar: "var(--cal-mission)", adminTo: "/admin/programs" },
  sunday_school: {
    label: "Sunday School",
    cssVar: "var(--cal-sunday-school)",
    adminTo: "/admin/sunday-school",
  },
  program: { label: "Program", cssVar: "var(--cal-ministry)", adminTo: "/admin/programs" },
  volunteer: { label: "Volunteer", cssVar: "var(--cal-volunteer)", adminTo: "/admin/volunteer" },
  reservation: {
    label: "Reservation",
    cssVar: "var(--cal-reservation)",
    adminTo: "/admin/facilities",
  },
  rental_request: {
    label: "Rental Request",
    cssVar: "var(--cal-rental-request)",
    adminTo: "/admin/facilities",
  },
};

const ALL_TYPES = Object.keys(TYPE_META) as Item["type"][];

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setDate(d.getDate() - d.getDay());
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function fmtTime(d: Date) {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
function fmtMonth(d: Date) {
  return d.toLocaleDateString([], { month: "long", year: "numeric" });
}

type View = "month" | "week" | "agenda";

export function MasterCalendar() {
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [enabledTypes, setEnabledTypes] = useState<Set<Item["type"]>>(new Set(ALL_TYPES));
  const [facilityFilter, setFacilityFilter] = useState<string>("all"); // "all" | facilityId | "none"
  const [selected, setSelected] = useState<Item | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  useScheduleRealtime({ onChange: () => setReloadTick((n) => n + 1) });

  // Visible range
  const range = useMemo(() => {
    if (view === "month") {
      const monthStart = startOfMonth(cursor);
      const gridStart = startOfWeek(monthStart);
      return { from: gridStart, to: addDays(gridStart, 42) };
    }
    if (view === "week") {
      const ws = startOfWeek(cursor);
      return { from: ws, to: addDays(ws, 7) };
    }
    // agenda: 60 days starting from cursor day
    const start = new Date(cursor);
    start.setHours(0, 0, 0, 0);
    return { from: start, to: addDays(start, 60) };
  }, [view, cursor]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const from = new Date(range.from);
      from.setMonth(from.getMonth() - 1);
      const to = new Date(range.to);
      to.setMonth(to.getMonth() + 1);

      const [fRes, evRes, ovRes, bRes, pRes, vRes, rRes, rrRes] = await Promise.all([
        supabase.from("facilities").select("id,name").order("display_order").order("name"),
        supabase.from("events").select("*"),
        supabase.from("event_overrides").select("*"),
        supabase.from("facility_bookings").select("id,facility_id,source_type,source_id"),
        supabase
          .from("programs")
          .select(
            "id,title,kind,meets_starts_at,meets_duration_minutes,meets_recurrence,meets_recurrence_until,meets_recurrence_count,recurrence_rule",
          )
          .eq("is_active", true),
        supabase
          .from("volunteer_opportunities")
          .select("id,title,starts_at,ends_at")
          .eq("is_active", true),
        supabase
          .from("facility_reservations")
          .select(
            "id,facility_id,title,starts_at,ends_at,status,requester_name,organization,purpose",
          )
          .gte("ends_at", from.toISOString())
          .lte("starts_at", to.toISOString()),
        supabase
          .from("facility_rental_requests")
          .select(
            "id,facility_id,facility_name_snapshot,starts_at,ends_at,status,requester_name,organization,purpose",
          )
          .in("status", ["new", "reviewed"])
          .gte("ends_at", from.toISOString())
          .lte("starts_at", to.toISOString()),
      ]);
      if (cancelled) return;

      const facs = (fRes.data as Facility[]) ?? [];
      const facById = new Map(facs.map((f) => [f.id, f.name]));
      setFacilities(facs);

      const evs = (evRes.data as EventRow[]) ?? [];
      const ovs = (ovRes.data as EventOverrideRow[]) ?? [];
      const bookings = (bRes.data as FacilityBookingRow[]) ?? [];
      const programs = (pRes.data as ProgramScheduleRow[]) ?? [];
      const opps = (vRes.data as VolunteerOppRow[]) ?? [];
      const reservations = (rRes.data as ReservationRow[]) ?? [];
      const rentals = (rrRes.data as RentalRequestRow[]) ?? [];

      const all: Item[] = [];

      // Facility-linked occurrences (events, services, programs, volunteer opps)
      const blocks = buildBusyBlocks({
        bookings,
        events: evs,
        eventOverrides: ovs,
        programs,
        opportunities: opps,
        from,
        to,
      });
      for (const b of blocks) {
        all.push({
          key: `${b.type}-${b.sourceId}-${b.facilityId}-${b.start.getTime()}`,
          type: b.type,
          title: b.title,
          start: b.start,
          end: b.end,
          facilityId: b.facilityId,
          facilityName: facById.get(b.facilityId),
        });
      }

      // ALSO include events / programs / volunteer ops that aren't tied to a facility,
      // so the master calendar truly shows everything.
      const linkedEventIds = new Set(
        bookings.filter((b) => b.source_type === "event").map((b) => b.source_id),
      );
      const linkedProgramIds = new Set(
        bookings.filter((b) => b.source_type === "program").map((b) => b.source_id),
      );
      const linkedOppIds = new Set(
        bookings.filter((b) => b.source_type === "volunteer_opportunity").map((b) => b.source_id),
      );

      const standaloneEvents = evs.filter((e) => !linkedEventIds.has(e.id));
      const occs = expandMany(standaloneEvents, ovs, from, to);
      for (const o of occs) {
        const isSundaySchool = /sunday\s*school/i.test(o.title);
        const t: Item["type"] =
          o.eventType === "retreat"
            ? "event"
            : isSundaySchool
              ? "sunday_school"
              : o.isService
                ? "service"
                : "event";
        all.push({
          key: `event-${o.eventId}-${o.startsAt.getTime()}`,
          type: t,
          title: o.title,
          start: o.startsAt,
          end: o.endsAt,
          facilityId: null,
        });
      }

      for (const p of programs) {
        if (linkedProgramIds.has(p.id) || !p.meets_starts_at) continue;
        const evRow: EventRow = {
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
        const pOccs = expandMany([evRow], [], from, to);
        const t: Item["type"] =
          p.kind === "sunday_school"
            ? "sunday_school"
            : p.kind === "mission"
              ? "mission"
              : p.kind === "ministry"
                ? "ministry"
                : "program";
        for (const o of pOccs) {
          all.push({
            key: `${t}-${p.id}-${o.startsAt.getTime()}`,
            type: t,
            title: p.title,
            start: o.startsAt,
            end: new Date(o.startsAt.getTime() + o.durationMinutes * 60_000),
            facilityId: null,
          });
        }
      }

      for (const v of opps) {
        if (linkedOppIds.has(v.id)) continue;
        const start = new Date(v.starts_at);
        const end = v.ends_at ? new Date(v.ends_at) : new Date(start.getTime() + 60 * 60_000);
        all.push({
          key: `volunteer-${v.id}-${start.getTime()}`,
          type: "volunteer",
          title: v.title,
          start,
          end,
          facilityId: null,
        });
      }

      // Reservations
      for (const r of reservations) {
        all.push({
          key: `reservation-${r.id}`,
          type: "reservation",
          title: r.title,
          start: new Date(r.starts_at),
          end: new Date(r.ends_at),
          facilityId: r.facility_id,
          facilityName: facById.get(r.facility_id),
          detail: [r.requester_name, r.organization, r.purpose, `Status: ${r.status}`]
            .filter(Boolean)
            .join(" • "),
        });
      }

      // Rental requests
      for (const r of rentals) {
        all.push({
          key: `rental-${r.id}`,
          type: "rental_request",
          title: `${r.requester_name}${r.organization ? ` (${r.organization})` : ""}`,
          start: new Date(r.starts_at),
          end: new Date(r.ends_at),
          facilityId: r.facility_id,
          facilityName: r.facility_id
            ? facById.get(r.facility_id)
            : (r.facility_name_snapshot ?? undefined),
          detail: [r.purpose, `Status: ${r.status}`].filter(Boolean).join(" • "),
        });
      }

      all.sort((a, b) => a.start.getTime() - b.start.getTime());
      setItems(all);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [range.from, range.to, reloadTick]);

  const filtered = useMemo(
    () =>
      items.filter((i) => {
        if (!enabledTypes.has(i.type)) return false;
        if (facilityFilter === "all") return true;
        if (facilityFilter === "none") return !i.facilityId;
        return i.facilityId === facilityFilter;
      }),
    [items, enabledTypes, facilityFilter],
  );

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of filtered) {
      const k = ymd(i.start);
      const arr = m.get(k) ?? [];
      arr.push(i);
      m.set(k, arr);
    }
    return m;
  }, [filtered]);

  function shift(direction: -1 | 1) {
    if (view === "month") {
      setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1));
    } else if (view === "week") {
      setCursor(addDays(cursor, 7 * direction));
    } else {
      setCursor(addDays(cursor, 14 * direction));
    }
  }

  function toggleType(t: Item["type"]) {
    const s = new Set(enabledTypes);
    if (s.has(t)) s.delete(t);
    else s.add(t);
    setEnabledTypes(s);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-border overflow-hidden">
          {(["month", "week", "agenda"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-sm capitalize ${view === v ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCursor(startOfMonth(new Date()))}>
            Today
          </Button>
          <Button variant="outline" size="icon" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="ml-2 font-display text-lg">
          {view === "week"
            ? `Week of ${startOfWeek(cursor).toLocaleDateString([], { month: "short", day: "numeric" })}`
            : fmtMonth(cursor)}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          >
            <option value="all">All facilities</option>
            <option value="none">No facility</option>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {ALL_TYPES.map((t) => {
          const on = enabledTypes.has(t);
          return (
            <button
              key={t}
              onClick={() => toggleType(t)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${on ? "border-border bg-card" : "border-border bg-muted/40 text-muted-foreground line-through"}`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: TYPE_META[t].cssVar }}
              />
              {TYPE_META[t].label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground">
          Loading…
        </div>
      ) : view === "month" ? (
        <MonthGrid
          cursor={cursor}
          byDay={byDay}
          onSelect={setSelected}
          onSelectDay={setSelectedDay}
        />
      ) : view === "week" ? (
        <WeekGrid cursor={cursor} items={filtered} onSelect={setSelected} />
      ) : (
        <AgendaList items={filtered} onSelect={setSelected} />
      )}

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent>
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 rounded-full"
                    style={{ background: TYPE_META[selected.type].cssVar }}
                  />
                  {selected.title}
                </SheetTitle>
                <SheetDescription>{TYPE_META[selected.type].label}</SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-3 text-sm">
                <div>
                  <div className="text-muted-foreground text-xs uppercase tracking-wide">When</div>
                  <div>
                    {selected.start.toLocaleDateString([], {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </div>
                  <div>
                    {fmtTime(selected.start)} – {fmtTime(selected.end)}
                  </div>
                </div>
                {selected.facilityName && (
                  <div>
                    <div className="text-muted-foreground text-xs uppercase tracking-wide">
                      Facility
                    </div>
                    <div>{selected.facilityName}</div>
                  </div>
                )}
                {selected.detail && (
                  <div>
                    <div className="text-muted-foreground text-xs uppercase tracking-wide">
                      Details
                    </div>
                    <div>{selected.detail}</div>
                  </div>
                )}
                {TYPE_META[selected.type].adminTo && (
                  <Button asChild className="mt-4 w-full">
                    <Link to={TYPE_META[selected.type].adminTo!}>Open in admin</Link>
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!selectedDay} onOpenChange={(o) => !o && setSelectedDay(null)}>
        <DialogContent className="max-w-2xl">
          {selectedDay &&
            (() => {
              const date = new Date(selectedDay + "T00:00:00");
              const dayItems = (byDay.get(selectedDay) ?? [])
                .slice()
                .sort((a, b) => a.start.getTime() - b.start.getTime());
              return (
                <>
                  <DialogHeader>
                    <DialogTitle>
                      {date.toLocaleDateString([], {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </DialogTitle>
                    <DialogDescription>
                      {dayItems.length} {dayItems.length === 1 ? "item" : "items"} scheduled
                    </DialogDescription>
                  </DialogHeader>
                  {dayItems.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">
                      Nothing scheduled.
                    </div>
                  ) : (
                    <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
                      {dayItems.map((i) => (
                        <li key={i.key}>
                          <button
                            onClick={() => {
                              setSelectedDay(null);
                              setSelected(i);
                            }}
                            className="flex w-full items-start gap-3 px-2 py-3 text-left hover:bg-accent rounded"
                          >
                            <span
                              className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: TYPE_META[i.type].cssVar }}
                            />
                            <span className="w-32 shrink-0 text-sm tabular-nums text-muted-foreground">
                              {fmtTime(i.start)} – {fmtTime(i.end)}
                            </span>
                            <span className="flex-1 truncate text-sm font-medium">{i.title}</span>
                            {i.facilityName && <Badge variant="secondary">{i.facilityName}</Badge>}
                            <Badge style={{ background: TYPE_META[i.type].cssVar, color: "white" }}>
                              {TYPE_META[i.type].label}
                            </Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              );
            })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MonthGrid({
  cursor,
  byDay,
  onSelect,
  onSelectDay,
}: {
  cursor: Date;
  byDay: Map<string, Item[]>;
  onSelect: (i: Item) => void;
  onSelectDay: (k: string) => void;
}) {
  const monthStart = startOfMonth(cursor);
  const gridStart = startOfWeek(monthStart);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const today = ymd(new Date());
  const monthIdx = cursor.getMonth();

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border bg-muted/30 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="px-2 py-2 text-center">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const k = ymd(d);
          const items = byDay.get(k) ?? [];
          const inMonth = d.getMonth() === monthIdx;
          const isToday = k === today;
          return (
            <div
              key={k}
              className={`min-h-[110px] border-b border-r border-border p-1.5 ${inMonth ? "" : "bg-muted/20 text-muted-foreground"}`}
            >
              <button
                onClick={() => onSelectDay(k)}
                className={`mb-1 text-xs font-medium hover:underline ${isToday ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground hover:no-underline" : ""}`}
                title="View day"
              >
                {d.getDate()}
              </button>
              <div className="space-y-1">
                {items.slice(0, 3).map((i) => (
                  <button
                    key={i.key}
                    onClick={() => onSelect(i)}
                    className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] text-white hover:opacity-90"
                    style={{ background: TYPE_META[i.type].cssVar }}
                    title={`${i.title} • ${fmtTime(i.start)}`}
                  >
                    {fmtTime(i.start)} {i.title}
                  </button>
                ))}
                {items.length > 3 && (
                  <button
                    onClick={() => onSelectDay(k)}
                    className="block w-full px-1 text-left text-[10px] text-muted-foreground hover:underline"
                  >
                    +{items.length - 3} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekGrid({
  cursor,
  items,
  onSelect,
}: {
  cursor: Date;
  items: Item[];
  onSelect: (i: Item) => void;
}) {
  const ws = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const startHour = 6;
  const endHour = 22;
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

  function topPct(d: Date) {
    const minutes = d.getHours() * 60 + d.getMinutes() - startHour * 60;
    return (minutes / ((endHour - startHour) * 60)) * 100;
  }
  function heightPct(start: Date, end: Date) {
    const min = Math.max(15, (end.getTime() - start.getTime()) / 60000);
    return (min / ((endHour - startHour) * 60)) * 100;
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div
        className="grid border-b border-border bg-muted/30 text-xs font-medium"
        style={{ gridTemplateColumns: "60px repeat(7, 1fr)" }}
      >
        <div />
        {days.map((d) => (
          <div key={d.toISOString()} className="px-2 py-2 text-center">
            <div className="uppercase tracking-wide text-muted-foreground">
              {d.toLocaleDateString([], { weekday: "short" })}
            </div>
            <div className="text-base font-display">{d.getDate()}</div>
          </div>
        ))}
      </div>
      <div
        className="relative grid"
        style={{
          gridTemplateColumns: "60px repeat(7, 1fr)",
          height: `${(endHour - startHour) * 48}px`,
        }}
      >
        <div className="relative">
          {hours.map((h, i) => (
            <div
              key={h}
              className="absolute left-0 right-0 border-t border-border text-[10px] text-muted-foreground"
              style={{ top: `${(i / hours.length) * 100}%` }}
            >
              <div className="px-1">
                {h % 12 === 0 ? 12 : h % 12}
                {h < 12 ? "a" : "p"}
              </div>
            </div>
          ))}
        </div>
        {days.map((d) => {
          const k = ymd(d);
          const dayItems = items.filter((i) => ymd(i.start) === k);
          return (
            <div key={k} className="relative border-l border-border">
              {hours.map((h, i) => (
                <div
                  key={h}
                  className="absolute left-0 right-0 border-t border-border/60"
                  style={{ top: `${(i / hours.length) * 100}%` }}
                />
              ))}
              {dayItems.map((i) => (
                <button
                  key={i.key}
                  onClick={() => onSelect(i)}
                  className="absolute left-0.5 right-0.5 overflow-hidden rounded px-1 py-0.5 text-left text-[11px] text-white hover:opacity-90"
                  style={{
                    top: `${topPct(i.start)}%`,
                    height: `${heightPct(i.start, i.end)}%`,
                    background: TYPE_META[i.type].cssVar,
                  }}
                >
                  <div className="truncate font-medium">{i.title}</div>
                  <div className="truncate opacity-90">{fmtTime(i.start)}</div>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgendaList({ items, onSelect }: { items: Item[]; onSelect: (i: Item) => void }) {
  const grouped = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items) {
      const k = ymd(i.start);
      const arr = m.get(k) ?? [];
      arr.push(i);
      m.set(k, arr);
    }
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  if (grouped.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground">
        Nothing scheduled in this range.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {grouped.map(([k, dayItems]) => {
        const date = new Date(k + "T00:00:00");
        return (
          <div key={k} className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border bg-muted/30 px-4 py-2 text-sm font-medium">
              {date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}
            </div>
            <ul className="divide-y divide-border">
              {dayItems.map((i) => (
                <li key={i.key}>
                  <button
                    onClick={() => onSelect(i)}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-accent"
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: TYPE_META[i.type].cssVar }}
                    />
                    <span className="w-32 shrink-0 text-sm tabular-nums text-muted-foreground">
                      {fmtTime(i.start)} – {fmtTime(i.end)}
                    </span>
                    <span className="flex-1 truncate text-sm">{i.title}</span>
                    {i.facilityName && (
                      <Badge variant="secondary" className="ml-2">
                        {i.facilityName}
                      </Badge>
                    )}
                    <Badge
                      className="ml-1"
                      style={{ background: TYPE_META[i.type].cssVar, color: "white" }}
                    >
                      {TYPE_META[i.type].label}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
