import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  ArchiveRestore,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  Lock,
  Eye,
  PenLine,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CUSTOM_FIELD_TYPES,
  CUSTOM_FIELD_TYPE_LABELS,
  CUSTOM_FIELD_VISIBILITIES,
  CUSTOM_FIELD_VISIBILITY_LABELS,
  keyFromLabel,
  needsOptions,
  parseOptions,
  type CustomFieldDefinition,
  type CustomFieldEntity,
  type CustomFieldType,
  type CustomFieldVisibility,
} from "@/lib/custom-fields";
import {
  deleteCustomFieldDefinition,
  listCustomFieldDefinitions,
  reorderCustomFieldDefinitions,
  saveCustomFieldDefinition,
  setCustomFieldArchived,
} from "@/utils/custom-fields.functions";

const ENTITY_TABS: { value: CustomFieldEntity; label: string; help: string }[] = [
  {
    value: "contact",
    label: "People",
    help: "Shown on every CRM contact and, for member-visible fields, on the person's own profile in the app.",
  },
  {
    value: "household",
    label: "Households",
    help: "Shown on every household and, for member-visible fields, to the members of that household in the app.",
  },
];

type Form = {
  id?: string;
  label: string;
  type: CustomFieldType;
  optionsText: string;
  help_text: string;
  required: boolean;
  visibility: CustomFieldVisibility;
};

const emptyForm = (): Form => ({
  label: "",
  type: "text",
  optionsText: "",
  help_text: "",
  required: false,
  visibility: "staff",
});

function VisibilityIcon({ v }: { v: CustomFieldVisibility }) {
  if (v === "staff") return <Lock className="h-3 w-3" />;
  if (v === "member_visible") return <Eye className="h-3 w-3" />;
  return <PenLine className="h-3 w-3" />;
}

function SortableRow({
  def,
  readOnly,
  onEdit,
  onArchive,
  onDelete,
}: {
  def: CustomFieldDefinition;
  readOnly: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: def.id,
    disabled: readOnly || Boolean(def.archived_at),
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 rounded-lg border border-border bg-background p-3 ${def.archived_at ? "opacity-60" : ""}`}
    >
      <button
        type="button"
        className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
        aria-label="Drag to reorder"
        disabled={readOnly || Boolean(def.archived_at)}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{def.label}</span>
          {def.required && <span className="text-xs text-destructive">required</span>}
          {def.archived_at && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
              archived
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span>{CUSTOM_FIELD_TYPE_LABELS[def.type]}</span>
          <span className="inline-flex items-center gap-1">
            <VisibilityIcon v={def.visibility} />
            {CUSTOM_FIELD_VISIBILITY_LABELS[def.visibility].label}
          </span>
          <code className="text-[11px]">{def.key}</code>
          {needsOptions(def.type) && <span>{def.options.length} options</span>}
        </div>
      </div>
      {!readOnly && (
        <div className="flex items-center gap-1">
          {!def.archived_at && (
            <Button size="icon" variant="ghost" title="Edit" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            title={def.archived_at ? "Restore" : "Archive"}
            onClick={onArchive}
          >
            {def.archived_at ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </Button>
          {def.archived_at && (
            <Button
              size="icon"
              variant="ghost"
              title="Delete (only if it has no values)"
              className="text-destructive hover:text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export function CustomFieldsCard({ readOnly }: { readOnly: boolean }) {
  const list = useServerFn(listCustomFieldDefinitions);
  const save = useServerFn(saveCustomFieldDefinition);
  const reorder = useServerFn(reorderCustomFieldDefinitions);
  const archive = useServerFn(setCustomFieldArchived);
  const remove = useServerFn(deleteCustomFieldDefinition);

  const [defs, setDefs] = useState<CustomFieldDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [entity, setEntity] = useState<CustomFieldEntity>("contact");
  const [dialog, setDialog] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await list({ data: { includeArchived: true } });
      setDefs(res.definitions);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load custom fields");
    } finally {
      setLoading(false);
    }
  }, [list]);

  useEffect(() => {
    void load();
  }, [load]);

  const forEntity = defs.filter((d) => d.entity === entity);
  const active = forEntity.filter((d) => !d.archived_at);
  const archived = forEntity.filter((d) => d.archived_at);

  async function onDragEnd(e: DragEndEvent) {
    const { active: a, over } = e;
    if (!over || a.id === over.id) return;
    const oldIndex = active.findIndex((d) => d.id === a.id);
    const newIndex = active.findIndex((d) => d.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(active, oldIndex, newIndex).map((d, i) => ({
      ...d,
      sort_order: i,
    }));
    setDefs((all) => {
      const map = new Map(reordered.map((d) => [d.id, d.sort_order]));
      return all.map((d) => (map.has(d.id) ? { ...d, sort_order: map.get(d.id)! } : d));
    });
    try {
      await reorder({ data: { entity, ids: reordered.map((d) => d.id) } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder");
      void load();
    }
  }

  function openNew() {
    setDialog(emptyForm());
  }
  function openEdit(d: CustomFieldDefinition) {
    setDialog({
      id: d.id,
      label: d.label,
      type: d.type,
      optionsText: d.options.join("\n"),
      help_text: d.help_text ?? "",
      required: d.required,
      visibility: d.visibility,
    });
  }

  async function onSubmit() {
    if (!dialog) return;
    const options = parseOptions(dialog.optionsText);
    if (needsOptions(dialog.type) && options.length === 0) {
      toast.error("Add at least one option");
      return;
    }
    setSaving(true);
    try {
      await save({
        data: {
          id: dialog.id,
          entity,
          label: dialog.label.trim(),
          type: dialog.type,
          options,
          help_text: dialog.help_text.trim() || null,
          required: dialog.required,
          visibility: dialog.visibility,
        },
      });
      toast.success(dialog.id ? "Field updated" : "Field added");
      setDialog(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save field");
    } finally {
      setSaving(false);
    }
  }

  async function onArchive(d: CustomFieldDefinition) {
    try {
      await archive({ data: { id: d.id, archived: !d.archived_at } });
      toast.success(d.archived_at ? "Field restored" : "Field archived (values are kept)");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update field");
    }
  }

  async function onDelete(d: CustomFieldDefinition) {
    if (!confirm(`Delete "${d.label}"? This only works if no values were ever saved.`)) return;
    try {
      await remove({ data: { id: d.id } });
      toast.success("Field deleted");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete field");
    }
  }

  const tab = ENTITY_TABS.find((t) => t.value === entity)!;

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-primary">Custom Fields</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Track anything your church needs on people and households without a developer:
            background-check dates, membership class, T-shirt size, allergies. Fields marked{" "}
            <strong>staff only</strong> never leave the office; the other two levels appear on the
            person&apos;s own profile in the church app.
          </p>
        </div>
        {!readOnly && (
          <Button variant="hero" onClick={openNew}>
            <Plus className="mr-1 h-4 w-4" /> Add field
          </Button>
        )}
      </div>

      <Tabs
        value={entity}
        onValueChange={(v) => setEntity(v as CustomFieldEntity)}
        className="mt-5"
      >
        <TabsList>
          {ENTITY_TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {ENTITY_TABS.map((t) => (
          <TabsContent key={t.value} value={t.value} className="mt-4">
            <p className="mb-3 text-xs text-muted-foreground">{t.help}</p>
          </TabsContent>
        ))}
      </Tabs>

      {loading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : active.length === 0 && archived.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No custom fields for {tab.label.toLowerCase()} yet.
        </div>
      ) : (
        <>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={active.map((d) => d.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {active.map((d) => (
                  <SortableRow
                    key={d.id}
                    def={d}
                    readOnly={readOnly}
                    onEdit={() => openEdit(d)}
                    onArchive={() => onArchive(d)}
                    onDelete={() => onDelete(d)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          {archived.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Archived
              </div>
              <ul className="space-y-2">
                {archived.map((d) => (
                  <SortableRow
                    key={d.id}
                    def={d}
                    readOnly={readOnly}
                    onEdit={() => openEdit(d)}
                    onArchive={() => onArchive(d)}
                    onDelete={() => onDelete(d)}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {dialog?.id ? "Edit field" : `New ${tab.label.toLowerCase()} field`}
            </DialogTitle>
          </DialogHeader>
          {dialog && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="cf-label">Label</Label>
                <Input
                  id="cf-label"
                  className="mt-1"
                  value={dialog.label}
                  onChange={(e) => setDialog({ ...dialog, label: e.target.value })}
                  placeholder="Background check date"
                  autoFocus
                />
                {!dialog.id && dialog.label.trim() && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Key: <code>{keyFromLabel(dialog.label)}</code> (used in CSV files)
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="cf-type">Type</Label>
                <select
                  id="cf-type"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={dialog.type}
                  onChange={(e) =>
                    setDialog({ ...dialog, type: e.target.value as CustomFieldType })
                  }
                >
                  {CUSTOM_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {CUSTOM_FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                {dialog.id && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    The type is locked once the field has values.
                  </p>
                )}
              </div>
              {needsOptions(dialog.type) && (
                <div>
                  <Label htmlFor="cf-options">Options (one per line)</Label>
                  <Textarea
                    id="cf-options"
                    className="mt-1"
                    rows={4}
                    value={dialog.optionsText}
                    onChange={(e) => setDialog({ ...dialog, optionsText: e.target.value })}
                    placeholder={"Small\nMedium\nLarge"}
                  />
                </div>
              )}
              <div>
                <Label htmlFor="cf-help">Help text (optional)</Label>
                <Input
                  id="cf-help"
                  className="mt-1"
                  value={dialog.help_text}
                  onChange={(e) => setDialog({ ...dialog, help_text: e.target.value })}
                  placeholder="Shown under the field"
                />
              </div>
              <div>
                <Label>Who can see it</Label>
                <div className="mt-2 space-y-2">
                  {CUSTOM_FIELD_VISIBILITIES.map((v) => (
                    <label key={v} className="flex cursor-pointer items-start gap-2 text-sm">
                      <input
                        type="radio"
                        name="cf-visibility"
                        className="mt-1"
                        checked={dialog.visibility === v}
                        onChange={() => setDialog({ ...dialog, visibility: v })}
                      />
                      <span>
                        <span className="inline-flex items-center gap-1 font-medium">
                          <VisibilityIcon v={v} /> {CUSTOM_FIELD_VISIBILITY_LABELS[v].label}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {CUSTOM_FIELD_VISIBILITY_LABELS[v].help}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="cf-required">Required when staff edit the record</Label>
                <Switch
                  id="cf-required"
                  checked={dialog.required}
                  onCheckedChange={(v) => setDialog({ ...dialog, required: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="hero" onClick={onSubmit} disabled={saving || !dialog?.label.trim()}>
              {saving ? "Saving…" : dialog?.id ? "Save changes" : "Add field"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
