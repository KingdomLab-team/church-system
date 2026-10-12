import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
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
  Download,
  ExternalLink,
  GripVertical,
  Pencil,
  Plus,
  Save,
  Trash2,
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
import { FormRenderer } from "@/components/forms/FormRenderer";
import {
  CUSTOM_FIELD_TYPES,
  CUSTOM_FIELD_TYPE_LABELS,
  formatCustomFieldValue,
  needsOptions,
  parseOptions,
  type CustomFieldDefinition,
  type CustomFieldType,
} from "@/lib/custom-fields";
import {
  CONTACT_MAP_TARGETS,
  FORM_STATUS_LABELS,
  formAvailability,
  type FormField,
  type FormStatus,
} from "@/lib/forms";
import {
  deleteForm,
  deleteFormField,
  deleteSubmission,
  getFormAdmin,
  listSubmissions,
  reorderFormFields,
  saveForm,
  saveFormField,
  type SubmissionRow,
} from "@/utils/forms.functions";

export const Route = createFileRoute("/admin/forms/$formId")({
  head: () => ({ meta: [{ title: "Form builder · Admin" }] }),
  component: FormBuilderPage,
});

function toLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocal(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

type Settings = {
  title: string;
  slug: string;
  description: string;
  status: FormStatus;
  opens_at: string;
  closes_at: string;
  submission_limit: string;
  login_required: boolean;
  notify_staff_user_ids: string[];
  notify_emails: string;
  confirmation_message: string;
  create_contact: boolean;
  show_in_app: boolean;
};

type FieldForm = {
  id?: string;
  label: string;
  type: CustomFieldType;
  optionsText: string;
  help_text: string;
  placeholder: string;
  required: boolean;
  map_to: string;
};
const emptyField = (): FieldForm => ({
  label: "",
  type: "text",
  optionsText: "",
  help_text: "",
  placeholder: "",
  required: false,
  map_to: "",
});

function SortableField({
  f,
  onEdit,
  onDelete,
}: {
  f: FormField;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: f.id,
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
      className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"
    >
      <button
        type="button"
        className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {f.label}
          {f.required && <span className="text-destructive"> *</span>}
        </div>
        <div className="text-xs text-muted-foreground">
          {CUSTOM_FIELD_TYPE_LABELS[f.type]}
          {needsOptions(f.type) && ` · ${f.options.length} options`}
          {f.map_to &&
            ` · → ${f.map_to.replace("contact.", "contact ").replace("custom:", "custom field ")}`}
        </div>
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

function FormBuilderPage() {
  const { formId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useServerFn(saveForm);
  const remove = useServerFn(deleteForm);
  const saveField = useServerFn(saveFormField);
  const removeField = useServerFn(deleteFormField);
  const reorder = useServerFn(reorderFormFields);
  const removeSubmission = useServerFn(deleteSubmission);

  const q = useQuery({
    queryKey: ["admin", "form", formId],
    queryFn: () => getFormAdmin({ data: { formId } }),
  });
  const subs = useQuery({
    queryKey: ["admin", "form", formId, "submissions"],
    queryFn: () => listSubmissions({ data: { formId } }),
  });

  const [settings, setSettings] = useState<Settings | null>(null);
  const [fields, setFields] = useState<FormField[]>([]);
  const [saving, setSaving] = useState(false);
  const [fieldDialog, setFieldDialog] = useState<FieldForm | null>(null);
  const [fieldSaving, setFieldSaving] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);

  useEffect(() => {
    if (!q.data) return;
    const f = q.data.form;
    setSettings({
      title: f.title,
      slug: f.slug,
      description: f.description ?? "",
      status: f.status,
      opens_at: toLocal(f.opens_at),
      closes_at: toLocal(f.closes_at),
      submission_limit: f.submission_limit ? String(f.submission_limit) : "",
      login_required: f.login_required,
      notify_staff_user_ids: f.notify_staff_user_ids,
      notify_emails: f.notify_emails.join(", "),
      confirmation_message: f.confirmation_message ?? "",
      create_contact: f.create_contact,
      show_in_app: f.show_in_app,
    });
    setFields(q.data.fields);
    setPreviewKey((k) => k + 1);
  }, [q.data]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "form", formId] });

  async function onSaveSettings() {
    if (!settings) return;
    setSaving(true);
    try {
      const limit = settings.submission_limit.trim() ? Number(settings.submission_limit) : null;
      if (limit !== null && (!Number.isInteger(limit) || limit <= 0))
        throw new Error("Submission limit must be a whole number");
      const emails = settings.notify_emails
        .split(/[,\n;]/)
        .map((e) => e.trim())
        .filter(Boolean);
      await save({
        data: {
          id: formId,
          title: settings.title.trim(),
          slug: settings.slug.trim() || undefined,
          description: settings.description.trim() || null,
          status: settings.status,
          opens_at: fromLocal(settings.opens_at),
          closes_at: fromLocal(settings.closes_at),
          submission_limit: limit,
          login_required: settings.login_required,
          notify_staff_user_ids: settings.notify_staff_user_ids,
          notify_emails: emails,
          confirmation_message: settings.confirmation_message.trim() || null,
          create_contact: settings.create_contact,
          show_in_app: settings.show_in_app,
        },
      });
      toast.success("Form saved");
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["admin", "forms"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    const n = q.data?.submissionCount ?? 0;
    if (!confirm(`Delete this form${n ? ` and its ${n} response(s)` : ""}? This cannot be undone.`))
      return;
    try {
      await remove({ data: { formId } });
      toast.success("Form deleted");
      void queryClient.invalidateQueries({ queryKey: ["admin", "forms"] });
      void navigate({ to: "/admin/forms" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete");
    }
  }

  async function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = fields.findIndex((f) => f.id === active.id);
    const newIndex = fields.findIndex((f) => f.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(fields, oldIndex, newIndex).map((f, i) => ({ ...f, sort_order: i }));
    setFields(next);
    setPreviewKey((k) => k + 1);
    try {
      await reorder({ data: { form_id: formId, ids: next.map((f) => f.id) } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder");
      invalidate();
    }
  }

  function openNewField() {
    setFieldDialog(emptyField());
  }
  function openEditField(f: FormField) {
    setFieldDialog({
      id: f.id,
      label: f.label,
      type: f.type,
      optionsText: f.options.join("\n"),
      help_text: f.help_text ?? "",
      placeholder: f.placeholder ?? "",
      required: f.required,
      map_to: f.map_to ?? "",
    });
  }

  async function onSaveField() {
    if (!fieldDialog) return;
    const options = parseOptions(fieldDialog.optionsText);
    if (needsOptions(fieldDialog.type) && options.length === 0) {
      toast.error("Add at least one option");
      return;
    }
    setFieldSaving(true);
    try {
      await saveField({
        data: {
          id: fieldDialog.id,
          form_id: formId,
          label: fieldDialog.label.trim(),
          type: fieldDialog.type,
          options,
          help_text: fieldDialog.help_text.trim() || null,
          placeholder: fieldDialog.placeholder.trim() || null,
          required: fieldDialog.required,
          map_to: fieldDialog.map_to || null,
        },
      });
      setFieldDialog(null);
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save question");
    } finally {
      setFieldSaving(false);
    }
  }

  async function onDeleteField(f: FormField) {
    if (!confirm(`Remove "${f.label}"? Existing responses keep their answers.`)) return;
    try {
      await removeField({ data: { id: f.id } });
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove question");
    }
  }

  const submissions = subs.data?.submissions ?? [];
  const exportCsv = () => {
    const rows = [
      ["Submitted", "Submitter", ...fields.map((f) => f.label)],
      ...submissions.map((s: SubmissionRow) => [
        s.created_at,
        s.submitter_name ?? "Anonymous",
        ...fields.map((f) => formatCustomFieldValue(f.type, s.payload[f.key] ?? null)),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${settings?.slug ?? "form"}-responses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewAvailability = useMemo(() => ({ state: "open" as const }), []);
  const customFields: CustomFieldDefinition[] = q.data?.customFields ?? [];

  if (q.isLoading || !settings)
    return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
  if (!q.data) return <div className="p-12 text-center text-muted-foreground">Form not found.</div>;

  const live = formAvailability(
    {
      status: settings.status,
      opens_at: fromLocal(settings.opens_at),
      closes_at: fromLocal(settings.closes_at),
      submission_limit: settings.submission_limit ? Number(settings.submission_limit) : null,
    },
    q.data.submissionCount,
  );

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/forms"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All forms
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-primary">
            {settings.title || "Untitled form"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>/forms/{settings.slug}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {live.state === "open"
                ? "Accepting responses"
                : live.state === "full"
                  ? "Full"
                  : live.state === "not_yet_open"
                    ? "Scheduled"
                    : FORM_STATUS_LABELS[settings.status]}
            </span>
            {q.data.form.status !== "draft" && (
              <Link
                to="/forms/$slug"
                params={{ slug: q.data.form.slug }}
                target="_blank"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <ExternalLink className="h-3 w-3" /> Open public page
              </Link>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="text-destructive" onClick={onDelete}>
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
          <Button variant="hero" onClick={onSaveSettings} disabled={saving}>
            <Save className="mr-1 h-4 w-4" /> {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <Tabs defaultValue="build" className="mt-6">
        <TabsList>
          <TabsTrigger value="build">Questions</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="responses">Responses ({q.data.submissionCount})</TabsTrigger>
        </TabsList>

        <TabsContent value="build" className="mt-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg text-primary">Questions</h2>
                <Button size="sm" variant="outline" onClick={openNewField}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add question
                </Button>
              </div>
              {fields.length === 0 ? (
                <div className="mt-4 rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No questions yet. Add a name and email first if you want responses to create
                  contacts.
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={onDragEnd}
                >
                  <SortableContext
                    items={fields.map((f) => f.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="mt-4 space-y-2">
                      {fields.map((f) => (
                        <SortableField
                          key={f.id}
                          f={f}
                          onEdit={() => openEditField(f)}
                          onDelete={() => onDeleteField(f)}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
              )}
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <h2 className="font-display text-lg text-primary">Live preview</h2>
              <p className="mb-4 text-xs text-muted-foreground">
                Exactly what people will see. Submitting here does nothing.
              </p>
              <FormRenderer
                key={previewKey}
                preview
                form={{
                  slug: settings.slug || "preview",
                  title: settings.title,
                  description: settings.description || null,
                  login_required: settings.login_required,
                  confirmation_message: settings.confirmation_message || null,
                }}
                fields={fields}
                availability={previewAvailability}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="settings" className="mt-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-border bg-card p-5">
              <h2 className="font-display text-lg text-primary">Basics</h2>
              <div>
                <Label htmlFor="f-title">Title</Label>
                <Input
                  id="f-title"
                  className="mt-1"
                  value={settings.title}
                  onChange={(e) => setSettings({ ...settings, title: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="f-slug">Web address (/forms/…)</Label>
                <Input
                  id="f-slug"
                  className="mt-1"
                  value={settings.slug}
                  onChange={(e) => setSettings({ ...settings, slug: e.target.value.toLowerCase() })}
                />
              </div>
              <div>
                <Label htmlFor="f-desc">Intro text</Label>
                <Textarea
                  id="f-desc"
                  className="mt-1"
                  rows={3}
                  value={settings.description}
                  onChange={(e) => setSettings({ ...settings, description: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="f-confirm">Confirmation message</Label>
                <Textarea
                  id="f-confirm"
                  className="mt-1"
                  rows={2}
                  value={settings.confirmation_message}
                  onChange={(e) =>
                    setSettings({ ...settings, confirmation_message: e.target.value })
                  }
                  placeholder="Thank you! We'll be in touch."
                />
              </div>
              <div>
                <Label htmlFor="f-status">Status</Label>
                <select
                  id="f-status"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={settings.status}
                  onChange={(e) =>
                    setSettings({ ...settings, status: e.target.value as FormStatus })
                  }
                >
                  <option value="draft">Draft (hidden)</option>
                  <option value="open">Open</option>
                  <option value="closed">Closed (page shows a closed notice)</option>
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="f-opens">Opens (optional)</Label>
                  <Input
                    id="f-opens"
                    type="datetime-local"
                    className="mt-1"
                    value={settings.opens_at}
                    onChange={(e) => setSettings({ ...settings, opens_at: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="f-closes">Closes (optional)</Label>
                  <Input
                    id="f-closes"
                    type="datetime-local"
                    className="mt-1"
                    value={settings.closes_at}
                    onChange={(e) => setSettings({ ...settings, closes_at: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="f-limit">Submission limit (optional)</Label>
                <Input
                  id="f-limit"
                  type="number"
                  min={1}
                  className="mt-1"
                  value={settings.submission_limit}
                  onChange={(e) => setSettings({ ...settings, submission_limit: e.target.value })}
                  placeholder="e.g. 40 spots"
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="f-login">Require sign-in</Label>
                <Switch
                  id="f-login"
                  checked={settings.login_required}
                  onCheckedChange={(v) => setSettings({ ...settings, login_required: v })}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="f-app">Show in the church app</Label>
                <Switch
                  id="f-app"
                  checked={settings.show_in_app}
                  onCheckedChange={(v) => setSettings({ ...settings, show_in_app: v })}
                />
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-border bg-card p-5">
              <h2 className="font-display text-lg text-primary">Notifications & CRM</h2>
              <div>
                <Label>Notify these staff</Label>
                <div className="mt-2 space-y-1">
                  {q.data.staff.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-border"
                        checked={settings.notify_staff_user_ids.includes(s.id)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            notify_staff_user_ids: e.target.checked
                              ? [...settings.notify_staff_user_ids, s.id]
                              : settings.notify_staff_user_ids.filter((x) => x !== s.id),
                          })
                        }
                      />
                      {[s.first_name, s.last_name].filter(Boolean).join(" ") || s.email}
                    </label>
                  ))}
                  {q.data.staff.length === 0 && (
                    <p className="text-xs text-muted-foreground">No staff accounts yet.</p>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Recipients set under Settings → Notifications → &quot;Form submission (any
                  form)&quot; are always included.
                </p>
              </div>
              <div>
                <Label htmlFor="f-emails">Also email (comma separated)</Label>
                <Input
                  id="f-emails"
                  className="mt-1"
                  value={settings.notify_emails}
                  onChange={(e) => setSettings({ ...settings, notify_emails: e.target.value })}
                  placeholder="office@church.org"
                />
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Label htmlFor="f-contact">Create or update a contact from responses</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Map questions to contact fields (name, email, phone, address or a custom field)
                    in each question&apos;s settings. Existing contacts are matched by email.
                  </p>
                </div>
                <Switch
                  id="f-contact"
                  checked={settings.create_contact}
                  onCheckedChange={(v) => setSettings({ ...settings, create_contact: v })}
                />
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="responses" className="mt-6">
          <div className="rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between p-4">
              <div className="text-sm text-muted-foreground">{submissions.length} response(s)</div>
              <Button
                variant="outline"
                size="sm"
                onClick={exportCsv}
                disabled={submissions.length === 0}
              >
                <Download className="mr-1 h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
            {submissions.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                No responses yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2">Submitted</th>
                      <th className="px-4 py-2">By</th>
                      {fields.map((f) => (
                        <th key={f.id} className="px-4 py-2">
                          {f.label}
                        </th>
                      ))}
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {submissions.map((s) => (
                      <tr key={s.id} className="border-t border-border align-top">
                        <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                          {new Date(s.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-2">
                          {s.contact_id ? (
                            <Link
                              to="/admin/contacts/$id"
                              params={{ id: s.contact_id }}
                              className="text-primary hover:underline"
                            >
                              {s.submitter_name ?? "Contact"}
                            </Link>
                          ) : (
                            (s.submitter_name ?? (
                              <span className="text-muted-foreground">Anonymous</span>
                            ))
                          )}
                        </td>
                        {fields.map((f) => (
                          <td key={f.id} className="max-w-[260px] px-4 py-2">
                            {formatCustomFieldValue(f.type, s.payload[f.key] ?? null) || (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        ))}
                        <td className="px-4 py-2 text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            title="Delete response"
                            onClick={async () => {
                              if (!confirm("Delete this response?")) return;
                              try {
                                await removeSubmission({ data: { id: s.id } });
                                void subs.refetch();
                                invalidate();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "Could not delete");
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={fieldDialog !== null} onOpenChange={(o) => !o && setFieldDialog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{fieldDialog?.id ? "Edit question" : "New question"}</DialogTitle>
          </DialogHeader>
          {fieldDialog && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="q-label">Question</Label>
                <Input
                  id="q-label"
                  className="mt-1"
                  value={fieldDialog.label}
                  onChange={(e) => setFieldDialog({ ...fieldDialog, label: e.target.value })}
                  autoFocus
                  placeholder="Child's full name"
                />
              </div>
              <div>
                <Label htmlFor="q-type">Answer type</Label>
                <select
                  id="q-type"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={fieldDialog.type}
                  onChange={(e) =>
                    setFieldDialog({ ...fieldDialog, type: e.target.value as CustomFieldType })
                  }
                >
                  {CUSTOM_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {CUSTOM_FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              {needsOptions(fieldDialog.type) && (
                <div>
                  <Label htmlFor="q-options">Options (one per line)</Label>
                  <Textarea
                    id="q-options"
                    className="mt-1"
                    rows={4}
                    value={fieldDialog.optionsText}
                    onChange={(e) =>
                      setFieldDialog({ ...fieldDialog, optionsText: e.target.value })
                    }
                  />
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="q-help">Help text</Label>
                  <Input
                    id="q-help"
                    className="mt-1"
                    value={fieldDialog.help_text}
                    onChange={(e) => setFieldDialog({ ...fieldDialog, help_text: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="q-ph">Placeholder</Label>
                  <Input
                    id="q-ph"
                    className="mt-1"
                    value={fieldDialog.placeholder}
                    onChange={(e) =>
                      setFieldDialog({ ...fieldDialog, placeholder: e.target.value })
                    }
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="q-map">Save the answer to the contact as</Label>
                <select
                  id="q-map"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={fieldDialog.map_to}
                  onChange={(e) => setFieldDialog({ ...fieldDialog, map_to: e.target.value })}
                >
                  <option value="">Not saved to the contact</option>
                  {CONTACT_MAP_TARGETS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                  {customFields.length > 0 && (
                    <optgroup label="Custom fields">
                      {customFields.map((d) => (
                        <option key={d.id} value={`custom:${d.id}`}>
                          {d.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only used when &quot;Create or update a contact&quot; is on in Settings.
                </p>
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="q-req">Required</Label>
                <Switch
                  id="q-req"
                  checked={fieldDialog.required}
                  onCheckedChange={(v) => setFieldDialog({ ...fieldDialog, required: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFieldDialog(null)} disabled={fieldSaving}>
              Cancel
            </Button>
            <Button
              variant="hero"
              onClick={onSaveField}
              disabled={fieldSaving || !fieldDialog?.label.trim()}
            >
              {fieldSaving ? "Saving…" : fieldDialog?.id ? "Save" : "Add question"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
