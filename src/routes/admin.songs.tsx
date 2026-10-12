import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Music4, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminPlaceholder } from "@/components/admin/AdminPlaceholder";
import { SongAttachments } from "@/components/admin/services/SongAttachments";
import {
  ArrangementEditor,
  type ArrangementRow,
} from "@/components/admin/services/ArrangementEditor";
import { useFeatures } from "@/hooks/useFeatures";
import { searchSongs } from "@/lib/services";
import { deleteSong, listSongs, saveSong } from "@/utils/services.functions";

export const Route = createFileRoute("/admin/songs")({
  head: () => ({ meta: [{ title: "Song Library · Admin" }] }),
  component: SongLibraryPage,
});

type SongRow = Awaited<ReturnType<typeof listSongs>>["songs"][number];

/** A blank song, so the dialog never has to reason about undefined. */
const EMPTY = {
  title: "",
  alternate_titles: [] as string[],
  author: null as string | null,
  publisher: null as string | null,
  ccli_number: null as string | null,
  copyright_year: null as number | null,
  copyright_holder: null as string | null,
  default_key: null as string | null,
  tempo_bpm: null as number | null,
  meter: null as string | null,
  themes: [] as string[],
  notes: null as string | null,
  is_active: true,
};

function SongLibraryPage() {
  const { services } = useFeatures();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<SongRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const save = useServerFn(saveSong);
  const remove = useServerFn(deleteSong);

  const q = useQuery({
    queryKey: ["admin", "songs"],
    queryFn: () => listSongs(),
    enabled: services,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "songs"] });

  const songs = useMemo(() => searchSongs(q.data?.songs ?? [], query), [q.data, query]);
  const arrangementsBySong = useMemo(() => {
    const map = new Map<string, ArrangementRow[]>();
    for (const a of q.data?.arrangements ?? []) {
      const list = map.get(a.song_id) ?? [];
      list.push(a);
      map.set(a.song_id, list);
    }
    return map;
  }, [q.data]);

  const removeSong = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: (r) => {
      toast.success(
        r.filesRemoved > 0
          ? `Song deleted, along with ${r.filesRemoved} file(s).`
          : "Song deleted.",
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!services) {
    return (
      <AdminPlaceholder
        eyebrow="Worship"
        title="Song Library"
        description="Worship service planning is switched off for this church. An owner can turn it on under Settings → Modules & Plan."
      />
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Worship</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Song Library</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Every song your church sings, with its key, tempo, CCLI number and copyright details.
        Arrangements and charts hang off each song; a chart is stored per key, because this
        deliberately does not transpose music for you.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, author, CCLI number or theme"
            className="pl-9"
          />
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add a song
        </Button>
      </div>

      {q.isPending ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading the library…</p>
      ) : q.isError ? (
        <p className="mt-8 text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load the song library."}
        </p>
      ) : songs.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border p-10 text-center">
          <Music4 className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            {query ? "No songs match that search." : "The library is empty. Add your first song."}
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {songs.map((song) => (
            <li key={song.id} className="rounded-xl border border-border bg-card">
              <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <button
                    className="text-left font-display text-lg text-primary hover:underline"
                    onClick={() => setExpanded(expanded === song.id ? null : song.id)}
                  >
                    {song.title}
                  </button>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {song.author && <span>{song.author}</span>}
                    {song.ccli_number && <span>CCLI {song.ccli_number}</span>}
                    {song.default_key && <span>Key of {song.default_key}</span>}
                    {song.tempo_bpm && <span>{song.tempo_bpm} bpm</span>}
                    <span>
                      Used {song.usage_count} time{song.usage_count === 1 ? "" : "s"}
                      {song.last_used ? ` · last ${song.last_used}` : ""}
                    </span>
                    {!song.is_active && <span className="text-amber-600">Retired</span>}
                  </div>
                  {(song.themes ?? []).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(song.themes ?? []).map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(song)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete "${song.title}"? Its arrangements and uploaded files are deleted too. Past service plans keep their other items.`,
                        )
                      ) {
                        removeSong.mutate(song.id);
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {expanded === song.id && (
                <div className="border-t border-border p-4">
                  <ArrangementEditor
                    songId={song.id}
                    arrangements={arrangementsBySong.get(song.id) ?? []}
                    onChanged={refresh}
                  />
                  <div className="mt-6">
                    <SongAttachments songId={song.id} canEdit onChanged={refresh} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(creating || editing) && (
        <SongDialog
          song={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={async (values) => {
            await save({ data: { id: editing?.id ?? null, song: values } });
            toast.success(editing ? "Song updated" : "Song added");
            setCreating(false);
            setEditing(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function SongDialog({
  song,
  onClose,
  onSave,
}: {
  song: SongRow | null;
  onClose: () => void;
  onSave: (values: typeof EMPTY) => Promise<void>;
}) {
  const [values, setValues] = useState<typeof EMPTY>(() =>
    song
      ? {
          title: song.title,
          alternate_titles: song.alternate_titles ?? [],
          author: song.author,
          publisher: song.publisher,
          ccli_number: song.ccli_number,
          copyright_year: song.copyright_year,
          copyright_holder: song.copyright_holder,
          default_key: song.default_key,
          tempo_bpm: song.tempo_bpm,
          meter: song.meter,
          themes: song.themes ?? [],
          notes: song.notes,
          is_active: song.is_active,
        }
      : { ...EMPTY },
  );
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) =>
    setValues((p) => ({ ...p, [k]: v }));
  const text = (v: string) => (v.trim() ? v.trim() : null);
  const num = (v: string) => (v.trim() ? Number(v) : null);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{song ? "Edit song" : "Add a song"}</DialogTitle>
          <DialogDescription>
            The CCLI number and copyright details are what the usage report files, so fill them in
            once and the report takes care of itself.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <Input value={values.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label="Also known as (comma separated)" className="sm:col-span-2">
            <Input
              value={values.alternate_titles.join(", ")}
              onChange={(e) =>
                set(
                  "alternate_titles",
                  e.target.value
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                )
              }
            />
          </Field>
          <Field label="Author">
            <Input
              value={values.author ?? ""}
              onChange={(e) => set("author", text(e.target.value))}
            />
          </Field>
          <Field label="Publisher">
            <Input
              value={values.publisher ?? ""}
              onChange={(e) => set("publisher", text(e.target.value))}
            />
          </Field>
          <Field label="CCLI number">
            <Input
              value={values.ccli_number ?? ""}
              onChange={(e) => set("ccli_number", text(e.target.value))}
              placeholder="1234567"
            />
          </Field>
          <Field label="Copyright holder">
            <Input
              value={values.copyright_holder ?? ""}
              onChange={(e) => set("copyright_holder", text(e.target.value))}
            />
          </Field>
          <Field label="Copyright year">
            <Input
              type="number"
              value={values.copyright_year ?? ""}
              onChange={(e) => set("copyright_year", num(e.target.value))}
            />
          </Field>
          <Field label="Default key">
            <Input
              value={values.default_key ?? ""}
              onChange={(e) => set("default_key", text(e.target.value))}
              placeholder="G"
            />
          </Field>
          <Field label="Tempo (bpm)">
            <Input
              type="number"
              value={values.tempo_bpm ?? ""}
              onChange={(e) => set("tempo_bpm", num(e.target.value))}
            />
          </Field>
          <Field label="Meter">
            <Input
              value={values.meter ?? ""}
              onChange={(e) => set("meter", text(e.target.value))}
              placeholder="4/4"
            />
          </Field>
          <Field label="Themes (comma separated)" className="sm:col-span-2">
            <Input
              value={values.themes.join(", ")}
              onChange={(e) =>
                set(
                  "themes",
                  e.target.value
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                )
              }
              placeholder="grace, communion, Christmas"
            />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea
              rows={3}
              value={values.notes ?? ""}
              onChange={(e) => set("notes", text(e.target.value))}
            />
          </Field>
          <div className="flex items-center justify-between gap-3 sm:col-span-2">
            <div>
              <Label htmlFor="song-active">In rotation</Label>
              <p className="text-xs text-muted-foreground">
                Retired songs stay in the library and in past plans, but drop down the list.
              </p>
            </div>
            <Switch
              id="song-active"
              checked={values.is_active}
              onCheckedChange={(c) => set("is_active", c)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving || !values.title.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(values);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not save the song");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
