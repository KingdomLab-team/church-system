import { createFileRoute } from "@tanstack/react-router";
import { useCampus } from "@/hooks/useCampus";
import { useEffect, useMemo, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  expandMany,
  type EventRow,
  type EventOverrideRow,
  type EventRecurrence,
  type Occurrence,
} from "@/utils/events";
import type { RecurrenceRule } from "@/utils/recurrence";
import { Pencil, Trash2, Ticket, X, RotateCcw, Plus } from "lucide-react";
import { FacilityPicker, saveFacilityBookings } from "@/components/admin/FacilityPicker";
import { RecurrenceRulePicker } from "@/components/admin/RecurrenceRulePicker";
import { ShareMenu } from "@/components/site/ShareMenu";
import { buildEventShareUrl, buildRetreatShareUrl } from "@/lib/share";
import { EventRegistrationPanel } from "@/components/admin/EventRegistrationPanel";

export const Route = createFileRoute("/admin/events")({
  head: () => ({ meta: [{ title: "Events · Admin" }] }),
  component: AdminEventsPage,
});

type EditState = Partial<EventRow> & {
  startsAtLocal?: string;
  endsAtLocal?: string;
  startDateLocal?: string;
  endDateLocal?: string;
  registrationDeadlineLocal?: string;
  untilLocal?: string;
  recurrence_rule?: RecurrenceRule | null;
};

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromLocalInput(s: string): string {
  return new Date(s).toISOString();
}

function fromDateInput(s: string, endOfDay = false): string {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1, endOfDay ? 23 : 0, endOfDay ? 59 : 0, 0, 0);
  return dt.toISOString();
}

function fmtDateTime(d: Date) {
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function AdminEventsPage() {
  const [allEvents, setEvents] = useState<EventRow[]>([]);
  const campus = useCampus();
  // Identity when multi-site is off, so a single-campus church sees no change.
  const events = useMemo(() => campus.filter<EventRow>(allEvents), [campus, allEvents]);
  const [overrides, setOverrides] = useState<EventOverrideRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [editFacilityIds, setEditFacilityIds] = useState<string[]>([]);
  const [overrideEditing, setOverrideEditing] = useState<{
    occurrence: Occurrence;
    parent: EventRow;
    existing?: EventOverrideRow;
  } | null>(null);

  // Which event's registration panel is open, if any.
  const [registrationFor, setRegistrationFor] = useState<{ id: string; title: string } | null>(
    null,
  );

  async function load() {
    setLoading(true);
    const [{ data: e }, { data: o }] = await Promise.all([
      supabase.from("events").select("*").order("starts_at", { ascending: true }),
      supabase.from("event_overrides").select("*"),
    ]);
    setEvents((e ?? []) as EventRow[]);
    setOverrides((o ?? []) as EventOverrideRow[]);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);
  useScheduleRealtime({ onChange: () => void load() });

  const occurrences = useMemo(() => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setDate(to.getDate() + 90);
    return expandMany(events, overrides, from, to);
  }, [events, overrides]);

  function newEvent() {
    const now = new Date();
    now.setMinutes(0, 0, 0);
    now.setHours(now.getHours() + 1);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    setEditFacilityIds([]);
    setEditing({
      title: "",
      description: "",
      location: "",
      duration_minutes: 60,
      recurrence: "none",
      is_service: false,
      published: true,
      event_type: "event",
      all_day: false,
      registration_mode: "none",
      // Created while looking at one campus? It belongs to that campus.
      campus_id: campus.defaultCampusId,
      startsAtLocal: toLocalInput(now.toISOString()),
      startDateLocal: toDateInput(now.toISOString()),
      endDateLocal: toDateInput(tomorrow.toISOString()),
    });
  }

  async function editEvent(ev: EventRow) {
    const evType = (ev.event_type ?? (ev.is_service ? "service" : "event")) as
      | "event"
      | "service"
      | "retreat";
    setEditing({
      ...ev,
      event_type: evType,
      startsAtLocal: toLocalInput(ev.starts_at),
      endsAtLocal: ev.ends_at ? toLocalInput(ev.ends_at) : "",
      startDateLocal: toDateInput(ev.starts_at),
      endDateLocal: ev.ends_at ? toDateInput(ev.ends_at) : toDateInput(ev.starts_at),
      registrationDeadlineLocal: ev.registration_deadline
        ? toLocalInput(ev.registration_deadline)
        : "",
      untilLocal: ev.recurrence_until ?? "",
    });
    const { data } = await supabase
      .from("facility_bookings")
      .select("facility_id")
      .eq("source_type", "event")
      .eq("source_id", ev.id);
    setEditFacilityIds(((data ?? []) as { facility_id: string }[]).map((r) => r.facility_id));
  }

  async function saveEvent() {
    if (!editing) return;
    const evType = (editing.event_type ?? "event") as "event" | "service" | "retreat";
    const isRetreat = evType === "retreat";
    const allDay = isRetreat ? (editing.all_day ?? true) : false;

    let starts_at: string;
    let ends_at: string | null = null;
    let duration_minutes = Number(editing.duration_minutes) || 60;

    if (isRetreat) {
      if (allDay) {
        if (!editing.startDateLocal || !editing.endDateLocal) {
          toast.error("Start and end dates are required");
          return;
        }
        starts_at = fromDateInput(editing.startDateLocal, false);
        ends_at = fromDateInput(editing.endDateLocal, true);
      } else {
        if (!editing.startsAtLocal || !editing.endsAtLocal) {
          toast.error("Start and end times are required");
          return;
        }
        starts_at = fromLocalInput(editing.startsAtLocal);
        ends_at = fromLocalInput(editing.endsAtLocal);
      }
      duration_minutes = Math.max(
        0,
        Math.round((new Date(ends_at).getTime() - new Date(starts_at).getTime()) / 60_000),
      );
    } else {
      starts_at = fromLocalInput(editing.startsAtLocal!);
    }

    const regMode = (editing.registration_mode ?? "none") as "none" | "rsvp" | "registration";
    const payload = {
      title: editing.title?.trim() || "",
      description: editing.description || null,
      location: editing.location || null,
      starts_at,
      ends_at,
      all_day: allDay,
      event_type: evType,
      duration_minutes,
      recurrence: isRetreat ? "none" : ((editing.recurrence ?? "none") as EventRecurrence),
      recurrence_until: isRetreat ? null : editing.untilLocal ? editing.untilLocal : null,
      recurrence_count: isRetreat ? null : (editing.recurrence_count ?? null),
      recurrence_rule: isRetreat
        ? null
        : (((editing.recurrence_rule as RecurrenceRule | null) ?? null) as unknown as never),
      is_service: evType === "service",
      published: editing.published !== false,
      registration_mode: regMode,
      registration_deadline:
        regMode !== "none" && editing.registrationDeadlineLocal
          ? fromLocalInput(editing.registrationDeadlineLocal)
          : null,
      registration_url:
        regMode !== "none" && editing.registration_url ? editing.registration_url.trim() : null,
      // Null means church-wide, which is what every existing event stays.
      campus_id: editing.campus_id ?? null,
    };
    if (!payload.title) {
      toast.error("Title is required");
      return;
    }
    let savedId = editing.id;
    if (editing.id) {
      const res = await supabase.from("events").update(payload).eq("id", editing.id);
      if (res.error) {
        toast.error("Save failed", { description: res.error.message });
        return;
      }
    } else {
      const res = await supabase.from("events").insert(payload).select("id").single();
      if (res.error || !res.data) {
        toast.error("Save failed", { description: res.error?.message });
        return;
      }
      savedId = res.data.id;
    }
    if (savedId) await saveFacilityBookings("event", savedId, editFacilityIds);
    toast.success("Saved");
    setEditing(null);
    await load();
  }

  async function deleteEvent(id: string) {
    if (!confirm("Delete this event and all its occurrences?")) return;
    const { error } = await supabase.from("events").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    await load();
  }

  async function cancelOccurrence(occ: Occurrence, parent: EventRow) {
    const existing = overrides.find(
      (o) => o.event_id === parent.id && o.occurrence_date === occ.occurrenceDate,
    );
    if (existing) {
      await supabase.from("event_overrides").update({ cancelled: true }).eq("id", existing.id);
    } else {
      await supabase.from("event_overrides").insert({
        event_id: parent.id,
        occurrence_date: occ.occurrenceDate,
        cancelled: true,
      });
    }
    toast.success("Occurrence cancelled");
    await load();
  }

  async function restoreOccurrence(occ: Occurrence, parent: EventRow) {
    const existing = overrides.find(
      (o) => o.event_id === parent.id && o.occurrence_date === occ.occurrenceDate,
    );
    if (!existing) return;
    await supabase.from("event_overrides").delete().eq("id", existing.id);
    toast.success("Occurrence restored");
    await load();
  }

  function openOverrideEditor(occ: Occurrence, parent: EventRow) {
    const existing = overrides.find(
      (o) => o.event_id === parent.id && o.occurrence_date === occ.occurrenceDate,
    );
    setOverrideEditing({ occurrence: occ, parent, existing });
  }

  // Build cancelled-occurrence list separately
  const cancelledByEvent = useMemo(() => {
    const map = new Map<string, EventOverrideRow[]>();
    for (const o of overrides)
      if (o.cancelled) {
        if (!map.has(o.event_id)) map.set(o.event_id, []);
        map.get(o.event_id)!.push(o);
      }
    return map;
  }, [overrides]);

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Calendar
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Events</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Manage one-off events, recurring services, and per-occurrence changes.
          </p>
        </div>
        <Button onClick={newEvent} variant="hero">
          <Plus className="h-4 w-4" /> New Event
        </Button>
      </div>

      {loading ? (
        <div className="mt-10 text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          {/* Series / event definitions */}
          <section>
            <h2 className="mb-3 font-display text-xl text-primary">Event series</h2>
            <div className="space-y-3">
              {events.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No events yet. Create one to get started.
                </p>
              )}
              {events.map((ev) => (
                <div key={ev.id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg text-primary">{ev.title}</h3>
                        {ev.event_type === "retreat" && <Badge variant="secondary">Retreat</Badge>}
                        {(ev.is_service || ev.event_type === "service") && (
                          <Badge variant="secondary">Service</Badge>
                        )}
                        {(ev.recurrence_rule || ev.recurrence !== "none") && (
                          <Badge variant="outline">Recurring</Badge>
                        )}
                        {!ev.published && <Badge variant="destructive">Hidden</Badge>}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Starts {fmtDateTime(new Date(ev.starts_at))}
                        {ev.location ? ` · ${ev.location}` : ""}
                      </div>
                      {ev.description && (
                        <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                          {ev.description}
                        </p>
                      )}
                      {cancelledByEvent.get(ev.id)?.length ? (
                        <div className="mt-2 text-xs text-muted-foreground">
                          Cancelled dates:{" "}
                          {cancelledByEvent
                            .get(ev.id)!
                            .sort((a, b) => a.occurrence_date.localeCompare(b.occurrence_date))
                            .map((o) => o.occurrence_date)
                            .join(", ")}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <ShareMenu
                        url={
                          ev.event_type === "retreat"
                            ? buildRetreatShareUrl(ev.id)
                            : buildEventShareUrl(ev.id)
                        }
                        title={ev.title}
                        description={ev.description ?? undefined}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setRegistrationFor({ id: ev.id, title: ev.title })}
                        aria-label="Registration"
                        title="Registration &amp; tickets"
                      >
                        <Ticket className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => editEvent(ev)}
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => deleteEvent(ev.id)}
                        aria-label="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Upcoming occurrences */}
          <section>
            <h2 className="mb-3 font-display text-xl text-primary">Upcoming (next 90 days)</h2>
            <div className="space-y-2">
              {occurrences.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nothing scheduled in the next 90 days.
                </p>
              )}
              {occurrences.map((occ) => {
                const parent = events.find((e) => e.id === occ.eventId);
                if (!parent) return null;
                return (
                  <div
                    key={`${occ.eventId}-${occ.occurrenceDate}`}
                    className="flex items-start justify-between gap-3 rounded-md border border-border bg-card px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-primary">
                        {occ.title}
                        {occ.isOverride && (
                          <Badge variant="outline" className="ml-2">
                            Edited
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDateTime(occ.startsAt)}
                        {occ.location ? ` · ${occ.location}` : ""}
                      </div>
                    </div>
                    {occ.isRecurring && (
                      <div className="flex flex-shrink-0 gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => openOverrideEditor(occ, parent)}
                          aria-label="Edit this date"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => cancelOccurrence(occ, parent)}
                          aria-label="Cancel this date"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                        {occ.isOverride && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => restoreOccurrence(occ, parent)}
                            aria-label="Restore"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Event editor */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit event" : "New event"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div>
                <Label>Title</Label>
                <Input
                  value={editing.title ?? ""}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea
                  rows={3}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              {editing.event_type === "retreat" ? (
                <>
                  <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <div>
                      <div className="text-sm font-medium">All day</div>
                      <div className="text-xs text-muted-foreground">Use start/end dates only.</div>
                    </div>
                    <Switch
                      checked={editing.all_day !== false}
                      onCheckedChange={(v) => setEditing({ ...editing, all_day: v })}
                    />
                  </div>
                  {editing.all_day !== false ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>Start date</Label>
                        <Input
                          type="date"
                          value={editing.startDateLocal ?? ""}
                          onChange={(e) =>
                            setEditing({ ...editing, startDateLocal: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label>End date</Label>
                        <Input
                          type="date"
                          value={editing.endDateLocal ?? ""}
                          onChange={(e) => setEditing({ ...editing, endDateLocal: e.target.value })}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>Starts</Label>
                        <Input
                          type="datetime-local"
                          value={editing.startsAtLocal ?? ""}
                          onChange={(e) =>
                            setEditing({ ...editing, startsAtLocal: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label>Ends</Label>
                        <Input
                          type="datetime-local"
                          value={editing.endsAtLocal ?? ""}
                          onChange={(e) => setEditing({ ...editing, endsAtLocal: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Starts at</Label>
                    <Input
                      type="datetime-local"
                      value={editing.startsAtLocal ?? ""}
                      onChange={(e) => setEditing({ ...editing, startsAtLocal: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Duration (min)</Label>
                    <Input
                      type="number"
                      value={editing.duration_minutes ?? 60}
                      onChange={(e) =>
                        setEditing({ ...editing, duration_minutes: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              )}
              <div>
                <Label>Location</Label>
                <Input
                  value={editing.location ?? ""}
                  onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                />
              </div>
              <FacilityPicker
                sourceType="event"
                sourceId={editing.id ?? null}
                selected={editFacilityIds}
                onChange={setEditFacilityIds}
              />
              {editing.event_type !== "retreat" && (
                <RecurrenceRulePicker
                  value={(editing.recurrence_rule as RecurrenceRule | null | undefined) ?? null}
                  onChange={(v) =>
                    setEditing({
                      ...editing,
                      recurrence_rule: v,
                      recurrence: v ? "weekly" : "none",
                    })
                  }
                  start={editing.startsAtLocal ? new Date(editing.startsAtLocal) : undefined}
                />
              )}
              <div>
                <Label>Event type</Label>
                <Select
                  value={(editing.event_type ?? "event") as string}
                  onValueChange={(v) =>
                    setEditing({
                      ...editing,
                      event_type: v as "event" | "service" | "retreat",
                      is_service: v === "service",
                      all_day: v === "retreat" ? (editing.all_day ?? true) : false,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="event">Event</SelectItem>
                    <SelectItem value="service">Worship service</SelectItem>
                    <SelectItem value="retreat">Retreat (multi-day)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-3 rounded-md border border-border p-3">
                {campus.live && (
                  <div>
                    <Label>Campus</Label>
                    <Select
                      value={editing.campus_id ?? "church-wide"}
                      onValueChange={(v) =>
                        setEditing({ ...editing, campus_id: v === "church-wide" ? null : v })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="church-wide">Church-wide (everybody)</SelectItem>
                        {campus.campuses.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Church-wide events show at every campus.
                    </p>
                  </div>
                )}
                <div>
                  <Label>Registration</Label>
                  <Select
                    value={(editing.registration_mode ?? "none") as string}
                    onValueChange={(v) =>
                      setEditing({
                        ...editing,
                        registration_mode: v as "none" | "rsvp" | "registration",
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not required</SelectItem>
                      <SelectItem value="rsvp">RSVP requested</SelectItem>
                      <SelectItem value="registration">Registration required</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {editing.registration_mode && editing.registration_mode !== "none" && (
                  <>
                    <div>
                      <Label>Deadline</Label>
                      <Input
                        type="datetime-local"
                        value={editing.registrationDeadlineLocal ?? ""}
                        onChange={(e) =>
                          setEditing({ ...editing, registrationDeadlineLocal: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label>External registration URL (optional)</Label>
                      <Input
                        type="url"
                        placeholder="https://…"
                        value={editing.registration_url ?? ""}
                        onChange={(e) =>
                          setEditing({ ...editing, registration_url: e.target.value })
                        }
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        If set, the public CTA will link offsite.
                      </p>
                    </div>
                  </>
                )}
              </div>
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <div>
                  <div className="text-sm font-medium">Published</div>
                  <div className="text-xs text-muted-foreground">Visible on the public site.</div>
                </div>
                <Switch
                  checked={editing.published !== false}
                  onCheckedChange={(v) => setEditing({ ...editing, published: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={saveEvent}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Per-occurrence override editor */}
      <Dialog open={!!overrideEditing} onOpenChange={(o) => !o && setOverrideEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit just this date</DialogTitle>
          </DialogHeader>
          {overrideEditing && (
            <OverrideForm
              key={overrideEditing.occurrence.eventId + overrideEditing.occurrence.occurrenceDate}
              occurrence={overrideEditing.occurrence}
              parent={overrideEditing.parent}
              existing={overrideEditing.existing}
              onClose={() => setOverrideEditing(null)}
              onSaved={async () => {
                setOverrideEditing(null);
                await load();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {registrationFor && (
        <Dialog open onOpenChange={(o) => !o && setRegistrationFor(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Registration — {registrationFor.title}</DialogTitle>
              <DialogDescription>
                Take sign-ups here instead of sending people to Eventbrite or a Google Form.
              </DialogDescription>
            </DialogHeader>
            <EventRegistrationPanel eventId={registrationFor.id} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function OverrideForm({
  occurrence,
  parent,
  existing,
  onClose,
  onSaved,
}: {
  occurrence: Occurrence;
  parent: EventRow;
  existing?: EventOverrideRow;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [startsAtLocal, setStartsAtLocal] = useState(
    toLocalInput(existing?.starts_at ?? occurrence.startsAt.toISOString()),
  );
  const [duration, setDuration] = useState<number | "">(existing?.duration_minutes ?? "");

  async function save() {
    const payload = {
      event_id: parent.id,
      occurrence_date: occurrence.occurrenceDate,
      cancelled: false,
      title: title || null,
      description: description || null,
      location: location || null,
      starts_at: startsAtLocal ? fromLocalInput(startsAtLocal) : null,
      duration_minutes: duration === "" ? null : Number(duration),
    };
    const res = existing
      ? await supabase.from("event_overrides").update(payload).eq("id", existing.id)
      : await supabase.from("event_overrides").insert(payload);
    if (res.error) {
      toast.error(res.error.message);
      return;
    }
    toast.success("Saved");
    await onSaved();
  }

  return (
    <>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Original: <strong>{parent.title}</strong> on {occurrence.occurrenceDate}. Leave a field
          blank to inherit from the series.
        </p>
        <div>
          <Label>Title</Label>
          <Input
            placeholder={parent.title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div>
          <Label>Description</Label>
          <Textarea
            rows={2}
            placeholder={parent.description ?? ""}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Starts at</Label>
            <Input
              type="datetime-local"
              value={startsAtLocal}
              onChange={(e) => setStartsAtLocal(e.target.value)}
            />
          </div>
          <div>
            <Label>Duration (min)</Label>
            <Input
              type="number"
              placeholder={String(parent.duration_minutes)}
              value={duration}
              onChange={(e) => setDuration(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>
        </div>
        <div>
          <Label>Location</Label>
          <Input
            placeholder={parent.location ?? ""}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save}>Save</Button>
      </DialogFooter>
    </>
  );
}
