import { useEffect, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Pencil, Trash2, Plus, Users, Download, ShieldCheck } from "lucide-react";
import { StatusBadge } from "@/components/admin/BackgroundCheckDialog";
import { signupStatusesForOpportunity } from "@/utils/background-checks.functions";
import type { EffectiveStatus } from "@/lib/background-checks";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { FacilityPicker, saveFacilityBookings } from "@/components/admin/FacilityPicker";
import { RecurrenceRulePicker } from "@/components/admin/RecurrenceRulePicker";
import type { RecurrenceRule } from "@/utils/recurrence";

interface Opportunity {
  id: string;
  title: string;
  description: string | null;
  role: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  capacity: number | null;
  program_id: string | null;
  is_active: boolean;
  recurrence_rule: RecurrenceRule | null;
  requires_background_check: boolean;
}

interface Signup {
  id: string;
  opportunity_id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  created_at: string;
}

interface ProgramOpt {
  id: string;
  title: string;
  kind: string;
}

const empty: Omit<Opportunity, "id"> = {
  title: "",
  description: "",
  role: "",
  location: "",
  starts_at: "",
  ends_at: null,
  capacity: null,
  program_id: null,
  is_active: true,
  recurrence_rule: null,
  requires_background_check: false,
};

function toLocal(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocal(s: string) {
  return s ? new Date(s).toISOString() : null;
}

export function VolunteerManager() {
  const { isStaff } = useAuth();
  const [items, setItems] = useState<Opportunity[]>([]);
  const [signups, setSignups] = useState<Record<string, Signup[]>>({});
  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [rosterFor, setRosterFor] = useState<Opportunity | null>(null);
  const [editing, setEditing] = useState<Opportunity | null>(null);
  const [form, setForm] = useState<Omit<Opportunity, "id">>(empty);
  const [saving, setSaving] = useState(false);
  const [editFacilityIds, setEditFacilityIds] = useState<string[]>([]);
  const [rosterChecks, setRosterChecks] = useState<Record<string, EffectiveStatus>>({});

  // Background-check status per sign-up, for slots that require one.
  useEffect(() => {
    if (!rosterFor?.requires_background_check) {
      setRosterChecks({});
      return;
    }
    let cancelled = false;
    signupStatusesForOpportunity({ data: { opportunity_id: rosterFor.id } })
      .then((r) => {
        if (!cancelled) setRosterChecks(r);
      })
      .catch(() => setRosterChecks({}));
    return () => {
      cancelled = true;
    };
  }, [rosterFor]);

  useEffect(() => {
    void load();
  }, []);
  useScheduleRealtime({ onChange: () => void load() });

  async function load() {
    setLoading(true);
    const [opps, sus, progs] = await Promise.all([
      supabase.from("volunteer_opportunities").select("*").order("starts_at", { ascending: false }),
      supabase.from("volunteer_signups").select("*").order("created_at"),
      supabase.from("programs").select("id,title,kind").eq("is_active", true).order("title"),
    ]);
    if (opps.error) toast.error("Could not load", { description: opps.error.message });
    setItems((opps.data as Opportunity[]) ?? []);
    const grouped: Record<string, Signup[]> = {};
    for (const s of (sus.data as Signup[]) ?? []) {
      (grouped[s.opportunity_id] ??= []).push(s);
    }
    setSignups(grouped);
    setPrograms((progs.data as ProgramOpt[]) ?? []);
    setLoading(false);
  }

  function openNew() {
    setEditing(null);
    setForm({ ...empty, starts_at: new Date().toISOString() });
    setEditFacilityIds([]);
    setOpen(true);
  }
  async function openEdit(o: Opportunity) {
    setEditing(o);
    const { id: _id, ...rest } = o;
    setForm(rest);
    const { data } = await supabase
      .from("facility_bookings")
      .select("facility_id")
      .eq("source_type", "volunteer_opportunity")
      .eq("source_id", o.id);
    setEditFacilityIds(((data ?? []) as { facility_id: string }[]).map((r) => r.facility_id));
    setOpen(true);
  }

  async function save() {
    if (!form.title.trim()) return toast.error("Title is required");
    if (!form.starts_at) return toast.error("Start time required");
    setSaving(true);
    const payload = {
      ...form,
      description: form.description || null,
      role: form.role || null,
      location: form.location || null,
      ends_at: form.ends_at || null,
      program_id: form.program_id || null,
      capacity: form.capacity ?? null,
      recurrence_rule: (form.recurrence_rule ?? null) as never,
    };
    let savedId = editing?.id ?? null;
    if (editing) {
      const { error } = await supabase
        .from("volunteer_opportunities")
        .update(payload)
        .eq("id", editing.id);
      if (error) {
        setSaving(false);
        return toast.error("Could not save", { description: error.message });
      }
    } else {
      const { data, error } = await supabase
        .from("volunteer_opportunities")
        .insert(payload)
        .select("id")
        .single();
      if (error || !data) {
        setSaving(false);
        return toast.error("Could not save", { description: error?.message });
      }
      savedId = data.id;
    }
    if (savedId) await saveFacilityBookings("volunteer_opportunity", savedId, editFacilityIds);
    setSaving(false);
    toast.success(editing ? "Updated" : "Added");
    setOpen(false);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this opportunity? This will remove all sign-ups too.")) return;
    const { error } = await supabase.from("volunteer_opportunities").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Removed");
    await load();
  }

  async function removeSignup(id: string) {
    if (!confirm("Remove this sign-up?")) return;
    const { error } = await supabase.from("volunteer_signups").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await load();
  }

  function exportCsv(o: Opportunity) {
    const rows = signups[o.id] ?? [];
    const header = ["name", "email", "phone", "notes", "signed_up_at"];
    const csv = [header.join(",")]
      .concat(
        rows.map((r) =>
          [r.name, r.email ?? "", r.phone ?? "", r.notes ?? "", r.created_at]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(","),
        ),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `volunteers-${o.title.replace(/\W+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="font-display text-xl text-primary">Volunteer Slots</CardTitle>
          <p className="text-sm text-muted-foreground">
            Discrete needs (ushers, helpers, drivers). Optionally tie to a Mission or Ministry
            program.
          </p>
        </div>
        <Button variant="hero" onClick={openNew}>
          <Plus className="h-4 w-4" /> Add need
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No volunteer needs yet.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((o) => {
              const filled = signups[o.id]?.length ?? 0;
              const cap = o.capacity ?? null;
              const full = cap != null && filled >= cap;
              const program = programs.find((p) => p.id === o.program_id);
              return (
                <div
                  key={o.id}
                  className={`flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center ${!o.is_active ? "opacity-60" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium text-primary">{o.title}</div>
                      {o.role && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                          {o.role}
                        </span>
                      )}
                      {program && (
                        <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gold">
                          {program.title}
                        </span>
                      )}
                      {!o.is_active && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                          Hidden
                        </span>
                      )}
                      {o.requires_background_check && (
                        <span
                          className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-primary"
                          title="Only people with a cleared background check can sign up"
                        >
                          <ShieldCheck className="h-3 w-3" /> Check required
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {new Date(o.starts_at).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      {o.location ? ` · ${o.location}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setRosterFor(o)}
                      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${full ? "border-destructive text-destructive" : "border-border text-muted-foreground hover:bg-accent"}`}
                    >
                      <Users className="h-3 w-3" /> {filled}
                      {cap != null ? `/${cap}` : ""}
                    </button>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(o)}>
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(o.id)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit" : "Add"} volunteer need</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Sunday ushers"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Role</Label>
                <Input
                  value={form.role ?? ""}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  placeholder="Usher, Greeter…"
                />
              </div>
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
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Starts</Label>
                <Input
                  type="datetime-local"
                  value={toLocal(form.starts_at)}
                  onChange={(e) => setForm({ ...form, starts_at: fromLocal(e.target.value) ?? "" })}
                />
              </div>
              <div>
                <Label>Ends (optional)</Label>
                <Input
                  type="datetime-local"
                  value={toLocal(form.ends_at)}
                  onChange={(e) => setForm({ ...form, ends_at: fromLocal(e.target.value) })}
                />
              </div>
            </div>
            <div>
              <Label>Location</Label>
              <Input
                value={form.location ?? ""}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
            <div>
              <Label>Linked Mission / Ministry (optional)</Label>
              <Select
                value={form.program_id ?? "none"}
                onValueChange={(v) => setForm({ ...form, program_id: v === "none" ? null : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {programs.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title} ({p.kind})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                rows={3}
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
              <div>
                <Label htmlFor="requires-bc">Requires a cleared background check</Label>
                <p className="text-xs text-muted-foreground">
                  Turn this on for anything with children. Sign-ups from anyone not marked Cleared
                  under Background Checks are refused, on every screen.
                </p>
              </div>
              <Switch
                id="requires-bc"
                checked={form.requires_background_check}
                onCheckedChange={(v) => setForm({ ...form, requires_background_check: v })}
              />
            </div>
            <FacilityPicker
              sourceType="volunteer_opportunity"
              sourceId={editing?.id ?? null}
              selected={editFacilityIds}
              onChange={setEditFacilityIds}
            />
            <RecurrenceRulePicker
              value={form.recurrence_rule ?? null}
              onChange={(v) => setForm({ ...form, recurrence_rule: v })}
            />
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
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rosterFor} onOpenChange={(v) => !v && setRosterFor(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{rosterFor?.title} — sign-ups</DialogTitle>
          </DialogHeader>
          {rosterFor && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm text-muted-foreground">
                  {signups[rosterFor.id]?.length ?? 0} signed up
                  {rosterFor.capacity != null ? ` of ${rosterFor.capacity}` : ""}
                </div>
                <Button size="sm" variant="outline" onClick={() => exportCsv(rosterFor)}>
                  <Download className="h-3 w-3" /> Export CSV
                </Button>
              </div>
              {(signups[rosterFor.id]?.length ?? 0) === 0 ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No sign-ups yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-left">Name</th>
                        <th className="px-2 py-2 text-left">Email</th>
                        <th className="px-2 py-2 text-left">Phone</th>
                        <th className="px-2 py-2 text-left">When</th>
                        {rosterFor.requires_background_check && (
                          <th className="px-2 py-2 text-left">Check</th>
                        )}
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {signups[rosterFor.id]?.map((s) => (
                        <tr key={s.id} className="border-t border-border">
                          <td className="px-2 py-2">{s.name}</td>
                          <td className="px-2 py-2">{s.email ?? "—"}</td>
                          <td className="px-2 py-2">{s.phone ?? "—"}</td>
                          <td className="px-2 py-2 text-xs text-muted-foreground">
                            {new Date(s.created_at).toLocaleDateString()}
                          </td>
                          {rosterFor.requires_background_check && (
                            <td className="px-2 py-2">
                              <StatusBadge status={rosterChecks[s.id] ?? "none"} />
                            </td>
                          )}
                          <td className="px-2 py-2 text-right">
                            <Button size="sm" variant="ghost" onClick={() => removeSignup(s.id)}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
