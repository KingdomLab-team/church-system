import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ageLabel } from "@/lib/checkin";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash, Home, Search, Move } from "lucide-react";

export const Route = createFileRoute("/admin/checkin/children")({
  head: () => ({ meta: [{ title: "Children · Check-In" }] }),
  component: ChildrenPage,
});

interface Child {
  id: string;
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  gender: string | null;
  allergies: string | null;
  medical_notes: string | null;
  special_notes: string | null;
  household_id: string;
  active: boolean;
}
interface Pickup {
  id: string;
  child_id: string;
  name: string;
  relationship: string | null;
  phone: string | null;
}
interface HouseholdOption {
  id: string;
  label: string;
  address_display: string | null;
}

function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

async function searchHouseholdOptions(q: string): Promise<HouseholdOption[]> {
  const query = supabase
    .from("households")
    .select("id, name, sort_name, address_display")
    .order("sort_name", { ascending: true, nullsFirst: false })
    .limit(20);
  const { data } = await query;
  let rows = (data ?? []) as {
    id: string;
    name: string | null;
    sort_name: string | null;
    address_display: string | null;
  }[];
  if (q.trim()) {
    const lc = q.trim().toLowerCase();
    const { data: mm } = await supabase
      .from("household_members")
      .select("household_id, first_name, last_name")
      .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%`)
      .limit(50);
    const hhIds = new Set((mm ?? []).map((m) => m.household_id));
    rows = rows.filter(
      (r) =>
        (r.sort_name ?? "").toLowerCase().includes(lc) ||
        (r.name ?? "").toLowerCase().includes(lc) ||
        (r.address_display ?? "").toLowerCase().includes(lc) ||
        hhIds.has(r.id),
    );
  }
  return rows.map((r) => ({
    id: r.id,
    label:
      r.name?.trim() || r.sort_name || r.address_display?.split("\n")[0] || "(unnamed household)",
    address_display: r.address_display,
  }));
}

function ChildrenPage() {
  const [children, setChildren] = useState<Child[]>([]);
  const [restrictedEnabled, setRestrictedEnabled] = useState(false);
  const [editing, setEditing] = useState<Child | null>(null);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [householdLabels, setHouseholdLabels] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState<null | { mode: "add" } | { mode: "move"; child: Child }>(
    null,
  );

  async function load() {
    const { data } = await supabase
      .from("household_members")
      .select(
        "id, first_name, last_name, date_of_birth, gender, allergies, medical_notes, special_notes, household_id, active",
      )
      .eq("member_kind", "child")
      .order("last_name");
    const list = (data as Child[]) ?? [];
    setChildren(list);

    const hhIds = Array.from(new Set(list.map((c) => c.household_id).filter(Boolean)));
    if (hhIds.length) {
      const { data: hhs } = await supabase
        .from("households")
        .select("id, name, sort_name, address_display")
        .in("id", hhIds);
      const labels: Record<string, string> = {};
      (hhs ?? []).forEach((h: any) => {
        labels[h.id] =
          h.name?.trim() || h.sort_name || h.address_display?.split("\n")[0] || "Household";
      });
      setHouseholdLabels(labels);
    } else {
      setHouseholdLabels({});
    }

    const { data: flag } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "checkin.restricted_pickup_enabled")
      .maybeSingle();
    setRestrictedEnabled(flag?.value === "true");
  }
  useEffect(() => {
    void load();
  }, []);

  async function loadPickups(childId: string) {
    const { data } = await supabase.from("authorized_pickups").select("*").eq("child_id", childId);
    setPickups((data as Pickup[]) ?? []);
  }

  function openEdit(c: Child) {
    setEditing(c);
    void loadPickups(c.id);
  }

  async function save() {
    if (!editing) return;
    const { error } = await supabase
      .from("household_members")
      .update({
        first_name: editing.first_name,
        last_name: editing.last_name,
        date_of_birth: editing.date_of_birth || null,
        gender: editing.gender || null,
        allergies: editing.allergies,
        medical_notes: editing.medical_notes,
        special_notes: editing.special_notes,
        active: editing.active,
      })
      .eq("id", editing.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Saved");
      void load();
    }
  }

  async function createInHousehold(householdId: string) {
    const { data, error } = await supabase
      .from("household_members")
      .insert({
        household_id: householdId,
        member_kind: "child",
        first_name: "New",
        last_name: "Child",
      })
      .select(
        "id, first_name, last_name, date_of_birth, gender, allergies, medical_notes, special_notes, household_id, active",
      )
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    setPicker(null);
    void load();
    openEdit(data as Child);
  }

  async function moveToHousehold(child: Child, householdId: string) {
    const { error } = await supabase
      .from("household_members")
      .update({ household_id: householdId })
      .eq("id", child.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPicker(null);
    toast.success("Moved to household");
    if (editing?.id === child.id) setEditing({ ...editing, household_id: householdId });
    void load();
  }

  async function addPickup() {
    if (!editing) return;
    const { error } = await supabase
      .from("authorized_pickups")
      .insert({ child_id: editing.id, name: "New pickup" });
    if (error) toast.error(error.message);
    else void loadPickups(editing.id);
  }
  async function updatePickup(p: Pickup) {
    const { error } = await supabase
      .from("authorized_pickups")
      .update({
        name: p.name,
        relationship: p.relationship,
        phone: p.phone,
      })
      .eq("id", p.id);
    if (error) toast.error(error.message);
  }
  async function deletePickup(id: string) {
    if (!confirm("Remove this pickup?")) return;
    await supabase.from("authorized_pickups").delete().eq("id", id);
    if (editing) void loadPickups(editing.id);
  }

  async function deleteChild(c: Child) {
    if (
      !confirm(
        `Permanently remove ${c.first_name} ${c.last_name}? This deletes all check-in history and authorized pickups.`,
      )
    )
      return;
    await supabase.from("authorized_pickups").delete().eq("child_id", c.id);
    await supabase.from("restricted_pickups").delete().eq("child_id", c.id);
    await supabase.from("checkin_sessions").delete().eq("child_id", c.id);
    const { error } = await supabase.from("household_members").delete().eq("id", c.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Child removed");
    if (editing?.id === c.id) setEditing(null);
    void load();
  }

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/checkin"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Check-In
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="mt-2 font-display text-4xl text-primary">Children</h1>
        <Button onClick={() => setPicker({ mode: "add" })}>
          <Plus className="mr-2 h-4 w-4" /> Add Child
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Every child belongs to a household. Add children inside a household — or build a whole
        family on the{" "}
        <Link to="/admin/households" className="text-primary underline">
          Households
        </Link>{" "}
        page.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-[1fr_1fr]">
        <div className="space-y-2">
          {children.map((c) => (
            <div
              key={c.id}
              className={`rounded-md border p-3 ${editing?.id === c.id ? "border-gold bg-accent/30" : "border-border bg-card hover:border-gold/50"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <button onClick={() => openEdit(c)} className="flex-1 text-left">
                  <div className="flex items-center justify-between">
                    <div className="font-medium">
                      {c.first_name} {c.last_name}
                    </div>
                    <div className="text-xs text-muted-foreground">{ageLabel(c.date_of_birth)}</div>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    {c.allergies && <span className="text-destructive">Allergies</span>}
                    {!c.active && <span>Inactive</span>}
                    <span className="inline-flex items-center gap-1">
                      <Home className="h-3 w-3" /> {householdLabels[c.household_id] ?? "Household"}
                    </span>
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteChild(c)}
                  title="Remove child"
                >
                  <Trash className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
          {children.length === 0 && (
            <div className="rounded border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No children yet.
            </div>
          )}
        </div>

        {editing && (
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-xs text-muted-foreground">First name</label>
                <Input
                  value={editing.first_name ?? ""}
                  onChange={(e) => setEditing({ ...editing, first_name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Last name</label>
                <Input
                  value={editing.last_name ?? ""}
                  onChange={(e) => setEditing({ ...editing, last_name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Date of birth</label>
                <Input
                  type="date"
                  value={editing.date_of_birth ?? ""}
                  onChange={(e) => setEditing({ ...editing, date_of_birth: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Gender</label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={editing.gender ?? ""}
                  onChange={(e) => setEditing({ ...editing, gender: e.target.value })}
                >
                  <option value="">—</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
            </div>
            <div className="mt-3">
              <label className="text-xs text-muted-foreground">Allergies</label>
              <Input
                value={editing.allergies ?? ""}
                onChange={(e) => setEditing({ ...editing, allergies: e.target.value })}
              />
            </div>
            <div className="mt-3">
              <label className="text-xs text-muted-foreground">Medical notes</label>
              <Textarea
                value={editing.medical_notes ?? ""}
                onChange={(e) => setEditing({ ...editing, medical_notes: e.target.value })}
              />
            </div>
            <div className="mt-3">
              <label className="text-xs text-muted-foreground">Special notes</label>
              <Textarea
                value={editing.special_notes ?? ""}
                onChange={(e) => setEditing({ ...editing, special_notes: e.target.value })}
              />
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              Household:{" "}
              <span className="font-medium">{householdLabels[editing.household_id] ?? "—"}</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={save}>Save</Button>
              <Button variant="outline" onClick={() => setPicker({ mode: "move", child: editing })}>
                <Move className="mr-2 h-4 w-4" /> Move to household
              </Button>
              <Button variant="destructive" onClick={() => deleteChild(editing)}>
                <Trash className="mr-2 h-4 w-4" /> Remove child
              </Button>
            </div>

            <div className="mt-6">
              <div className="font-medium">Authorized pickups</div>
              <div className="mt-2 space-y-2">
                {pickups.map((p) => (
                  <div key={p.id} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
                    <Input
                      value={p.name}
                      onChange={(e) =>
                        setPickups((ps) =>
                          ps.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)),
                        )
                      }
                      onBlur={() => updatePickup(p)}
                      placeholder="Name"
                    />
                    <Input
                      value={p.relationship ?? ""}
                      onChange={(e) =>
                        setPickups((ps) =>
                          ps.map((x) =>
                            x.id === p.id ? { ...x, relationship: e.target.value } : x,
                          ),
                        )
                      }
                      onBlur={() => updatePickup(p)}
                      placeholder="Relationship"
                    />
                    <Input
                      value={p.phone ?? ""}
                      onChange={(e) =>
                        setPickups((ps) =>
                          ps.map((x) => (x.id === p.id ? { ...x, phone: e.target.value } : x)),
                        )
                      }
                      onBlur={() => updatePickup(p)}
                      placeholder="Phone"
                    />
                    <Button variant="ghost" size="icon" onClick={() => deletePickup(p.id)}>
                      <Trash className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button variant="outline" size="sm" onClick={addPickup} className="mt-2">
                <Plus className="mr-1 h-3 w-3" /> Add pickup
              </Button>
            </div>

            {restrictedEnabled && (
              <div className="mt-6 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-muted-foreground">
                Restricted pickup management is enabled but UI is staff-only. Use the database for
                now.
              </div>
            )}
          </div>
        )}
      </div>

      {picker && (
        <HouseholdPickerDialog
          title={
            picker.mode === "add" ? "Add child to which household?" : "Move child to household"
          }
          onClose={() => setPicker(null)}
          onPick={(hhId) => {
            if (picker.mode === "add") void createInHousehold(hhId);
            else void moveToHousehold(picker.child, hhId);
          }}
        />
      )}
    </div>
  );
}

function HouseholdPickerDialog({
  title,
  onClose,
  onPick,
}: {
  title: string;
  onClose: () => void;
  onPick: (householdId: string) => void;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [rows, setRows] = useState<HouseholdOption[]>([]);
  useEffect(() => {
    void (async () => setRows(await searchHouseholdOptions(dq)))();
  }, [dq]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search family name or address…"
            className="pl-8"
          />
        </div>
        <div className="max-h-72 overflow-y-auto rounded border border-border">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onPick(r.id)}
              className="block w-full border-b border-border/40 p-2 text-left text-sm last:border-0 hover:bg-accent"
            >
              {r.label}
              {r.address_display && (
                <span className="text-xs text-muted-foreground">
                  {" "}
                  · {r.address_display.split("\n")[0]}
                </span>
              )}
            </button>
          ))}
          {rows.length === 0 && (
            <div className="p-3 text-xs text-muted-foreground">
              No households found. Create one on the Households page.
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
