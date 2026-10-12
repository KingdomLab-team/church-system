import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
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
  ArrowLeft,
  GripVertical,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserPlus,
  Search,
} from "lucide-react";
import { toast } from "sonner";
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
import { WorkflowCardRow } from "@/components/admin/WorkflowCardRow";
import {
  WORKFLOW_TRIGGERS,
  WORKFLOW_TRIGGER_LABELS,
  isOverdue,
  type AssigneeRole,
  type WorkflowStep,
  type WorkflowTrigger,
} from "@/lib/workflows";
import {
  addCard,
  deleteWorkflow,
  deleteWorkflowStep,
  getWorkflow,
  reorderWorkflowSteps,
  saveWorkflow,
  saveWorkflowStep,
  searchContactsForWorkflow,
} from "@/utils/workflows.functions";

export const Route = createFileRoute("/admin/workflows/$workflowId")({
  head: () => ({ meta: [{ title: "Workflow · Admin" }] }),
  component: WorkflowPage,
});

type StepForm = {
  id?: string;
  name: string;
  assignee: string; // "" | "role:admin" | "role:leader" | "user:<id>"
  due_after_days: string;
  instructions: string;
};

function SortableStep({
  step,
  staffName,
  onEdit,
  onDelete,
}: {
  step: WorkflowStep;
  staffName: string | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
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
      className="flex items-start gap-3 rounded-lg border border-border bg-background p-3"
    >
      <button
        type="button"
        className="mt-0.5 cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{step.name}</div>
        <div className="text-xs text-muted-foreground">
          {staffName ?? (step.assignee_role ? `Any ${step.assignee_role}` : "Unassigned")} · due{" "}
          {step.due_after_days === 0
            ? "same day"
            : `after ${step.due_after_days} day${step.due_after_days === 1 ? "" : "s"}`}
        </div>
        {step.instructions && (
          <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
            {step.instructions}
          </p>
        )}
      </div>
      <Button size="icon" variant="ghost" title="Edit" onClick={onEdit}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        title="Delete"
        className="text-destructive hover:text-destructive"
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

function WorkflowPage() {
  const { workflowId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useServerFn(saveWorkflow);
  const remove = useServerFn(deleteWorkflow);
  const saveStep = useServerFn(saveWorkflowStep);
  const removeStep = useServerFn(deleteWorkflowStep);
  const reorder = useServerFn(reorderWorkflowSteps);
  const add = useServerFn(addCard);
  const search = useServerFn(searchContactsForWorkflow);

  const [includeClosed, setIncludeClosed] = useState(false);
  const q = useQuery({
    queryKey: ["admin", "workflow", workflowId, includeClosed],
    queryFn: () => getWorkflow({ data: { id: workflowId, includeClosed } }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "workflow", workflowId] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "workflows"] });
  };

  const [settings, setSettings] = useState<{
    name: string;
    description: string;
    trigger_type: WorkflowTrigger;
    trigger_form_id: string;
    active: boolean;
  } | null>(null);
  const [steps, setSteps] = useState<WorkflowStep[]>([]);
  const [stepDialog, setStepDialog] = useState<StepForm | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<
    { id: string; first_name: string; last_name: string | null; email: string | null }[]
  >([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    const w = q.data.workflow;
    setSettings({
      name: w.name,
      description: w.description ?? "",
      trigger_type: w.trigger_type,
      trigger_form_id: w.trigger_form_id ?? "",
      active: w.active,
    });
    setSteps(q.data.steps);
  }, [q.data]);

  useEffect(() => {
    if (!addOpen || term.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      search({ data: { q: term.trim() } })
        .then((r) => setResults(r.contacts))
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [term, addOpen, search]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onSaveSettings() {
    if (!settings) return;
    setBusy(true);
    try {
      await save({
        data: {
          id: workflowId,
          name: settings.name.trim(),
          description: settings.description.trim() || null,
          trigger_type: settings.trigger_type,
          trigger_form_id: settings.trigger_form_id || null,
          active: settings.active,
        },
      });
      toast.success("Workflow saved");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = steps.findIndex((s) => s.id === active.id);
    const newIndex = steps.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(steps, oldIndex, newIndex).map((s, i) => ({ ...s, sort_order: i }));
    setSteps(next);
    try {
      await reorder({ data: { workflow_id: workflowId, ids: next.map((s) => s.id) } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder");
      refresh();
    }
  }

  async function onSaveStep() {
    if (!stepDialog) return;
    const days = Number(stepDialog.due_after_days);
    if (!Number.isInteger(days) || days < 0) {
      toast.error("Due after must be a whole number of days");
      return;
    }
    setBusy(true);
    try {
      const a = stepDialog.assignee;
      await saveStep({
        data: {
          id: stepDialog.id,
          workflow_id: workflowId,
          name: stepDialog.name.trim(),
          assignee_role: a.startsWith("role:") ? (a.slice(5) as AssigneeRole) : null,
          assignee_user_id: a.startsWith("user:") ? a.slice(5) : null,
          due_after_days: days,
          instructions: stepDialog.instructions.trim() || null,
        },
      });
      setStepDialog(null);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save step");
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading || !settings || !q.data)
    return <div className="p-12 text-center text-muted-foreground">Loading…</div>;

  const staff = q.data.staff;
  const staffName = (id: string | null) => {
    if (!id) return null;
    const s = staff.find((x) => x.id === id);
    return s ? [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email : "Staff";
  };
  const cards = q.data.cards;
  const now = new Date();
  const byStep = new Map<string | null, typeof cards>();
  for (const c of cards)
    (
      byStep.get(c.current_step_id) ?? byStep.set(c.current_step_id, []).get(c.current_step_id)!
    ).push(c);

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/workflows"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All workflows
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-primary">{settings.name}</h1>
          <div className="mt-1 text-sm text-muted-foreground">
            {WORKFLOW_TRIGGER_LABELS[settings.trigger_type].label}
            {!settings.active && " · paused"} ·{" "}
            {cards.filter((c) => c.status === "open" || c.status === "snoozed").length} open
            {cards.some((c) => isOverdue(c, now)) && (
              <span className="text-destructive">
                {" "}
                · {cards.filter((c) => isOverdue(c, now)).length} overdue
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setAddOpen(true)}>
            <UserPlus className="mr-1 h-4 w-4" /> Add person
          </Button>
          <Button
            variant="outline"
            className="text-destructive"
            onClick={async () => {
              if (!confirm("Delete this workflow and all of its cards?")) return;
              try {
                await remove({ data: { id: workflowId } });
                void queryClient.invalidateQueries({ queryKey: ["admin", "workflows"] });
                void navigate({ to: "/admin/workflows" });
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not delete");
              }
            }}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        </div>
      </div>

      <Tabs defaultValue="board" className="mt-6">
        <TabsList>
          <TabsTrigger value="board">Board</TabsTrigger>
          <TabsTrigger value="steps">Steps ({steps.length})</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="board" className="mt-6">
          <label className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              className="h-3.5 w-3.5"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
            />{" "}
            Show completed and removed
          </label>
          {steps.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Add steps first; cards live on steps.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {steps.map((s) => {
                const list = (byStep.get(s.id) ?? []).filter(
                  (c) => includeClosed || c.status === "open" || c.status === "snoozed",
                );
                return (
                  <section key={s.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg text-primary">{s.name}</h2>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {list.length}
                      </span>
                    </div>
                    {s.instructions && (
                      <p className="mt-1 text-xs text-muted-foreground">{s.instructions}</p>
                    )}
                    {list.length === 0 ? (
                      <p className="mt-3 text-xs text-muted-foreground">Nobody here.</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {list.map((c) => (
                          <WorkflowCardRow key={c.id} card={c} staff={staff} onChanged={refresh} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
              {includeClosed && (byStep.get(null) ?? []).length > 0 && (
                <section className="rounded-xl border border-border bg-card p-4">
                  <h2 className="font-display text-lg text-primary">Finished</h2>
                  <ul className="mt-3 space-y-2">
                    {(byStep.get(null) ?? []).map((c) => (
                      <WorkflowCardRow key={c.id} card={c} staff={staff} onChanged={refresh} />
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="steps" className="mt-6">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg text-primary">Steps, in order</h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setStepDialog({ name: "", assignee: "", due_after_days: "2", instructions: "" })
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add step
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              People enter at the first step. Each step has an owner and a due date;
              &quot;Next&quot; on a card moves it along, and the last step completes it.
            </p>
            {steps.length === 0 ? (
              <div className="mt-4 rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                No steps yet.
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
              >
                <SortableContext
                  items={steps.map((s) => s.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="mt-4 space-y-2">
                    {steps.map((s) => (
                      <SortableStep
                        key={s.id}
                        step={s}
                        staffName={staffName(s.assignee_user_id)}
                        onEdit={() =>
                          setStepDialog({
                            id: s.id,
                            name: s.name,
                            assignee: s.assignee_user_id
                              ? `user:${s.assignee_user_id}`
                              : s.assignee_role
                                ? `role:${s.assignee_role}`
                                : "",
                            due_after_days: String(s.due_after_days),
                            instructions: s.instructions ?? "",
                          })
                        }
                        onDelete={async () => {
                          if (
                            !confirm(`Delete step "${s.name}"? Cards on it move to the next step.`)
                          )
                            return;
                          try {
                            await removeStep({ data: { id: s.id } });
                            refresh();
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Could not delete step");
                          }
                        }}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            )}
          </div>
        </TabsContent>

        <TabsContent value="settings" className="mt-6">
          <div className="max-w-xl space-y-4 rounded-xl border border-border bg-card p-5">
            <div>
              <Label htmlFor="w-name">Name</Label>
              <Input
                id="w-name"
                className="mt-1"
                value={settings.name}
                onChange={(e) => setSettings({ ...settings, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="w-desc">Description</Label>
              <Textarea
                id="w-desc"
                className="mt-1"
                rows={2}
                value={settings.description}
                onChange={(e) => setSettings({ ...settings, description: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="w-trigger">Starts when</Label>
              <select
                id="w-trigger"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={settings.trigger_type}
                onChange={(e) =>
                  setSettings({ ...settings, trigger_type: e.target.value as WorkflowTrigger })
                }
              >
                {WORKFLOW_TRIGGERS.map((t) => (
                  <option key={t} value={t}>
                    {WORKFLOW_TRIGGER_LABELS[t].label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                {WORKFLOW_TRIGGER_LABELS[settings.trigger_type].help}
              </p>
            </div>
            {settings.trigger_type === "form_submission" && (
              <div>
                <Label htmlFor="w-form">Which form</Label>
                <select
                  id="w-form"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={settings.trigger_form_id}
                  onChange={(e) => setSettings({ ...settings, trigger_form_id: e.target.value })}
                >
                  <option value="">Any form</option>
                  {q.data.forms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center justify-between">
              <Label htmlFor="w-active">Active (new cards are opened)</Label>
              <Switch
                id="w-active"
                checked={settings.active}
                onCheckedChange={(v) => setSettings({ ...settings, active: v })}
              />
            </div>
            <div className="flex justify-end">
              <Button
                variant="hero"
                onClick={onSaveSettings}
                disabled={busy || !settings.name.trim()}
              >
                <Save className="mr-1 h-4 w-4" /> {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={stepDialog !== null} onOpenChange={(o) => !o && setStepDialog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{stepDialog?.id ? "Edit step" : "New step"}</DialogTitle>
          </DialogHeader>
          {stepDialog && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="s-name">Step</Label>
                <Input
                  id="s-name"
                  className="mt-1"
                  value={stepDialog.name}
                  onChange={(e) => setStepDialog({ ...stepDialog, name: e.target.value })}
                  placeholder="Phone call"
                  autoFocus
                />
              </div>
              <div>
                <Label htmlFor="s-assignee">Owner</Label>
                <select
                  id="s-assignee"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={stepDialog.assignee}
                  onChange={(e) => setStepDialog({ ...stepDialog, assignee: e.target.value })}
                >
                  <option value="">Keep the current owner</option>
                  <option value="role:admin">Any admin</option>
                  <option value="role:leader">Any leader</option>
                  {staff.map((s) => (
                    <option key={s.id} value={`user:${s.id}`}>
                      {[s.first_name, s.last_name].filter(Boolean).join(" ") || s.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="s-days">Due after (days)</Label>
                <Input
                  id="s-days"
                  type="number"
                  min={0}
                  max={365}
                  className="mt-1"
                  value={stepDialog.due_after_days}
                  onChange={(e) => setStepDialog({ ...stepDialog, due_after_days: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="s-instr">Instructions</Label>
                <Textarea
                  id="s-instr"
                  className="mt-1"
                  rows={3}
                  value={stepDialog.instructions}
                  onChange={(e) => setStepDialog({ ...stepDialog, instructions: e.target.value })}
                  placeholder="Call, thank them for visiting, ask if they have questions."
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setStepDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="hero" onClick={onSaveStep} disabled={busy || !stepDialog?.name.trim()}>
              {busy ? "Saving…" : "Save step"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a person to this workflow</DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-10"
              placeholder="Search contacts by name or email…"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              autoFocus
            />
          </div>
          <ul className="max-h-64 divide-y divide-border overflow-auto rounded-md border border-border">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent/40"
                  onClick={async () => {
                    try {
                      await add({ data: { workflow_id: workflowId, contact_id: c.id } });
                      toast.success("Added");
                      setAddOpen(false);
                      setTerm("");
                      refresh();
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Could not add");
                    }
                  }}
                >
                  <span>
                    {c.first_name} {c.last_name}
                  </span>
                  <span className="text-xs text-muted-foreground">{c.email}</span>
                </button>
              </li>
            ))}
            {term.trim().length >= 2 && results.length === 0 && (
              <li className="px-3 py-2 text-xs text-muted-foreground">No matches.</li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
