import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, Check, Clock, GripVertical, Plus, Trash2, X } from "lucide-react";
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
import { AdminPlaceholder } from "@/components/admin/AdminPlaceholder";
import { useFeatures } from "@/hooks/useFeatures";
import {
  changedOrder,
  formatDuration,
  layOutPlan,
  PLAN_ITEM_TYPE_LABELS,
  PLAN_ITEM_TYPES,
  reorderItems,
  sortItems,
  type AssignmentStatus,
  type PlanItemType,
} from "@/lib/services";
import {
  deletePlanItem,
  getServicePlan,
  reorderPlanItems,
  savePlanItem,
} from "@/utils/services.functions";

export const Route = createFileRoute("/admin/services/$planId")({
  head: () => ({ meta: [{ title: "Service plan · Admin" }] }),
  component: PlanEditorPage,
});

interface EditableItem {
  id: string;
  sort_order: number;
  item_type: string;
  title: string;
  duration_seconds: number;
  public_notes: string | null;
  private_notes: string | null;
  arrangement_id: string | null;
  song_key: string | null;
}

function PlanEditorPage() {
  const { planId } = Route.useParams();
  const { services } = useFeatures();
  const queryClient = useQueryClient();

  const q = useQuery({
    queryKey: ["admin", "service-plan", planId],
    queryFn: () => getServicePlan({ data: { id: planId } }),
    enabled: services,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "service-plan", planId] });

  const saveItem = useServerFn(savePlanItem);
  const removeItem = useServerFn(deletePlanItem);
  const persistOrder = useServerFn(reorderPlanItems);

  // Local copy so a drag reorders instantly; the server write follows.
  const [items, setItems] = useState<EditableItem[]>([]);
  useEffect(() => {
    if (q.data) setItems(sortItems((q.data.items ?? []) as EditableItem[]));
  }, [q.data]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const plan = q.data?.plan;
  // Kept inside the memo: a fresh Date on every render would make the memo
  // recompute every time and defeat the point of it.
  const startsAtIso = plan?.starts_at ?? null;
  const laidOut = useMemo(
    () => layOutPlan(items, startsAtIso ? new Date(startsAtIso) : null),
    [items, startsAtIso],
  );

  const songTitle = useMemo(() => {
    const bySong = new Map((q.data?.songs ?? []).map((s) => [s.id, s]));
    const map = new Map<string, { title: string; key: string | null; name: string }>();
    for (const a of q.data?.arrangements ?? []) {
      const song = bySong.get(a.song_id);
      if (song) map.set(a.id, { title: song.title, key: a.song_key, name: a.name });
    }
    return map;
  }, [q.data]);

  const peopleById = useMemo(() => new Map((q.data?.people ?? []).map((p) => [p.id, p])), [q.data]);

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const toIndex = sortItems(items).findIndex((i) => i.id === over.id);
    const next = reorderItems(items, String(active.id), toIndex);
    const moved = changedOrder(items, next);
    setItems(next);
    if (moved.length === 0) return;
    try {
      await persistOrder({ data: { plan_id: planId, order: moved } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the new order");
      refresh();
    }
  }

  if (!services) {
    return (
      <AdminPlaceholder
        eyebrow="Worship"
        title="Service plan"
        description="Worship service planning is switched off for this church."
      />
    );
  }

  if (q.isPending) {
    return <div className="p-6 text-sm text-muted-foreground md:p-10">Loading the plan…</div>;
  }
  if (q.isError || !plan) {
    return (
      <div className="p-6 md:p-10">
        <p className="text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load this plan."}
        </p>
        <Link to="/admin/services" className="mt-4 inline-block text-sm text-primary underline">
          Back to services
        </Link>
      </div>
    );
  }

  const canEdit = q.data.canEdit;

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/services"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Services
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-primary">{plan.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {plan.is_template ? "Template (no date)" : plan.service_date}
            {plan.status === "draft" && " · draft"}
          </p>
        </div>
        <div className="rounded-md border border-border px-3 py-2 text-sm">
          <span className="text-muted-foreground">Running time</span>{" "}
          <span className="font-medium">{formatDuration(laidOut.totalSeconds)}</span>
          {laidOut.endsAt && (
            <span className="ml-2 text-xs text-muted-foreground">
              ends {laidOut.endsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </span>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="font-display text-xl text-primary">Order of service</h2>
          {items.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Nothing in this plan yet. Add the first item below.
            </p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={(e) => void onDragEnd(e)}
            >
              <SortableContext
                items={laidOut.items.map((t) => t.item.id)}
                strategy={verticalListSortingStrategy}
              >
                <ul className="mt-3 space-y-2">
                  {laidOut.items.map((timed) => (
                    <SortableItemRow
                      key={timed.item.id}
                      item={timed.item}
                      offsetSeconds={timed.offsetSeconds}
                      startsAt={timed.startsAt}
                      canEdit={canEdit}
                      song={
                        timed.item.arrangement_id
                          ? songTitle.get(timed.item.arrangement_id)
                          : undefined
                      }
                      onSave={async (patch) => {
                        await saveItem({
                          data: {
                            id: timed.item.id,
                            item: {
                              plan_id: planId,
                              sort_order: timed.item.sort_order,
                              item_type: patch.item_type as PlanItemType,
                              title: patch.title,
                              duration_seconds: patch.duration_seconds,
                              public_notes: patch.public_notes,
                              private_notes: patch.private_notes,
                              arrangement_id: timed.item.arrangement_id,
                              song_key: patch.song_key,
                            },
                          },
                        });
                        refresh();
                      }}
                      onDelete={async () => {
                        await removeItem({ data: { id: timed.item.id } });
                        refresh();
                      }}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          )}

          {canEdit && (
            <AddItemRow
              onAdd={async (title, type, minutes) => {
                await saveItem({
                  data: {
                    id: null,
                    item: {
                      plan_id: planId,
                      sort_order: items.length,
                      item_type: type,
                      title,
                      duration_seconds: Math.round(minutes * 60),
                      public_notes: null,
                      private_notes: null,
                      arrangement_id: null,
                      song_key: null,
                    },
                  },
                });
                refresh();
              }}
            />
          )}
        </div>

        <div>
          <h2 className="font-display text-xl text-primary">Who is serving</h2>
          {q.data.assignments.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Nobody scheduled yet. Use the scheduling matrix on the Services page — it shows every
              position across the next few weeks at once.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {q.data.assignments.map((a) => {
                const person = peopleById.get(a.person_id);
                const status = a.status as AssignmentStatus;
                return (
                  <li
                    key={a.id}
                    className="flex items-start gap-2 rounded-md border border-border p-2 text-sm"
                  >
                    {status === "accepted" ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    ) : status === "declined" ? (
                      <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    ) : (
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <div>
                      <div>
                        {person
                          ? [person.first_name, person.last_name].filter(Boolean).join(" ")
                          : "Someone"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {status === "pending"
                          ? "awaiting a reply"
                          : status === "accepted"
                            ? "accepted"
                            : `declined${a.decline_reason ? `: ${a.decline_reason}` : ""}`}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/admin/services" className="mt-4 inline-block text-sm text-primary underline">
            Open the scheduling matrix
          </Link>
        </div>
      </div>
    </div>
  );
}

function SortableItemRow({
  item,
  offsetSeconds,
  startsAt,
  canEdit,
  song,
  onSave,
  onDelete,
}: {
  item: EditableItem;
  offsetSeconds: number;
  startsAt: Date | null;
  canEdit: boolean;
  song?: { title: string; key: string | null; name: string };
  onSave: (patch: {
    item_type: string;
    title: string;
    duration_seconds: number;
    public_notes: string | null;
    private_notes: string | null;
    song_key: string | null;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [type, setType] = useState(item.item_type);
  const [minutes, setMinutes] = useState(String(Math.round(item.duration_seconds / 60)));
  const [publicNotes, setPublicNotes] = useState(item.public_notes ?? "");
  const [privateNotes, setPrivateNotes] = useState(item.private_notes ?? "");
  const [songKey, setSongKey] = useState(item.song_key ?? "");
  const [saving, setSaving] = useState(false);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rounded-md border border-border bg-card ${isDragging ? "opacity-60" : ""}`}
    >
      <div className="flex items-center gap-2 p-2">
        {canEdit && (
          <button
            className="cursor-grab text-muted-foreground"
            aria-label={`Reorder ${item.title}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <span className="w-14 shrink-0 text-xs tabular-nums text-muted-foreground">
          {startsAt
            ? startsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
            : formatDuration(offsetSeconds)}
        </span>
        <button
          className="min-w-0 flex-1 text-left"
          onClick={() => canEdit && setOpen(!open)}
          disabled={!canEdit}
        >
          <span className="font-medium">{item.title}</span>
          <span className="ml-2 text-xs text-muted-foreground">
            {PLAN_ITEM_TYPE_LABELS[item.item_type as PlanItemType] ?? item.item_type}
            {song && ` · ${song.title}${song.key ? ` (${song.key})` : ""}`}
            {item.song_key && ` · key of ${item.song_key}`}
          </span>
        </button>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {formatDuration(item.duration_seconds)}
        </span>
        {canEdit && (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              if (!window.confirm(`Remove "${item.title}" from this plan?`)) return;
              try {
                await onDelete();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not remove the item");
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {open && canEdit && (
        <div className="space-y-3 border-t border-border p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Minutes</Label>
              <Input
                type="number"
                min={0}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLAN_ITEM_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {PLAN_ITEM_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {type === "song" && (
              <div className="space-y-1.5">
                <Label>Key for this service</Label>
                <Input
                  value={songKey}
                  onChange={(e) => setSongKey(e.target.value)}
                  placeholder="G"
                />
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Notes everyone sees</Label>
              <Textarea
                rows={2}
                value={publicNotes}
                onChange={(e) => setPublicNotes(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes only the team sees</Label>
              <Textarea
                rows={2}
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
                placeholder="Count it in from the back"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button
              size="sm"
              disabled={saving || !title.trim()}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave({
                    item_type: type,
                    title: title.trim(),
                    duration_seconds: Math.max(0, Math.round(Number(minutes) * 60)) || 0,
                    public_notes: publicNotes.trim() || null,
                    private_notes: privateNotes.trim() || null,
                    song_key: songKey.trim() || null,
                  });
                  setOpen(false);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not save the item");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddItemRow({
  onAdd,
}: {
  onAdd: (title: string, type: PlanItemType, minutes: number) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<PlanItemType>("song");
  const [minutes, setMinutes] = useState("5");
  const [saving, setSaving] = useState(false);

  return (
    <div className="mt-4 flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-3">
      <div className="space-y-1.5">
        <Label>Add an item</Label>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Welcome & call to worship"
          className="w-[240px]"
        />
      </div>
      <Select value={type} onValueChange={(v) => setType(v as PlanItemType)}>
        <SelectTrigger className="w-[160px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PLAN_ITEM_TYPES.map((t) => (
            <SelectItem key={t} value={t}>
              {PLAN_ITEM_TYPE_LABELS[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="number"
        min={0}
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        className="w-[90px]"
        aria-label="Minutes"
      />
      <Button
        variant="outline"
        disabled={saving || !title.trim()}
        onClick={async () => {
          setSaving(true);
          try {
            await onAdd(title.trim(), type, Number(minutes) || 0);
            setTitle("");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not add the item");
          } finally {
            setSaving(false);
          }
        }}
      >
        <Plus className="mr-1 h-4 w-4" /> Add
      </Button>
    </div>
  );
}
