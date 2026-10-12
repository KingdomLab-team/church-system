import { useEffect, useMemo, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { Pencil, Trash2, Plus, AlertTriangle, CalendarDays, Mail, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { expandMany, type EventRow, type EventOverrideRow, type Occurrence } from "@/utils/events";
import {
  buildBusyBlocks,
  type FacilityBookingRow,
  type ProgramScheduleRow,
  type VolunteerOppRow,
  type BusyBlock,
} from "@/utils/facility-bookings";
import { RecurrenceRulePicker } from "@/components/admin/RecurrenceRulePicker";
import type { RecurrenceRule } from "@/utils/recurrence";

interface Facility {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  rental_fee_cents: number | null;
  is_active: boolean;
  display_order: number;
}

type ResStatus = "pending" | "approved" | "declined" | "cancelled";

interface Reservation {
  id: string;
  facility_id: string;
  title: string;
  requester_name: string;
  requester_email: string | null;
  requester_phone: string | null;
  organization: string | null;
  purpose: string | null;
  attendee_count: number | null;
  starts_at: string;
  ends_at: string;
  status: ResStatus;
  internal_notes: string | null;
  source: "admin" | "public_request";
  recurrence_rule: RecurrenceRule | null;
}

interface RentalRequest {
  id: string;
  facility_id: string | null;
  facility_name_snapshot: string | null;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  organization: string | null;
  purpose: string | null;
  attendee_count: number | null;
  starts_at: string;
  ends_at: string;
  message: string | null;
  status: "new" | "reviewed" | "approved" | "declined";
  emailed: boolean;
  created_at: string;
}

const emptyFacility: Omit<Facility, "id"> = {
  name: "",
  description: "",
  capacity: null,
  rental_fee_cents: null,
  is_active: true,
  display_order: 0,
};

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(s: string) {
  return new Date(s);
}

const emptyReservation = (facilityId: string) => ({
  facility_id: facilityId,
  title: "",
  requester_name: "",
  requester_email: "",
  requester_phone: "",
  organization: "",
  purpose: "",
  attendee_count: null as number | null,
  starts_at: toLocalInput(new Date(Date.now() + 60 * 60 * 1000)),
  ends_at: toLocalInput(new Date(Date.now() + 2 * 60 * 60 * 1000)),
  status: "approved" as ResStatus,
  internal_notes: "",
  recurrence_rule: null as RecurrenceRule | null,
});

export function FacilitiesManager() {
  const { isStaff } = useAuth();
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [requests, setRequests] = useState<RentalRequest[]>([]);
  const [eventOccurrences, setEventOccurrences] = useState<Occurrence[]>([]);
  const [bookingBlocks, setBookingBlocks] = useState<BusyBlock[]>([]);
  const [loading, setLoading] = useState(true);

  const [facilityFilter, setFacilityFilter] = useState<string>("all");

  // Facility dialog
  const [fOpen, setFOpen] = useState(false);
  const [fEdit, setFEdit] = useState<Facility | null>(null);
  const [fForm, setFForm] = useState<Omit<Facility, "id">>(emptyFacility);

  // Reservation dialog
  const [rOpen, setROpen] = useState(false);
  const [rEdit, setREdit] = useState<Reservation | null>(null);
  const [rForm, setRForm] = useState(emptyReservation(""));
  const [conflicts, setConflicts] = useState<string[]>([]);

  useEffect(() => {
    void loadAll();
  }, []);
  useScheduleRealtime({ onChange: () => void loadAll() });

  async function loadAll() {
    setLoading(true);
    const [fRes, rRes, reqRes, evRes, ovRes, bRes, pRes, vRes] = await Promise.all([
      supabase.from("facilities").select("*").order("display_order").order("name"),
      supabase.from("facility_reservations").select("*").order("starts_at"),
      supabase
        .from("facility_rental_requests")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("events").select("*").eq("published", true),
      supabase.from("event_overrides").select("*"),
      supabase.from("facility_bookings").select("id,facility_id,source_type,source_id"),
      supabase
        .from("programs")
        .select(
          "id,title,meets_starts_at,meets_duration_minutes,meets_recurrence,meets_recurrence_until,meets_recurrence_count",
        )
        .eq("is_active", true),
      supabase
        .from("volunteer_opportunities")
        .select("id,title,starts_at,ends_at")
        .eq("is_active", true),
    ]);
    setFacilities((fRes.data as Facility[]) ?? []);
    setReservations((rRes.data as Reservation[]) ?? []);
    setRequests((reqRes.data as RentalRequest[]) ?? []);
    const evs = (evRes.data as EventRow[]) ?? [];
    const ovs = (ovRes.data as EventOverrideRow[]) ?? [];
    const from = new Date();
    from.setMonth(from.getMonth() - 2);
    const to = new Date();
    to.setMonth(to.getMonth() + 12);
    setEventOccurrences(expandMany(evs, ovs, from, to));
    setBookingBlocks(
      buildBusyBlocks({
        bookings: (bRes.data as FacilityBookingRow[]) ?? [],
        events: evs,
        eventOverrides: ovs,
        programs: (pRes.data as ProgramScheduleRow[]) ?? [],
        opportunities: (vRes.data as VolunteerOppRow[]) ?? [],
        from,
        to,
      }),
    );
    setLoading(false);
  }

  // Conflict detection
  const computeConflicts = (
    facilityId: string,
    startsISO: string,
    endsISO: string,
    ignoreId?: string,
  ): string[] => {
    const start = new Date(startsISO).getTime();
    const end = new Date(endsISO).getTime();
    if (!(end > start)) return ["End time must be after start time"];
    const out: string[] = [];

    for (const r of reservations) {
      if (r.id === ignoreId) continue;
      if (r.facility_id !== facilityId) continue;
      if (r.status === "cancelled" || r.status === "declined") continue;
      const s = new Date(r.starts_at).getTime();
      const e = new Date(r.ends_at).getTime();
      if (s < end && e > start) {
        out.push(`Overlaps "${r.title}" (${new Date(r.starts_at).toLocaleString()})`);
      }
    }
    const facility = facilities.find((f) => f.id === facilityId);
    const facilityNameLower = facility?.name.toLowerCase() ?? "";
    for (const occ of eventOccurrences) {
      const s = occ.startsAt.getTime();
      const e = s + occ.durationMinutes * 60_000;
      if (s < end && e > start) {
        // Only flag if the event is at this facility (loose match) or is a service
        const locLower = (occ.location ?? "").toLowerCase();
        const matches =
          occ.isService || (facilityNameLower && locLower.includes(facilityNameLower));
        if (matches) {
          out.push(
            `Overlaps church ${occ.isService ? "service" : "event"}: "${occ.title}" (${occ.startsAt.toLocaleString()})`,
          );
        }
      }
    }
    for (const b of bookingBlocks) {
      if (b.facilityId !== facilityId) continue;
      const bs = b.start.getTime();
      const be = b.end.getTime();
      if (bs < end && be > start) out.push(`Overlaps "${b.title}" (${b.start.toLocaleString()})`);
    }
    return out;
  };

  useEffect(() => {
    if (!rOpen || !rForm.facility_id) {
      setConflicts([]);
      return;
    }
    setConflicts(computeConflicts(rForm.facility_id, rForm.starts_at, rForm.ends_at, rEdit?.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rOpen,
    rForm.facility_id,
    rForm.starts_at,
    rForm.ends_at,
    reservations,
    eventOccurrences,
    bookingBlocks,
  ]);

  // Facility CRUD
  function openNewFacility() {
    setFEdit(null);
    setFForm(emptyFacility);
    setFOpen(true);
  }

  function openEditFacility(f: Facility) {
    setFEdit(f);
    const { id: _id, ...rest } = f;
    setFForm(rest);
    setFOpen(true);
  }

  async function saveFacility() {
    if (!fForm.name.trim()) {
      toast.error("Name required");
      return;
    }
    const payload = {
      ...fForm,
      description: fForm.description || null,
      capacity: fForm.capacity ?? null,
      rental_fee_cents: fForm.rental_fee_cents ?? null,
    };
    const { error } = fEdit
      ? await supabase.from("facilities").update(payload).eq("id", fEdit.id)
      : await supabase.from("facilities").insert(payload);
    if (error) return toast.error("Could not save", { description: error.message });
    toast.success(fEdit ? "Updated" : "Added");
    setFOpen(false);
    await loadAll();
  }

  async function deleteFacility(id: string) {
    if (!confirm("Delete facility? Existing reservations will also be deleted.")) return;
    const { error } = await supabase.from("facilities").delete().eq("id", id);
    if (error) return toast.error("Could not delete", { description: error.message });
    toast.success("Removed");
    await loadAll();
  }

  // Reservation CRUD
  function openNewReservation(facilityId?: string) {
    const fid = facilityId || facilities[0]?.id;
    if (!fid) {
      toast.error("Add a facility first");
      return;
    }
    setREdit(null);
    setRForm(emptyReservation(fid));
    setROpen(true);
  }

  function openEditReservation(r: Reservation) {
    setREdit(r);
    setRForm({
      facility_id: r.facility_id,
      title: r.title,
      requester_name: r.requester_name,
      requester_email: r.requester_email ?? "",
      requester_phone: r.requester_phone ?? "",
      organization: r.organization ?? "",
      purpose: r.purpose ?? "",
      attendee_count: r.attendee_count,
      starts_at: toLocalInput(new Date(r.starts_at)),
      ends_at: toLocalInput(new Date(r.ends_at)),
      status: r.status,
      internal_notes: r.internal_notes ?? "",
      recurrence_rule: r.recurrence_rule ?? null,
    });
    setROpen(true);
  }

  async function saveReservation() {
    if (!rForm.title.trim() || !rForm.requester_name.trim()) {
      toast.error("Title and requester name required");
      return;
    }
    if (rForm.requester_email.trim() && !isLikelyEmail(rForm.requester_email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    const startsISO = fromLocalInput(rForm.starts_at).toISOString();
    const endsISO = fromLocalInput(rForm.ends_at).toISOString();
    if (new Date(endsISO) <= new Date(startsISO)) {
      toast.error("End time must be after start time");
      return;
    }
    const payload = {
      facility_id: rForm.facility_id,
      title: rForm.title.trim(),
      requester_name: rForm.requester_name.trim(),
      requester_email: rForm.requester_email || null,
      requester_phone: rForm.requester_phone || null,
      organization: rForm.organization || null,
      purpose: rForm.purpose || null,
      attendee_count: rForm.attendee_count ?? null,
      starts_at: startsISO,
      ends_at: endsISO,
      status: rForm.status,
      internal_notes: rForm.internal_notes || null,
      source: "admin" as const,
      recurrence_rule: (rForm.recurrence_rule ?? null) as never,
    };
    const { error } = rEdit
      ? await supabase.from("facility_reservations").update(payload).eq("id", rEdit.id)
      : await supabase.from("facility_reservations").insert(payload);
    if (error) return toast.error("Could not save", { description: error.message });
    toast.success(rEdit ? "Updated" : "Reserved");
    setROpen(false);
    await loadAll();
  }

  async function deleteReservation(id: string) {
    if (!confirm("Delete this reservation?")) return;
    const { error } = await supabase.from("facility_reservations").delete().eq("id", id);
    if (error) return toast.error("Could not delete", { description: error.message });
    toast.success("Removed");
    await loadAll();
  }

  // Rental request actions
  async function approveRequest(req: RentalRequest) {
    if (!req.facility_id) {
      toast.error("Linked facility no longer exists. Edit the request first.");
      return;
    }
    const ins = await supabase
      .from("facility_reservations")
      .insert({
        facility_id: req.facility_id,
        title: req.purpose || `${req.organization || req.requester_name} reservation`,
        requester_name: req.requester_name,
        requester_email: req.requester_email,
        requester_phone: req.requester_phone,
        organization: req.organization,
        purpose: req.purpose,
        attendee_count: req.attendee_count,
        starts_at: req.starts_at,
        ends_at: req.ends_at,
        status: "approved" as ResStatus,
        source: "public_request" as const,
      })
      .select("id")
      .single();
    if (ins.error) return toast.error("Could not approve", { description: ins.error.message });
    await supabase
      .from("facility_rental_requests")
      .update({ status: "approved", reservation_id: ins.data.id })
      .eq("id", req.id);
    toast.success("Reservation created");
    await loadAll();
  }

  async function declineRequest(req: RentalRequest) {
    await supabase.from("facility_rental_requests").update({ status: "declined" }).eq("id", req.id);
    toast.success("Request declined");
    await loadAll();
  }

  async function deleteRequest(id: string) {
    if (!confirm("Delete this request?")) return;
    await supabase.from("facility_rental_requests").delete().eq("id", id);
    await loadAll();
  }

  const visibleReservations = useMemo(() => {
    type Row = {
      id: string;
      title: string;
      facility_id: string | null;
      starts_at: string;
      ends_at: string;
      status: string;
      requester_name: string;
      organization: string | null;
      kind:
        | "reservation"
        | "event"
        | "service"
        | "sunday_school"
        | "ministry"
        | "mission"
        | "program"
        | "volunteer";
      isLinked?: boolean;
    };
    const rows: Row[] = reservations.map((r) => ({
      id: `res-${r.id}`,
      title: r.title,
      facility_id: r.facility_id,
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      status: r.status,
      requester_name: r.requester_name,
      organization: r.organization,
      kind: "reservation",
    }));
    for (const b of bookingBlocks) {
      rows.push({
        id: `${b.type}-${b.sourceId}-${b.start.getTime()}`,
        title: b.title,
        facility_id: b.facilityId,
        starts_at: b.start.toISOString(),
        ends_at: b.end.toISOString(),
        status: b.type,
        requester_name: "—",
        organization: null,
        kind: b.type as Row["kind"],
        isLinked: true,
      });
    }
    return rows
      .filter((r) => facilityFilter === "all" || r.facility_id === facilityFilter)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }, [reservations, bookingBlocks, facilityFilter]);

  const newRequestCount = requests.filter((r) => r.status === "new").length;

  if (!isStaff) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Staff access required.
        </CardContent>
      </Card>
    );
  }

  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? "—";

  return (
    <Tabs defaultValue="calendar" className="space-y-4">
      <TabsList>
        <TabsTrigger value="calendar">
          <CalendarDays className="mr-1 h-4 w-4" />
          Calendar
        </TabsTrigger>
        <TabsTrigger value="facilities">Facilities</TabsTrigger>
        <TabsTrigger value="requests">
          Requests{" "}
          {newRequestCount > 0 && (
            <span className="ml-1 rounded-full bg-gold px-2 py-0.5 text-[10px] text-gold-foreground">
              {newRequestCount}
            </span>
          )}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="calendar">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="font-display text-xl text-primary">
                Reservation Calendar
              </CardTitle>
              <p className="text-sm text-muted-foreground">All scheduled facility reservations.</p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={facilityFilter} onValueChange={setFacilityFilter}>
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All facilities</SelectItem>
                  {facilities.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="hero" size="sm" onClick={() => openNewReservation()}>
                <Plus className="h-4 w-4" /> New reservation
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
            ) : visibleReservations.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No reservations yet.
              </div>
            ) : (
              <div className="space-y-2">
                {visibleReservations.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-start gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{r.title}</span>
                        <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                          {facilityName(r.facility_id)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${
                            r.status === "approved"
                              ? "bg-green-500/15 text-green-700"
                              : r.status === "pending"
                                ? "bg-yellow-500/15 text-yellow-700"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {new Date(r.starts_at).toLocaleString()} →{" "}
                        {new Date(r.ends_at).toLocaleString()}
                      </div>
                      <div className="mt-1 text-xs">
                        {r.kind === "reservation" ? (
                          <>
                            <span className="text-muted-foreground">Reserved by</span>{" "}
                            {r.requester_name}
                            {r.organization && (
                              <span className="text-muted-foreground"> · {r.organization}</span>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground capitalize">
                            From {String(r.kind).replace("_", " ")} schedule
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {r.kind === "reservation" &&
                        (() => {
                          const original = reservations.find((x) => `res-${x.id}` === r.id);
                          if (!original) return null;
                          return (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditReservation(original)}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => deleteReservation(original.id)}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </>
                          );
                        })()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="facilities">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="font-display text-xl text-primary">Facilities</CardTitle>
              <p className="text-sm text-muted-foreground">Spaces available for rental.</p>
            </div>
            <Button variant="hero" size="sm" onClick={openNewFacility}>
              <Plus className="h-4 w-4" /> Add facility
            </Button>
          </CardHeader>
          <CardContent>
            {facilities.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No facilities yet.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {facilities.map((f) => (
                  <div
                    key={f.id}
                    className={`rounded-lg border border-border bg-card p-3 ${!f.is_active ? "opacity-60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{f.name}</div>
                        {f.description && (
                          <div className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                            {f.description}
                          </div>
                        )}
                        <div className="mt-1 text-xs text-muted-foreground">
                          {f.capacity ? `Capacity ${f.capacity}` : "Capacity —"}
                          {f.rental_fee_cents != null
                            ? ` · $${(f.rental_fee_cents / 100).toFixed(2)}`
                            : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => openEditFacility(f)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => deleteFacility(f.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="requests">
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl text-primary">
              Public Rental Requests
            </CardTitle>
            <p className="text-sm text-muted-foreground">Submitted from the public website.</p>
          </CardHeader>
          <CardContent>
            {requests.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No requests yet.
              </div>
            ) : (
              <div className="space-y-2">
                {requests.map((req) => (
                  <div key={req.id} className="rounded-lg border border-border bg-card p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {req.facility_name_snapshot ?? facilityName(req.facility_id)}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${
                              req.status === "new"
                                ? "bg-gold/20 text-gold"
                                : req.status === "approved"
                                  ? "bg-green-500/15 text-green-700"
                                  : req.status === "declined"
                                    ? "bg-red-500/15 text-red-700"
                                    : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {req.status}
                          </span>
                          {req.emailed && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Mail className="h-3 w-3" />
                              Emailed
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {new Date(req.starts_at).toLocaleString()} →{" "}
                          {new Date(req.ends_at).toLocaleString()}
                        </div>
                        <div className="mt-1 text-sm">
                          {req.requester_name}
                          {req.organization && (
                            <span className="text-muted-foreground"> · {req.organization}</span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {req.requester_email}
                          {req.requester_phone ? ` · ${req.requester_phone}` : ""}
                          {req.attendee_count ? ` · ${req.attendee_count} attendees` : ""}
                        </div>
                        {req.purpose && (
                          <div className="mt-1 text-xs">
                            <span className="text-muted-foreground">Purpose:</span> {req.purpose}
                          </div>
                        )}
                        {req.message && (
                          <div className="mt-1 text-xs italic text-muted-foreground">
                            “{req.message}”
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {req.status === "new" && (
                          <>
                            <Button size="sm" variant="hero" onClick={() => approveRequest(req)}>
                              <Check className="h-3 w-3" /> Approve
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => declineRequest(req)}>
                              <X className="h-3 w-3" /> Decline
                            </Button>
                          </>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => deleteRequest(req.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* Facility dialog */}
      <Dialog open={fOpen} onOpenChange={setFOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{fEdit ? "Edit facility" : "Add facility"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name</Label>
              <Input
                value={fForm.name}
                onChange={(e) => setFForm({ ...fForm, name: e.target.value })}
                placeholder="Fellowship Hall"
              />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                rows={3}
                value={fForm.description ?? ""}
                onChange={(e) => setFForm({ ...fForm, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Capacity</Label>
                <Input
                  type="number"
                  value={fForm.capacity ?? ""}
                  onChange={(e) =>
                    setFForm({ ...fForm, capacity: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </div>
              <div>
                <Label>Rental fee (USD)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={
                    fForm.rental_fee_cents != null ? (fForm.rental_fee_cents / 100).toString() : ""
                  }
                  onChange={(e) =>
                    setFForm({
                      ...fForm,
                      rental_fee_cents: e.target.value
                        ? Math.round(Number(e.target.value) * 100)
                        : null,
                    })
                  }
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label className="text-sm">Active</Label>
                <p className="text-xs text-muted-foreground">
                  When off, hidden from the public site.
                </p>
              </div>
              <Switch
                checked={fForm.is_active}
                onCheckedChange={(v) => setFForm({ ...fForm, is_active: v })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveFacility}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reservation dialog */}
      <Dialog open={rOpen} onOpenChange={setROpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{rEdit ? "Edit reservation" : "New reservation"}</DialogTitle>
            <DialogDescription>
              Internal details aren't shown on the public calendar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Facility</Label>
              <Select
                value={rForm.facility_id}
                onValueChange={(v) => setRForm({ ...rForm, facility_id: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {facilities.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Title</Label>
              <Input
                value={rForm.title}
                onChange={(e) => setRForm({ ...rForm, title: e.target.value })}
                placeholder="Smith family reunion"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Start</Label>
                <Input
                  type="datetime-local"
                  value={rForm.starts_at}
                  onChange={(e) => setRForm({ ...rForm, starts_at: e.target.value })}
                />
              </div>
              <div>
                <Label>End</Label>
                <Input
                  type="datetime-local"
                  value={rForm.ends_at}
                  onChange={(e) => setRForm({ ...rForm, ends_at: e.target.value })}
                />
              </div>
            </div>
            {conflicts.length > 0 && (
              <div className="rounded-md border border-yellow-500/50 bg-yellow-500/10 p-3 text-xs text-yellow-900 dark:text-yellow-200">
                <div className="mb-1 flex items-center gap-1 font-medium">
                  <AlertTriangle className="h-3 w-3" /> Conflict warning
                </div>
                <ul className="list-disc pl-4">
                  {conflicts.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
                <div className="mt-1 text-[11px] opacity-80">
                  You can still save — admins may double-book intentionally.
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Requester name</Label>
                <Input
                  value={rForm.requester_name}
                  onChange={(e) => setRForm({ ...rForm, requester_name: e.target.value })}
                />
              </div>
              <div>
                <Label>Organization</Label>
                <Input
                  value={rForm.organization}
                  onChange={(e) => setRForm({ ...rForm, organization: e.target.value })}
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={rForm.requester_email}
                  onChange={(e) => setRForm({ ...rForm, requester_email: e.target.value })}
                />
              </div>
              <div>
                <Label>Phone</Label>
                <Input
                  value={rForm.requester_phone}
                  onChange={(e) => setRForm({ ...rForm, requester_phone: e.target.value })}
                />
              </div>
              <div>
                <Label>Attendees</Label>
                <Input
                  type="number"
                  value={rForm.attendee_count ?? ""}
                  onChange={(e) =>
                    setRForm({
                      ...rForm,
                      attendee_count: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </div>
              <div>
                <Label>Status</Label>
                <Select
                  value={rForm.status}
                  onValueChange={(v) => setRForm({ ...rForm, status: v as ResStatus })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="declined">Declined</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Purpose</Label>
              <Input
                value={rForm.purpose}
                onChange={(e) => setRForm({ ...rForm, purpose: e.target.value })}
              />
            </div>
            <div>
              <Label>Internal notes</Label>
              <Textarea
                rows={3}
                value={rForm.internal_notes}
                onChange={(e) => setRForm({ ...rForm, internal_notes: e.target.value })}
                placeholder="Only visible to staff."
              />
            </div>
            <RecurrenceRulePicker
              value={rForm.recurrence_rule ?? null}
              onChange={(v) => setRForm({ ...rForm, recurrence_rule: v })}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setROpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveReservation}>{rEdit ? "Save" : "Reserve"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
