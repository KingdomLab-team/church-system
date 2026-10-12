import { useEffect, useState } from "react";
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
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { Pencil, Trash2, Plus, Upload, GripVertical, Users, X } from "lucide-react";
import { ProgramRegistrationsDialog } from "@/components/admin/ProgramRegistrationsDialog";
import { FacilityPicker, saveFacilityBookings } from "@/components/admin/FacilityPicker";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { type EventRecurrence } from "@/utils/events";
import type { RecurrenceRule, Weekday } from "@/utils/recurrence";
import { WEEKDAYS, WEEKDAY_LABEL } from "@/utils/recurrence";
import { RecurrenceRulePicker } from "@/components/admin/RecurrenceRulePicker";
import { ShareMenu } from "@/components/site/ShareMenu";
import { buildProgramAnchorUrl } from "@/lib/share";
import { Switch } from "@/components/ui/switch";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type Kind = "mission" | "ministry" | "sunday_school";

const KIND_LABEL: Record<Kind, { singular: string; plural: string }> = {
  mission: { singular: "mission", plural: "Missions" },
  ministry: { singular: "ministry", plural: "Ministries" },
  sunday_school: { singular: "Sunday School class", plural: "Sunday School Classes" },
};

interface Program {
  id: string;
  kind: Kind;
  audience: string | null;
  title: string;
  description: string | null;
  photo_url: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_ongoing: boolean;
  schedule_note: string | null;
  is_active: boolean;
  display_order: number;
  leader_name: string | null;
  leader_email: string | null;
  leader_phone: string | null;
  location: string | null;
  cost_cents: number | null;
  capacity: number | null;
  recurring_schedule: string | null;
  gallery_urls: string[];
  meets_starts_at: string | null;
  meets_duration_minutes: number | null;
  meets_recurrence: EventRecurrence;
  meets_recurrence_until: string | null;
  meets_recurrence_count: number | null;
  recurrence_rule: RecurrenceRule | null;
}

const empty: Omit<Program, "id"> = {
  kind: "mission",
  audience: "",
  title: "",
  description: "",
  photo_url: "",
  starts_on: null,
  ends_on: null,
  is_ongoing: false,
  schedule_note: "",
  is_active: true,
  display_order: 0,
  leader_name: "",
  leader_email: "",
  leader_phone: "",
  location: "",
  cost_cents: null,
  capacity: null,
  recurring_schedule: "",
  gallery_urls: [],
  meets_starts_at: null,
  meets_duration_minutes: null,
  meets_recurrence: "none",
  meets_recurrence_until: null,
  meets_recurrence_count: null,
  recurrence_rule: null,
};

export function formatWhen(
  p: Pick<Program, "starts_on" | "ends_on" | "is_ongoing" | "schedule_note">,
) {
  if (p.is_ongoing && p.schedule_note) return p.schedule_note;
  if (p.is_ongoing) return "Ongoing";
  const fmt = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  if (p.starts_on && p.ends_on && p.starts_on !== p.ends_on)
    return `${fmt(p.starts_on)} – ${fmt(p.ends_on)}`;
  if (p.starts_on) return fmt(p.starts_on);
  if (p.schedule_note) return p.schedule_note;
  return "";
}

function SortableCard({
  p,
  onEdit,
  onDelete,
  onToggle,
  onRoster,
}: {
  p: Program;
  onEdit: (p: Program) => void;
  onDelete: (id: string) => void;
  onToggle: (p: Program, v: boolean) => void;
  onRoster: (p: Program) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: p.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex gap-3 rounded-lg border border-border bg-card p-3 ${!p.is_active ? "opacity-60" : ""}`}
    >
      <button
        type="button"
        className="flex cursor-grab items-center text-muted-foreground hover:text-foreground active:cursor-grabbing"
        aria-label="Drag"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      {p.photo_url ? (
        <img
          src={p.photo_url}
          alt={p.title}
          className="h-16 w-16 shrink-0 rounded-md object-cover"
        />
      ) : (
        <div className="h-16 w-16 shrink-0 rounded-md bg-gradient-to-br from-gold to-primary" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate font-medium">{p.title}</div>
          {!p.is_active && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              Hidden
            </span>
          )}
        </div>
        <div className="truncate text-xs text-muted-foreground">{formatWhen(p) || "—"}</div>
        {(p.leader_name || p.location) && (
          <div className="truncate text-[11px] text-muted-foreground">
            {[p.leader_name, p.location].filter(Boolean).join(" · ")}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <Switch
            checked={p.is_active}
            onCheckedChange={(v) => onToggle(p, v)}
            aria-label="Active"
          />
          <span className="text-[11px] text-muted-foreground">
            {p.is_active ? "Active" : "Inactive"}
          </span>
          {p.kind && (
            <ShareMenu
              url={buildProgramAnchorUrl(p.kind, p.id)}
              title={p.title}
              description={p.description ?? undefined}
            />
          )}
          <Button size="sm" variant="ghost" title="Registrations" onClick={() => onRoster(p)}>
            <Users className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onEdit(p)}>
            <Pencil className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDelete(p.id)}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ProgramsManager({ kindFilter }: { kindFilter?: Kind } = {}) {
  const { isStaff } = useAuth();
  const [items, setItems] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Program | null>(null);
  const [form, setForm] = useState<Omit<Program, "id">>(empty);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [rosterFor, setRosterFor] = useState<Program | null>(null);
  const [editFacilityIds, setEditFacilityIds] = useState<string[]>([]);
  const [meetMode, setMeetMode] = useState<"recurring" | "specific">("recurring");
  // Recurring-mode state (decoupled from meets_starts_at calendar date):
  const [recDays, setRecDays] = useState<Weekday[]>([]);
  const [recTime, setRecTime] = useState<string>(""); // "HH:MM"

  async function handleGalleryUpload(file: File) {
    setGalleryUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("program-photos")
      .upload(path, file, { upsert: false });
    if (error) {
      toast.error("Upload failed", { description: error.message });
      setGalleryUploading(false);
      return;
    }
    const { data } = supabase.storage.from("program-photos").getPublicUrl(path);
    setForm((f) => ({ ...f, gallery_urls: [...(f.gallery_urls ?? []), data.publicUrl] }));
    setGalleryUploading(false);
  }
  function removeGallery(url: string) {
    setForm((f) => ({ ...f, gallery_urls: (f.gallery_urls ?? []).filter((u) => u !== url) }));
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    void load();
  }, []);
  useScheduleRealtime({ onChange: () => void load() });

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("programs")
      .select("*")
      .order("kind")
      .order("display_order")
      .order("starts_on", { ascending: false, nullsFirst: false });
    if (error) toast.error("Could not load", { description: error.message });
    setItems((data as Program[]) ?? []);
    setLoading(false);
  }

  function openNew(kind: Kind) {
    setEditing(null);
    setForm({ ...empty, kind });
    setEditFacilityIds([]);
    setMeetMode(kind === "sunday_school" ? "recurring" : "specific");
    setRecDays(kind === "sunday_school" ? ["SU"] : []);
    setRecTime(kind === "sunday_school" ? "09:00" : "");
    setOpen(true);
  }
  async function openEdit(p: Program) {
    setEditing(p);
    const { id: _id, ...rest } = p;
    setForm(rest);
    const { data } = await supabase
      .from("facility_bookings")
      .select("facility_id")
      .eq("source_type", "program")
      .eq("source_id", p.id);
    setEditFacilityIds(((data ?? []) as { facility_id: string }[]).map((r) => r.facility_id));
    // Detect recurring-mode: weekly rule with byweekday + a meets_starts_at time.
    const r = p.recurrence_rule;
    if (r && r.freq === "weekly" && (r.byweekday?.length ?? 0) > 0 && p.meets_starts_at) {
      setMeetMode("recurring");
      setRecDays(r.byweekday ?? []);
      const d = new Date(p.meets_starts_at);
      setRecTime(
        `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      setMeetMode(p.kind === "sunday_school" && !p.meets_starts_at ? "recurring" : "specific");
      setRecDays(r?.byweekday ?? (p.kind === "sunday_school" ? ["SU"] : []));
      if (p.meets_starts_at) {
        const d = new Date(p.meets_starts_at);
        setRecTime(
          `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
        );
      } else {
        setRecTime(p.kind === "sunday_school" ? "09:00" : "");
      }
    }
    setOpen(true);
  }

  async function handleUpload(file: File) {
    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("program-photos")
      .upload(path, file, { upsert: false });
    if (error) {
      toast.error("Upload failed", { description: error.message });
      setUploading(false);
      return;
    }
    const { data } = supabase.storage.from("program-photos").getPublicUrl(path);
    setForm((f) => ({ ...f, photo_url: data.publicUrl }));
    setUploading(false);
  }

  async function save() {
    if (!form.title) {
      toast.error("Title is required");
      return;
    }
    if (form.leader_email && form.leader_email.trim() && !isLikelyEmail(form.leader_email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    setSaving(true);
    // Compose meeting time from recurring mode if active.
    let meetsStartsAt = form.meets_starts_at || null;
    let recRule: RecurrenceRule | null = form.recurrence_rule ?? null;
    let meetsRecurrence: EventRecurrence = form.meets_recurrence ?? "none";
    if (meetMode === "recurring") {
      if (recDays.length === 0 || !recTime) {
        setSaving(false);
        toast.error("Pick at least one day and a time of day");
        return;
      }
      const [hh, mm] = recTime.split(":").map((s) => Number(s));
      const dayIdx: Record<Weekday, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
      const wantedIdx = recDays.map((d) => dayIdx[d]);
      // Anchor: next upcoming date matching any selected weekday at chosen time.
      const now = new Date();
      const anchor = new Date(now);
      anchor.setSeconds(0, 0);
      anchor.setHours(hh, mm, 0, 0);
      let added = 0;
      while (added < 14 && (!wantedIdx.includes(anchor.getDay()) || anchor < now)) {
        anchor.setDate(anchor.getDate() + 1);
        added++;
      }
      meetsStartsAt = anchor.toISOString();
      const existingEnd = recRule?.end ?? { type: "never" as const };
      recRule = { freq: "weekly", interval: 1, byweekday: recDays, end: existingEnd };
      meetsRecurrence = "weekly";
    }
    const payload = {
      ...form,
      description: form.description || null,
      photo_url: form.photo_url || null,
      schedule_note: form.schedule_note || null,
      starts_on: form.starts_on || null,
      ends_on: form.ends_on || null,
      leader_name: form.leader_name || null,
      leader_email: form.leader_email || null,
      leader_phone: form.leader_phone || null,
      location: form.location || null,
      audience: form.audience || null,
      recurring_schedule: form.recurring_schedule || null,
      cost_cents: form.cost_cents ?? null,
      capacity: form.capacity ?? null,
      gallery_urls: form.gallery_urls ?? [],
      meets_starts_at: meetsStartsAt,
      meets_duration_minutes: form.meets_duration_minutes ?? null,
      meets_recurrence: meetsRecurrence,
      meets_recurrence_until: form.meets_recurrence_until || null,
      meets_recurrence_count: form.meets_recurrence_count ?? null,
      recurrence_rule: (recRule ?? null) as never,
    };
    let savedId = editing?.id ?? null;
    if (editing) {
      const { error } = await supabase.from("programs").update(payload).eq("id", editing.id);
      if (error) {
        setSaving(false);
        toast.error("Could not save", { description: error.message });
        return;
      }
    } else {
      const { data, error } = await supabase.from("programs").insert(payload).select("id").single();
      if (error || !data) {
        setSaving(false);
        toast.error("Could not save", { description: error?.message });
        return;
      }
      savedId = data.id;
    }
    if (savedId) await saveFacilityBookings("program", savedId, editFacilityIds);
    setSaving(false);
    toast.success(editing ? "Updated" : "Added");
    setOpen(false);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this item?")) return;
    const { error } = await supabase.from("programs").delete().eq("id", id);
    if (error) {
      toast.error("Could not delete", { description: error.message });
      return;
    }
    toast.success("Removed");
    await load();
  }

  async function toggleActive(p: Program, value: boolean) {
    const { error } = await supabase.from("programs").update({ is_active: value }).eq("id", p.id);
    if (error) {
      toast.error("Could not update", { description: error.message });
      return;
    }
    setItems((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: value } : x)));
  }

  async function handleDragEnd(kind: Kind, event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const list = items.filter((p) => p.kind === kind);
    const oldIndex = list.findIndex((i) => i.id === active.id);
    const newIndex = list.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(list, oldIndex, newIndex).map((p, i) => ({
      ...p,
      display_order: i,
    }));
    setItems((all) => {
      const others = all.filter((p) => p.kind !== kind);
      return [...others, ...reordered].sort(
        (a, b) => a.kind.localeCompare(b.kind) || a.display_order - b.display_order,
      );
    });
    const updates = await Promise.all(
      reordered.map((p) =>
        supabase.from("programs").update({ display_order: p.display_order }).eq("id", p.id),
      ),
    );
    const failed = updates.find((u) => u.error);
    if (failed?.error) {
      toast.error("Could not save order", { description: failed.error.message });
      await load();
    }
  }

  if (!isStaff) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Staff access only.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">
          {kindFilter ? KIND_LABEL[kindFilter].plural : "Missions & Ministries"}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {kindFilter === "sunday_school"
            ? "Sunday School classes for every age group. Set a meeting time and link a facility to block it on the rental calendar."
            : "Missions are outward-directed (trips, drives, outreach). Ministries are ongoing, inward-directed nurture."}
        </p>
      </CardHeader>
      <CardContent className="space-y-10">
        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : (
          (kindFilter ? [kindFilter] : (["mission", "ministry"] as Kind[])).map((kind) => {
            const list = items.filter((p) => p.kind === kind);
            return (
              <div key={kind}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs uppercase tracking-widest text-gold">
                    {KIND_LABEL[kind].plural}
                  </h3>
                  <Button onClick={() => openNew(kind)} variant="hero" size="sm">
                    <Plus className="h-4 w-4" /> Add {KIND_LABEL[kind].singular}
                  </Button>
                </div>
                {list.length === 0 ? (
                  <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    None yet.
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={(e) => handleDragEnd(kind, e)}
                  >
                    <SortableContext items={list.map((i) => i.id)} strategy={rectSortingStrategy}>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((p) => (
                          <SortableCard
                            key={p.id}
                            p={p}
                            onEdit={openEdit}
                            onDelete={remove}
                            onToggle={toggleActive}
                            onRoster={setRosterFor}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
              </div>
            );
          })
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit" : "Add"} {KIND_LABEL[form.kind].singular}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {form.photo_url ? (
                <img src={form.photo_url} alt="" className="h-20 w-20 rounded-md object-cover" />
              ) : (
                <div className="h-20 w-20 rounded-md bg-gradient-to-br from-gold to-primary" />
              )}
              <div>
                <Label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
                  />
                  <span className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent">
                    <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : "Upload photo"}
                  </span>
                </Label>
                {form.photo_url && (
                  <button
                    onClick={() => setForm({ ...form, photo_url: "" })}
                    className="ml-2 text-xs text-muted-foreground hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Type</Label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => setForm({ ...form, kind: v as Kind })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mission">Mission</SelectItem>
                    <SelectItem value="ministry">Ministry</SelectItem>
                    <SelectItem value="sunday_school">Sunday School Class</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Display order</Label>
                <Input
                  type="number"
                  value={form.display_order}
                  onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div>
              <Label>Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <Label>
                {form.kind === "sunday_school" ? "Who it's for" : "Audience (optional)"}
              </Label>
              <Input
                value={form.audience ?? ""}
                placeholder={
                  form.kind === "sunday_school"
                    ? "e.g. Adults, Grades K–5, Youth 6–12"
                    : "Optional audience"
                }
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
              />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                rows={4}
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="rounded-md border border-border p-3 space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm">Ongoing</Label>
                <Switch
                  checked={form.is_ongoing}
                  onCheckedChange={(v) => setForm({ ...form, is_ongoing: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Start date</Label>
                  <Input
                    type="date"
                    value={form.starts_on ?? ""}
                    onChange={(e) => setForm({ ...form, starts_on: e.target.value || null })}
                  />
                </div>
                <div>
                  <Label>End date</Label>
                  <Input
                    type="date"
                    value={form.ends_on ?? ""}
                    onChange={(e) => setForm({ ...form, ends_on: e.target.value || null })}
                  />
                </div>
              </div>
              <div>
                <Label>Schedule note</Label>
                <Input
                  value={form.schedule_note ?? ""}
                  placeholder="e.g. Wednesdays 6:30pm"
                  onChange={(e) => setForm({ ...form, schedule_note: e.target.value })}
                />
              </div>
            </div>

            <div className="rounded-md border border-border p-3 space-y-3">
              <div className="text-xs uppercase tracking-widest text-gold">Leader contact</div>
              <div>
                <Label>Leader name</Label>
                <Input
                  value={form.leader_name ?? ""}
                  onChange={(e) => setForm({ ...form, leader_name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={form.leader_email ?? ""}
                    onChange={(e) => setForm({ ...form, leader_email: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input
                    value={form.leader_phone ?? ""}
                    onChange={(e) => setForm({ ...form, leader_phone: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-border p-3 space-y-3">
              <div className="text-xs uppercase tracking-widest text-gold">Logistics</div>
              <div>
                <Label>Location</Label>
                <Input
                  value={form.location ?? ""}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Capacity</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.capacity ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, capacity: e.target.value ? Number(e.target.value) : null })
                    }
                  />
                </div>
                <div>
                  <Label>Cost ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.cost_cents != null ? (form.cost_cents / 100).toString() : ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        cost_cents: e.target.value
                          ? Math.round(Number(e.target.value) * 100)
                          : null,
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <Label>Recurring schedule (display text)</Label>
                <Input
                  value={form.recurring_schedule ?? ""}
                  placeholder="e.g. Wednesdays 6:30 PM"
                  onChange={(e) => setForm({ ...form, recurring_schedule: e.target.value })}
                />
              </div>
            </div>

            <div className="rounded-md border border-border p-3 space-y-3">
              <div className="text-xs uppercase tracking-widest text-gold">
                When does this meet? (for facility calendar)
              </div>
              <p className="text-[11px] text-muted-foreground">
                Pick a recurring time, or anchor to a specific first meeting.
              </p>

              <div className="inline-flex rounded-md border border-border p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMeetMode("recurring")}
                  className={`rounded px-2.5 py-1 ${meetMode === "recurring" ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
                >
                  Recurring time
                </button>
                <button
                  type="button"
                  onClick={() => setMeetMode("specific")}
                  className={`rounded px-2.5 py-1 ${meetMode === "specific" ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
                >
                  Specific first meeting
                </button>
              </div>

              {meetMode === "recurring" ? (
                <div className="space-y-3">
                  <div>
                    <Label>Days of the week</Label>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {WEEKDAYS.map((w) => {
                        const active = recDays.includes(w);
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() =>
                              setRecDays((cur) =>
                                cur.includes(w)
                                  ? cur.filter((x) => x !== w)
                                  : WEEKDAYS.filter((d) => cur.includes(d) || d === w),
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-accent"}`}
                          >
                            {WEEKDAY_LABEL[w]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Time of day</Label>
                      <Input
                        type="time"
                        value={recTime}
                        onChange={(e) => setRecTime(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>Duration (min)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={form.meets_duration_minutes ?? ""}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meets_duration_minutes: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <Label>Ends</Label>
                    <div className="mt-1 flex flex-col gap-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={(form.recurrence_rule?.end?.type ?? "never") === "never"}
                          onChange={() =>
                            setForm({
                              ...form,
                              recurrence_rule: {
                                ...(form.recurrence_rule ?? {
                                  freq: "weekly",
                                  interval: 1,
                                  byweekday: recDays,
                                  end: { type: "never" },
                                }),
                                end: { type: "never" },
                              },
                            })
                          }
                        />
                        Never
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={form.recurrence_rule?.end?.type === "until"}
                          onChange={() =>
                            setForm({
                              ...form,
                              recurrence_rule: {
                                ...(form.recurrence_rule ?? {
                                  freq: "weekly",
                                  interval: 1,
                                  byweekday: recDays,
                                  end: { type: "never" },
                                }),
                                end: {
                                  type: "until",
                                  date: new Date(Date.now() + 365 * 86400000)
                                    .toISOString()
                                    .slice(0, 10),
                                },
                              },
                            })
                          }
                        />
                        On
                        <Input
                          type="date"
                          className="h-8 w-44"
                          value={
                            form.recurrence_rule?.end?.type === "until"
                              ? form.recurrence_rule.end.date
                              : ""
                          }
                          onChange={(e) =>
                            setForm({
                              ...form,
                              recurrence_rule: {
                                ...(form.recurrence_rule ?? {
                                  freq: "weekly",
                                  interval: 1,
                                  byweekday: recDays,
                                  end: { type: "never" },
                                }),
                                end: { type: "until", date: e.target.value },
                              },
                            })
                          }
                          disabled={form.recurrence_rule?.end?.type !== "until"}
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={form.recurrence_rule?.end?.type === "count"}
                          onChange={() =>
                            setForm({
                              ...form,
                              recurrence_rule: {
                                ...(form.recurrence_rule ?? {
                                  freq: "weekly",
                                  interval: 1,
                                  byweekday: recDays,
                                  end: { type: "never" },
                                }),
                                end: { type: "count", n: 10 },
                              },
                            })
                          }
                        />
                        After
                        <Input
                          type="number"
                          min={1}
                          className="h-8 w-20"
                          value={
                            form.recurrence_rule?.end?.type === "count"
                              ? form.recurrence_rule.end.n
                              : ""
                          }
                          onChange={(e) =>
                            setForm({
                              ...form,
                              recurrence_rule: {
                                ...(form.recurrence_rule ?? {
                                  freq: "weekly",
                                  interval: 1,
                                  byweekday: recDays,
                                  end: { type: "never" },
                                }),
                                end: { type: "count", n: Math.max(1, Number(e.target.value) || 1) },
                              },
                            })
                          }
                          disabled={form.recurrence_rule?.end?.type !== "count"}
                        />
                        times
                      </label>
                    </div>
                  </div>
                  <div className="rounded bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
                    {recDays.length === 0 || !recTime
                      ? "Pick day(s) and a time."
                      : `Meets ${recDays.map((d) => WEEKDAY_LABEL[d]).join(", ")} at ${recTime}${form.meets_duration_minutes ? ` (${form.meets_duration_minutes} min)` : ""}.`}
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>First meeting</Label>
                      <Input
                        type="datetime-local"
                        value={
                          form.meets_starts_at
                            ? new Date(form.meets_starts_at).toISOString().slice(0, 16)
                            : ""
                        }
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meets_starts_at: e.target.value
                              ? new Date(e.target.value).toISOString()
                              : null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label>Duration (min)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={form.meets_duration_minutes ?? ""}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meets_duration_minutes: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                      />
                    </div>
                  </div>
                  <RecurrenceRulePicker
                    value={form.recurrence_rule ?? null}
                    onChange={(v) =>
                      setForm({
                        ...form,
                        recurrence_rule: v,
                        meets_recurrence: v ? ("weekly" as EventRecurrence) : "none",
                      })
                    }
                    start={form.meets_starts_at ? new Date(form.meets_starts_at) : null}
                  />
                </>
              )}

              <FacilityPicker
                sourceType="program"
                sourceId={editing?.id ?? null}
                selected={editFacilityIds}
                onChange={setEditFacilityIds}
              />
            </div>

            <div className="rounded-md border border-border p-3">
              <div className="mb-2 flex items-center justify-between">
                <Label className="text-xs uppercase tracking-widest text-gold">Photo gallery</Label>
                <Label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleGalleryUpload(e.target.files[0])}
                  />
                  <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                    <Upload className="h-3 w-3" /> {galleryUploading ? "Uploading…" : "Add image"}
                  </span>
                </Label>
              </div>
              {(form.gallery_urls ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No additional images yet.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {(form.gallery_urls ?? []).map((u) => (
                    <div key={u} className="relative">
                      <img src={u} alt="" className="h-16 w-full rounded object-cover" />
                      <button
                        type="button"
                        onClick={() => removeGallery(u)}
                        className="absolute right-0.5 top-0.5 rounded-full bg-background/90 p-0.5 text-foreground hover:bg-destructive hover:text-destructive-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label className="text-sm">Active</Label>
                <p className="text-xs text-muted-foreground">
                  When off, hidden from the public site.
                </p>
              </div>
              <Switch
                checked={form.is_active}
                onCheckedChange={(v) => setForm({ ...form, is_active: v })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving || uploading}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProgramRegistrationsDialog
        programId={rosterFor?.id ?? null}
        programTitle={rosterFor?.title ?? ""}
        open={!!rosterFor}
        onOpenChange={(v) => !v && setRosterFor(null)}
      />
    </Card>
  );
}
