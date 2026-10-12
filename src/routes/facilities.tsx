import { useCallback, useEffect, useMemo, useState } from "react";
import { seoLinks } from "@/lib/seo";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { submitRentalRequest } from "@/utils/facilities.functions";
import { expandMany, type EventRow, type EventOverrideRow, type Occurrence } from "@/utils/events";
import {
  buildBusyBlocks,
  type FacilityBookingRow,
  type ProgramScheduleRow,
  type VolunteerOppRow,
  type BusyBlock,
} from "@/utils/facility-bookings";

export const Route = createFileRoute("/facilities")({
  head: () => ({
    meta: [
      { title: "Facility Rentals" },
      {
        name: "description",
        content:
          "Browse availability and request to rent our Fellowship Hall and other church facilities.",
      },
      { property: "og:title", content: "Facility Rentals" },
      ...seoLinks("/facilities").meta,
    ],
    links: seoLinks("/facilities").links,
  }),
  component: FacilitiesPage,
});

interface Facility {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  rental_fee_cents: number | null;
}

interface AvailabilityRow {
  id: string;
  facility_id: string;
  starts_at: string;
  ends_at: string;
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function endOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}
function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function FacilitiesPage() {
  const submit = useServerFn(submitRentalRequest);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [availability, setAvailability] = useState<AvailabilityRow[]>([]);
  const [serviceOccurrences, setServiceOccurrences] = useState<Occurrence[]>([]);
  const [bookingBlocks, setBookingBlocks] = useState<BusyBlock[]>([]);
  const [selectedFacility, setSelectedFacility] = useState<string>("");
  const [month, setMonth] = useState<Date>(startOfMonth(new Date()));
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    requester_name: "",
    requester_email: "",
    requester_phone: "",
    organization: "",
    purpose: "",
    attendee_count: "",
    starts_at: "",
    ends_at: "",
    message: "",
  });

  const load = useCallback(async () => {
    const [fRes, aRes, evRes, ovRes, bRes, pRes, vRes] = await Promise.all([
      supabase
        .from("facilities")
        .select("id, name, description, capacity, rental_fee_cents")
        .eq("is_active", true)
        .order("display_order")
        .order("name"),
      supabase.from("facility_availability").select("*"),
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
    setAvailability((aRes.data as AvailabilityRow[]) ?? []);
    const evs = (evRes.data as EventRow[]) ?? [];
    const ovs = (ovRes.data as EventOverrideRow[]) ?? [];
    const from = new Date();
    from.setMonth(from.getMonth() - 1);
    const to = new Date();
    to.setMonth(to.getMonth() + 12);
    setServiceOccurrences(expandMany(evs, ovs, from, to));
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
    setSelectedFacility((cur) => cur || (fRes.data && fRes.data[0] ? fRes.data[0].id : ""));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useScheduleRealtime({ onChange: () => void load() });

  // Build a map of date -> busy times for selected facility
  const busyByDate = useMemo(() => {
    const map = new Map<string, { start: Date; end: Date; label: string }[]>();
    if (!selectedFacility) return map;
    const facility = facilities.find((f) => f.id === selectedFacility);
    const facilityNameLower = facility?.name.toLowerCase() ?? "";

    for (const row of availability) {
      if (row.facility_id !== selectedFacility) continue;
      const s = new Date(row.starts_at);
      const key = ymd(s);
      const arr = map.get(key) ?? [];
      arr.push({ start: s, end: new Date(row.ends_at), label: "Reserved" });
      map.set(key, arr);
    }
    for (const occ of serviceOccurrences) {
      const locLower = (occ.location ?? "").toLowerCase();
      const matches = occ.isService || (facilityNameLower && locLower.includes(facilityNameLower));
      if (!matches) continue;
      const s = occ.startsAt;
      const key = ymd(s);
      const arr = map.get(key) ?? [];
      arr.push({
        start: s,
        end: new Date(s.getTime() + occ.durationMinutes * 60_000),
        label: occ.isService ? "Service" : "Church event",
      });
      map.set(key, arr);
    }
    for (const b of bookingBlocks) {
      if (b.facilityId !== selectedFacility) continue;
      const key = ymd(b.start);
      const arr = map.get(key) ?? [];
      const labelMap: Record<string, string> = {
        event: "Event",
        program: "Ministry",
        ministry: "Ministry",
        mission: "Mission",
        sunday_school: "Sunday School",
        volunteer: "Volunteer",
        reservation: "Reserved",
        service: "Service",
      };
      arr.push({ start: b.start, end: b.end, label: labelMap[b.type] ?? "Booked" });
      map.set(key, arr);
    }
    return map;
  }, [availability, serviceOccurrences, bookingBlocks, selectedFacility, facilities]);

  // Calendar grid
  const monthStart = startOfMonth(month);
  const monthEnd = endOfMonth(month);
  const gridStart = new Date(monthStart);
  gridStart.setDate(1 - monthStart.getDay());
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    days.push(d);
  }

  const selectedFacilityObj = facilities.find((f) => f.id === selectedFacility);

  // Conflict warning for the form
  const formConflict = useMemo(() => {
    if (!form.starts_at || !form.ends_at || !selectedFacility) return null;
    const s = new Date(form.starts_at).getTime();
    const e = new Date(form.ends_at).getTime();
    if (!(e > s)) return null;
    for (const row of availability) {
      if (row.facility_id !== selectedFacility) continue;
      const rs = new Date(row.starts_at).getTime();
      const re = new Date(row.ends_at).getTime();
      if (rs < e && re > s)
        return "This time overlaps with an existing reservation. We may not be able to accommodate it.";
    }
    const facilityNameLower = selectedFacilityObj?.name.toLowerCase() ?? "";
    for (const occ of serviceOccurrences) {
      const locLower = (occ.location ?? "").toLowerCase();
      const matches = occ.isService || (facilityNameLower && locLower.includes(facilityNameLower));
      if (!matches) continue;
      const os = occ.startsAt.getTime();
      const oe = os + occ.durationMinutes * 60_000;
      if (os < e && oe > s)
        return `This time overlaps a church ${occ.isService ? "service" : "event"} ("${occ.title}").`;
    }
    for (const b of bookingBlocks) {
      if (b.facilityId !== selectedFacility) continue;
      const os = b.start.getTime();
      const oe = b.end.getTime();
      if (os < e && oe > s) return `This time overlaps "${b.title}".`;
    }
    return null;
  }, [
    form.starts_at,
    form.ends_at,
    selectedFacility,
    availability,
    serviceOccurrences,
    bookingBlocks,
    selectedFacilityObj,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFacility || !selectedFacilityObj) return toast.error("Please choose a facility");
    if (!form.requester_name.trim() || !form.requester_email.trim())
      return toast.error("Name and email are required");
    if (!isLikelyEmail(form.requester_email)) return toast.error(EMAIL_ERROR);
    if (!form.starts_at || !form.ends_at) return toast.error("Please pick a start and end time");
    if (new Date(form.ends_at) <= new Date(form.starts_at))
      return toast.error("End must be after start");

    setSubmitting(true);
    const result = await submit({
      data: {
        facility_id: selectedFacility,
        facility_name: selectedFacilityObj.name,
        requester_name: form.requester_name.trim(),
        requester_email: form.requester_email.trim(),
        requester_phone: form.requester_phone.trim(),
        organization: form.organization.trim(),
        purpose: form.purpose.trim(),
        attendee_count: form.attendee_count ? Number(form.attendee_count) : null,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        message: form.message.trim(),
      },
    }).catch((err) => ({ ok: false as const, reason: err.message }));
    setSubmitting(false);

    if (result.ok) {
      toast.success("Request sent! The church office will be in touch.");
      setForm({
        requester_name: "",
        requester_email: "",
        requester_phone: "",
        organization: "",
        purpose: "",
        attendee_count: "",
        starts_at: "",
        ends_at: "",
        message: "",
      });
    } else {
      toast.error("Could not submit request", { description: String(result.reason ?? "") });
    }
  }

  const monthLabel = month.toLocaleString("en-US", { month: "long", year: "numeric" });

  return (
    <PublicLayout>
      <PageHero pageKey="facilities" />

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-6">
        {facilities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            No facilities are currently listed for rental.
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
            {/* Availability column */}
            <div>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-gold">
                    Choose a facility
                  </Label>
                  <Select value={selectedFacility} onValueChange={setSelectedFacility}>
                    <SelectTrigger className="mt-1 w-72">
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
                <div className="flex items-center gap-2">
                  <Button
                    aria-label="Previous month"
                    variant="ghost"
                    size="icon"
                    onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="min-w-[160px] text-center font-display text-lg text-primary">
                    {monthLabel}
                  </div>
                  <Button
                    aria-label="Next month"
                    variant="ghost"
                    size="icon"
                    onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {selectedFacilityObj && (
                <div className="mb-4 rounded-lg border border-border bg-card p-4">
                  <div className="font-display text-lg text-primary">
                    {selectedFacilityObj.name}
                  </div>
                  {selectedFacilityObj.description && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedFacilityObj.description}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    {selectedFacilityObj.capacity && (
                      <span>Capacity: {selectedFacilityObj.capacity}</span>
                    )}
                    {selectedFacilityObj.rental_fee_cents != null && (
                      <span>
                        Rental fee: ${(selectedFacilityObj.rental_fee_cents / 100).toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-border bg-card p-3">
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] uppercase tracking-widest text-muted-foreground">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div key={d} className="py-2">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {days.map((d, i) => {
                    const inMonth = d.getMonth() === month.getMonth();
                    const past = d < new Date(new Date().setHours(0, 0, 0, 0));
                    const key = ymd(d);
                    const busy = busyByDate.get(key) ?? [];
                    return (
                      <div
                        key={i}
                        className={`min-h-[78px] rounded-md border p-1.5 text-left text-[11px] ${
                          inMonth
                            ? "border-border bg-background"
                            : "border-transparent bg-muted/30 text-muted-foreground"
                        } ${past ? "opacity-50" : ""}`}
                      >
                        <div className="text-xs font-medium">{d.getDate()}</div>
                        <div className="mt-1 space-y-0.5">
                          {busy.slice(0, 3).map((b, idx) => (
                            <div
                              key={idx}
                              className="truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] text-primary"
                            >
                              {b.start.toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                              })}{" "}
                              {b.label}
                            </div>
                          ))}
                          {busy.length > 3 && (
                            <div className="text-[10px] text-muted-foreground">
                              +{busy.length - 3} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Reservation details aren't shown publicly — only that the time is busy. Members
                  can sign in for more info.
                </p>
              </div>
            </div>

            {/* Request form */}
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-2xl text-primary">
                  Request to rent
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  We'll email the church office and follow up with you to confirm.
                </p>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <Label>Facility</Label>
                    <Select value={selectedFacility} onValueChange={setSelectedFacility}>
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
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Start *</Label>
                      <Input
                        type="datetime-local"
                        required
                        value={form.starts_at}
                        onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>End *</Label>
                      <Input
                        type="datetime-local"
                        required
                        value={form.ends_at}
                        onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                      />
                    </div>
                  </div>
                  {formConflict && (
                    <div className="rounded-md border border-yellow-500/50 bg-yellow-500/10 p-2 text-xs text-yellow-900 dark:text-yellow-200">
                      <div className="flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        {formConflict}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Your name *</Label>
                      <Input
                        required
                        maxLength={200}
                        value={form.requester_name}
                        onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Email *</Label>
                      <Input
                        type="email"
                        required
                        maxLength={320}
                        value={form.requester_email}
                        onChange={(e) => setForm({ ...form, requester_email: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Phone</Label>
                      <Input
                        type="tel"
                        maxLength={40}
                        value={form.requester_phone}
                        onChange={(e) => setForm({ ...form, requester_phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Organization</Label>
                      <Input
                        maxLength={200}
                        value={form.organization}
                        onChange={(e) => setForm({ ...form, organization: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Attendees</Label>
                      <Input
                        type="number"
                        min={1}
                        max={10000}
                        value={form.attendee_count}
                        onChange={(e) => setForm({ ...form, attendee_count: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Purpose</Label>
                      <Input
                        maxLength={500}
                        value={form.purpose}
                        onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                        placeholder="Wedding reception"
                      />
                    </div>
                  </div>
                  <div>
                    <Label>Anything else we should know?</Label>
                    <Textarea
                      rows={4}
                      maxLength={5000}
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                    />
                  </div>
                  <Button type="submit" variant="hero" disabled={submitting} className="w-full">
                    {submitting ? "Sending…" : "Send request"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
