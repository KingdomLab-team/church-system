import { useEffect, useState } from "react";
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
import { Pencil, Trash2, Plus, Upload, GripVertical } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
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

type Category =
  | "leadership"
  | "trustees"
  | "staff"
  | "church_council"
  | "finance_committee"
  | "parish_relations_committee";
const CATEGORIES: Category[] = [
  "leadership",
  "trustees",
  "staff",
  "church_council",
  "finance_committee",
  "parish_relations_committee",
];
const CATEGORY_LABELS: Record<Category, string> = {
  leadership: "Leadership",
  trustees: "Trustees",
  staff: "Staff",
  church_council: "Church Council",
  finance_committee: "Finance Committee",
  parish_relations_committee: "Parish Relations Committee",
};

interface Person {
  id: string;
  first_name: string;
  last_name: string;
  title: string;
  description: string | null;
  bio: string | null;
  photo_url: string | null;
  category: Category;
  categories: Category[];
  display_order: number;
  is_active: boolean;
}

const empty: Omit<Person, "id"> = {
  first_name: "",
  last_name: "",
  title: "",
  description: "",
  bio: "",
  photo_url: "",
  category: "staff",
  categories: ["staff"],
  display_order: 0,
  is_active: true,
};

function SortableCard({
  p,
  onEdit,
  onDelete,
  onToggle,
}: {
  p: Person;
  onEdit: (p: Person) => void;
  onDelete: (id: string) => void;
  onToggle: (p: Person, v: boolean) => void;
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
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      {p.photo_url ? (
        <img
          src={p.photo_url}
          alt={`${p.first_name} ${p.last_name}`}
          className="h-16 w-16 shrink-0 rounded-full object-cover"
        />
      ) : (
        <div className="h-16 w-16 shrink-0 rounded-full bg-gradient-to-br from-gold to-primary" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate font-medium">
            {p.first_name} {p.last_name}
          </div>
          {!p.is_active && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              Hidden
            </span>
          )}
        </div>
        <div className="truncate text-xs text-muted-foreground">{p.title}</div>
        <div className="mt-2 flex items-center gap-2">
          <Switch
            checked={p.is_active}
            onCheckedChange={(v) => onToggle(p, v)}
            aria-label="Active"
          />
          <span className="text-[11px] text-muted-foreground">
            {p.is_active ? "Active" : "Inactive"}
          </span>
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

export function PeopleManager() {
  const { isAdmin } = useAuth();
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [form, setForm] = useState<Omit<Person, "id">>(empty);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("people")
      .select("*")
      .order("category")
      .order("display_order")
      .order("last_name");
    if (error) toast.error("Could not load people", { description: error.message });
    const normalized: Person[] = (data ?? []).map((p: any) => ({
      ...p,
      categories: p.categories && p.categories.length > 0 ? p.categories : [p.category],
    }));
    setPeople(normalized);
    setLoading(false);
  }

  function openNew() {
    setEditing(null);
    setForm(empty);
    setOpen(true);
  }

  function openEdit(p: Person) {
    setEditing(p);
    const { id: _id, ...rest } = p;
    setForm(rest);
    setOpen(true);
  }

  async function handleUpload(file: File) {
    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("people-photos")
      .upload(path, file, { upsert: false });
    if (error) {
      toast.error("Upload failed", { description: error.message });
      setUploading(false);
      return;
    }
    const { data } = supabase.storage.from("people-photos").getPublicUrl(path);
    setForm((f) => ({ ...f, photo_url: data.publicUrl }));
    setUploading(false);
  }

  async function save() {
    if (!form.first_name || !form.last_name || !form.title) {
      toast.error("First name, last name, and title are required");
      return;
    }
    if (!form.categories || form.categories.length === 0) {
      toast.error("Please select at least one category");
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      category: form.categories[0],
      categories: form.categories,
      description: form.description || null,
      bio: form.bio || null,
      photo_url: form.photo_url || null,
    };
    const { error } = editing
      ? await supabase.from("people").update(payload).eq("id", editing.id)
      : await supabase.from("people").insert(payload);
    setSaving(false);
    if (error) {
      toast.error("Could not save", { description: error.message });
      return;
    }
    toast.success(editing ? "Updated" : "Added");
    setOpen(false);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this person?")) return;
    const { error } = await supabase.from("people").delete().eq("id", id);
    if (error) {
      toast.error("Could not delete", { description: error.message });
      return;
    }
    toast.success("Removed");
    await load();
  }

  async function toggleActive(p: Person, value: boolean) {
    const { error } = await supabase.from("people").update({ is_active: value }).eq("id", p.id);
    if (error) {
      toast.error("Could not update", { description: error.message });
      return;
    }
    setPeople((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: value } : x)));
    toast.success(value ? "Now visible" : "Hidden from public site");
  }

  async function handleDragEnd(category: Category, event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const items = people.filter((p) => p.categories.includes(category));
    const oldIndex = items.findIndex((i) => i.id === active.id);
    const newIndex = items.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(items, oldIndex, newIndex).map((p, i) => ({
      ...p,
      display_order: i,
    }));

    setPeople((all) => {
      const map = new Map(reordered.map((p) => [p.id, p.display_order]));
      return all.map((p) => (map.has(p.id) ? { ...p, display_order: map.get(p.id)! } : p));
    });

    const updates = await Promise.all(
      reordered.map((p) =>
        supabase.from("people").update({ display_order: p.display_order }).eq("id", p.id),
      ),
    );
    const failed = updates.find((u) => u.error);
    if (failed?.error) {
      toast.error("Could not save order", { description: failed.error.message });
      await load();
    }
  }

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Only administrators can manage people.
        </CardContent>
      </Card>
    );
  }

  const grouped = CATEGORIES.map((c) => ({
    category: c,
    items: people
      .filter((p) => p.categories.includes(c))
      .sort((a, b) => a.display_order - b.display_order || a.last_name.localeCompare(b.last_name)),
  }));

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="font-display text-xl text-primary">
            Leadership, Trustees & Staff
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Drag the grip handle to reorder. Click a card on the public site to view bio.
          </p>
        </div>
        <Button onClick={openNew} variant="hero" size="sm">
          <Plus className="h-4 w-4" /> Add person
        </Button>
      </CardHeader>
      <CardContent className="space-y-8">
        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : (
          grouped.map(({ category, items }) => (
            <div key={category}>
              <h3 className="mb-3 text-xs uppercase tracking-widest text-gold">
                {CATEGORY_LABELS[category]}
              </h3>
              {items.length === 0 ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  None yet.
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e) => handleDragEnd(category, e)}
                >
                  <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((p) => (
                        <SortableCard
                          key={p.id}
                          p={p}
                          onEdit={openEdit}
                          onDelete={remove}
                          onToggle={toggleActive}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          ))
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit person" : "Add person"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {form.photo_url ? (
                <img src={form.photo_url} alt="" className="h-20 w-20 rounded-full object-cover" />
              ) : (
                <div className="h-20 w-20 rounded-full bg-gradient-to-br from-gold to-primary" />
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
                <Label>First name</Label>
                <Input
                  value={form.first_name}
                  onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                />
              </div>
              <div>
                <Label>Last name</Label>
                <Input
                  value={form.last_name}
                  onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Senior Pastor"
              />
            </div>
            <div>
              <Label>Short description</Label>
              <Input
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Shown on the card"
              />
            </div>
            <div>
              <Label>Bio</Label>
              <Textarea
                rows={6}
                value={form.bio ?? ""}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="Shown in popup when card is clicked"
              />
            </div>
            <div>
              <Label>Categories</Label>
              <p className="mb-2 text-xs text-muted-foreground">
                Select all that apply — the card will appear in each chosen section.
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border p-3">
                {CATEGORIES.map((c) => {
                  const checked = form.categories.includes(c);
                  return (
                    <label key={c} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...form.categories, c]
                            : form.categories.filter((x) => x !== c);
                          setForm({ ...form, categories: next });
                        }}
                      />
                      {CATEGORY_LABELS[c]}
                    </label>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Display order</Label>
              <Input
                type="number"
                value={form.display_order}
                onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label className="text-sm">Active</Label>
                <p className="text-xs text-muted-foreground">
                  When off, this person is hidden from the public About page.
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
    </Card>
  );
}
