import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Pencil,
  Trash2,
  Plus,
  RefreshCw,
  Star,
  EyeOff,
  Eye,
  Upload,
  FileText,
  Sparkles,
  BookOpen,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { syncSermonsFromYouTube } from "@/utils/sermons.functions";
import {
  generateSermonNotes,
  generateNotesForRecent,
  updateSermonNotes,
  deleteSermonNotes,
} from "@/utils/sermon-notes.functions";
import { SermonNotesView } from "@/components/sermons/SermonNotesView";
import { isNoCaptionsError, NO_CAPTIONS_HELP } from "@/lib/sermon-notes-status";

interface Sermon {
  id: string;
  youtube_video_id: string;
  title: string;
  series: string | null;
  speaker: string | null;
  preached_on: string | null;
  notes: string | null;
  pdf_url: string | null;
  is_featured: boolean;
  is_hidden: boolean;
  auto_synced: boolean;
  manually_edited: boolean;
}

interface NotesRow {
  sermon_id: string;
  generation_status: "pending" | "processing" | "ready" | "failed";
  is_hidden: boolean;
  notes_markdown: string | null;
  error_message: string | null;
}

const empty: Omit<Sermon, "id"> = {
  youtube_video_id: "",
  title: "",
  series: "",
  speaker: "",
  preached_on: null,
  notes: "",
  pdf_url: null,
  is_featured: false,
  is_hidden: false,
  auto_synced: false,
  manually_edited: false,
};

export function SermonsManager() {
  const { isStaff } = useAuth();
  const [items, setItems] = useState<Sermon[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, NotesRow>>({});
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Sermon | null>(null);
  const [form, setForm] = useState<Omit<Sermon, "id">>(empty);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [genId, setGenId] = useState<string | null>(null);
  const [bulkGen, setBulkGen] = useState(false);
  const [notesOpen, setNotesOpen] = useState<{ sermon: Sermon; markdown: string } | null>(null);
  const [notesEdit, setNotesEdit] = useState("");
  const sync = useServerFn(syncSermonsFromYouTube);
  const genOne = useServerFn(generateSermonNotes);
  const genRecent = useServerFn(generateNotesForRecent);
  const updateNotes = useServerFn(updateSermonNotes);
  const delNotes = useServerFn(deleteSermonNotes);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("sermons")
      .select("*")
      .order("preached_on", { ascending: false, nullsFirst: false });
    if (error) toast.error("Could not load", { description: error.message });
    setItems((data as Sermon[]) ?? []);
    const { data: notes } = await supabase
      .from("sermon_notes")
      .select("sermon_id, generation_status, is_hidden, notes_markdown, error_message");
    const map: Record<string, NotesRow> = {};
    for (const n of (notes ?? []) as NotesRow[]) map[n.sermon_id] = n;
    setNotesMap(map);
    setLoading(false);
  }

  async function generateOne(s: Sermon) {
    setGenId(s.id);
    try {
      const res = await genOne({ data: { sermonId: s.id } });
      if ("error" in res && res.error) toast.error("Generation failed", { description: res.error });
      else toast.success("Notes generated");
      await load();
    } catch (e) {
      toast.error("Generation failed", { description: String(e) });
    } finally {
      setGenId(null);
    }
  }

  async function generateRecent() {
    setBulkGen(true);
    try {
      const res = await genRecent({ data: { count: 5 } });
      toast.success(`Processed ${res.attempted} sermons`, {
        description: `${res.succeeded} succeeded${res.errors.length ? `, ${res.errors.length} failed` : ""}.`,
      });
      await load();
    } catch (e) {
      toast.error("Bulk generation failed", { description: String(e) });
    } finally {
      setBulkGen(false);
    }
  }

  async function toggleNotesHidden(s: Sermon) {
    const cur = notesMap[s.id];
    if (!cur) return;
    const res = await updateNotes({ data: { sermonId: s.id, is_hidden: !cur.is_hidden } });
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success(cur.is_hidden ? "Notes shown" : "Notes hidden");
      await load();
    }
  }

  async function removeNotes(s: Sermon) {
    if (!confirm("Delete generated notes for this sermon?")) return;
    const res = await delNotes({ data: { sermonId: s.id } });
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success("Notes deleted");
      await load();
    }
  }

  function openNotes(s: Sermon) {
    const n = notesMap[s.id];
    if (!n?.notes_markdown) return;
    setNotesOpen({ sermon: s, markdown: n.notes_markdown });
    setNotesEdit(n.notes_markdown);
  }

  async function saveNotesEdit() {
    if (!notesOpen) return;
    const res = await updateNotes({
      data: { sermonId: notesOpen.sermon.id, notes_markdown: notesEdit },
    });
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success("Notes updated");
      setNotesOpen(null);
      await load();
    }
  }

  async function runSync() {
    setSyncing(true);
    try {
      const res = await sync({ data: {} });
      if (res.error) toast.error(res.error);
      else
        toast.success(`Synced from YouTube`, {
          description: `${res.added} added, ${res.updated} updated.`,
        });
      await load();
    } catch (e) {
      toast.error("Sync failed", { description: String(e) });
    } finally {
      setSyncing(false);
    }
  }

  function openNew() {
    setEditing(null);
    setForm(empty);
    setOpen(true);
  }
  function openEdit(s: Sermon) {
    setEditing(s);
    const { id: _id, ...rest } = s;
    setForm(rest);
    setOpen(true);
  }

  async function handleUpload(file: File) {
    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("sermon-files")
      .upload(path, file, { upsert: false });
    if (error) {
      toast.error("Upload failed", { description: error.message });
      setUploading(false);
      return;
    }
    const { data } = supabase.storage.from("sermon-files").getPublicUrl(path);
    setForm((f) => ({ ...f, pdf_url: data.publicUrl }));
    setUploading(false);
  }

  async function save() {
    if (!form.youtube_video_id.trim()) return toast.error("YouTube video ID required");
    setSaving(true);
    const payload = {
      ...form,
      title: form.title || "",
      series: form.series || null,
      speaker: form.speaker || null,
      notes: form.notes || null,
      preached_on: form.preached_on || null,
      pdf_url: form.pdf_url || null,
      manually_edited: true,
    };
    const { error } = editing
      ? await supabase.from("sermons").update(payload).eq("id", editing.id)
      : await supabase.from("sermons").insert(payload);
    setSaving(false);
    if (error) return toast.error("Could not save", { description: error.message });
    toast.success(editing ? "Updated" : "Added");
    setOpen(false);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this sermon?")) return;
    const { error } = await supabase.from("sermons").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Removed");
    await load();
  }

  async function toggleFeatured(s: Sermon) {
    const { error } = await supabase
      .from("sermons")
      .update({ is_featured: !s.is_featured })
      .eq("id", s.id);
    if (error) return toast.error(error.message);
    await load();
  }

  async function toggleHidden(s: Sermon) {
    const { error } = await supabase
      .from("sermons")
      .update({ is_hidden: !s.is_hidden })
      .eq("id", s.id);
    if (error) return toast.error(error.message);
    await load();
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
          <CardTitle className="font-display text-xl text-primary">Sermons</CardTitle>
          <p className="text-sm text-muted-foreground">
            Auto-sync from your YouTube channel. Override metadata, attach PDFs, pin a featured
            sermon.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={runSync} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />{" "}
            {syncing ? "Syncing…" : "Sync YouTube"}
          </Button>
          <Button variant="outline" onClick={generateRecent} disabled={bulkGen}>
            <Sparkles className={`h-4 w-4 ${bulkGen ? "animate-pulse" : ""}`} />{" "}
            {bulkGen ? "Generating…" : "Generate notes (last 5)"}
          </Button>
          <Button variant="hero" onClick={openNew}>
            <Plus className="h-4 w-4" /> Add manually
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No sermons yet. Click <strong>Sync YouTube</strong> to pull from your channel, or add
            one manually.
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((s) => (
              <div
                key={s.id}
                className={`flex items-center gap-3 rounded-lg border border-border bg-card p-3 ${s.is_hidden ? "opacity-50" : ""}`}
              >
                <img
                  src={`https://i.ytimg.com/vi/${s.youtube_video_id}/mqdefault.jpg`}
                  alt=""
                  className="h-14 w-24 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="truncate font-medium text-primary">
                      {s.title || "(untitled)"}
                    </div>
                    {s.is_featured && (
                      <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gold">
                        Featured
                      </span>
                    )}
                    {s.pdf_url && <FileText className="h-3 w-3 text-muted-foreground" />}
                    {(() => {
                      const n = notesMap[s.id];
                      if (!n) return null;
                      const noCaptions =
                        n.generation_status === "failed" && isNoCaptionsError(n.error_message);
                      const cls = noCaptions
                        ? "bg-muted text-muted-foreground"
                        : n.generation_status === "ready"
                          ? n.is_hidden
                            ? "bg-muted text-muted-foreground"
                            : "bg-emerald-500/15 text-emerald-700"
                          : n.generation_status === "failed"
                            ? "bg-destructive/15 text-destructive"
                            : "bg-yellow-500/15 text-yellow-700";
                      const label = noCaptions
                        ? "No captions"
                        : n.generation_status === "ready"
                          ? n.is_hidden
                            ? "Notes hidden"
                            : "Notes ready"
                          : n.generation_status === "failed"
                            ? "Notes failed"
                            : n.generation_status === "processing"
                              ? "Generating…"
                              : "Notes pending";
                      return (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}
                        >
                          {label}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[
                      s.series,
                      s.speaker,
                      s.preached_on
                        ? new Date(s.preached_on + "T00:00:00").toLocaleDateString()
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </div>
                  {notesMap[s.id]?.error_message &&
                    (isNoCaptionsError(notesMap[s.id].error_message) ? (
                      <div className="truncate text-[11px] text-muted-foreground">
                        {NO_CAPTIONS_HELP}
                      </div>
                    ) : (
                      <div className="truncate text-[11px] text-destructive">
                        {notesMap[s.id].error_message}
                      </div>
                    ))}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    title={notesMap[s.id]?.notes_markdown ? "Regenerate notes" : "Generate notes"}
                    onClick={() => generateOne(s)}
                    disabled={genId === s.id}
                  >
                    <Sparkles className={`h-3 w-3 ${genId === s.id ? "animate-pulse" : ""}`} />
                  </Button>
                  {notesMap[s.id]?.notes_markdown && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="View / edit notes"
                        onClick={() => openNotes(s)}
                      >
                        <BookOpen className="h-3 w-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title={notesMap[s.id].is_hidden ? "Unhide notes" : "Hide notes"}
                        onClick={() => toggleNotesHidden(s)}
                      >
                        {notesMap[s.id].is_hidden ? (
                          <EyeOff className="h-3 w-3 text-muted-foreground" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Delete notes"
                        onClick={() => removeNotes(s)}
                      >
                        <Trash2 className="h-3 w-3 text-destructive" />
                      </Button>
                    </>
                  )}
                  <span className="mx-1 h-4 w-px bg-border" />
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Feature"
                    onClick={() => toggleFeatured(s)}
                  >
                    <Star className={`h-3 w-3 ${s.is_featured ? "fill-gold text-gold" : ""}`} />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Hide sermon"
                    onClick={() => toggleHidden(s)}
                  >
                    {s.is_hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openEdit(s)}>
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(s.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit sermon" : "Add sermon"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>YouTube video ID</Label>
              <Input
                value={form.youtube_video_id}
                onChange={(e) => setForm({ ...form, youtube_video_id: e.target.value })}
                placeholder="11-character ID"
                disabled={!!editing}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                From the URL: youtube.com/watch?v=<strong>VIDEO_ID</strong>
              </p>
            </div>
            <div>
              <Label>Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Series</Label>
                <Input
                  value={form.series ?? ""}
                  onChange={(e) => setForm({ ...form, series: e.target.value })}
                />
              </div>
              <div>
                <Label>Speaker</Label>
                <Input
                  value={form.speaker ?? ""}
                  onChange={(e) => setForm({ ...form, speaker: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Preached on</Label>
              <Input
                type="date"
                value={form.preached_on ?? ""}
                onChange={(e) => setForm({ ...form, preached_on: e.target.value || null })}
              />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea
                rows={3}
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div>
              <Label>PDF / study notes</Label>
              <div className="mt-1 flex items-center gap-3">
                <Label className="cursor-pointer">
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
                  />
                  <span className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent">
                    <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : "Upload PDF"}
                  </span>
                </Label>
                {form.pdf_url && (
                  <>
                    <a
                      href={form.pdf_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-gold underline"
                    >
                      View
                    </a>
                    <button
                      onClick={() => setForm({ ...form, pdf_url: null })}
                      className="text-xs text-muted-foreground hover:underline"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <Label className="text-sm">Featured</Label>
                <Switch
                  checked={form.is_featured}
                  onCheckedChange={(v) => setForm({ ...form, is_featured: v })}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <Label className="text-sm">Hidden</Label>
                <Switch
                  checked={form.is_hidden}
                  onCheckedChange={(v) => setForm({ ...form, is_hidden: v })}
                />
              </div>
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

      <Dialog open={!!notesOpen} onOpenChange={(v) => !v && setNotesOpen(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Sermon notes — {notesOpen?.sermon.title}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Markdown (editable)
              </Label>
              <Textarea
                rows={22}
                value={notesEdit}
                onChange={(e) => setNotesEdit(e.target.value)}
                className="mt-1 font-mono text-xs"
              />
            </div>
            <div className="rounded-md border border-border p-4">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Preview
              </Label>
              <div className="mt-2 max-h-[480px] overflow-y-auto">
                <SermonNotesView markdown={notesEdit} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNotesOpen(null)}>
              Close
            </Button>
            <Button onClick={saveNotesEdit}>Save notes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
