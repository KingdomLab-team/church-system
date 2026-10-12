import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  parseSequence,
  SEQUENCE_SECTION_TYPES,
  sequenceSummary,
  type SequenceSection,
  type SequenceSectionType,
} from "@/lib/services";
import { deleteArrangement, saveArrangement } from "@/utils/services.functions";

export interface ArrangementRow {
  id: string;
  song_id: string;
  name: string;
  song_key: string | null;
  tempo_bpm: number | null;
  meter: string | null;
  length_seconds: number | null;
  sequence: unknown;
  notes: string | null;
  is_default: boolean;
}

/**
 * Arrangements of one song: the key, tempo and the ORDER OF SECTIONS the band
 * plays. The sequence is structured data, not a note in a text box, so a plan
 * can render it and a leader can reorder it.
 */
export function ArrangementEditor({
  songId,
  arrangements,
  onChanged,
}: {
  songId: string;
  arrangements: ArrangementRow[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const save = useServerFn(saveArrangement);
  const remove = useServerFn(deleteArrangement);

  async function addArrangement() {
    try {
      const { id } = await save({
        data: {
          id: null,
          arrangement: {
            song_id: songId,
            name: arrangements.length === 0 ? "Default" : `Arrangement ${arrangements.length + 1}`,
            song_key: null,
            tempo_bpm: null,
            meter: null,
            length_seconds: null,
            sequence: [],
            notes: null,
            is_default: arrangements.length === 0,
          },
        },
      });
      setEditing(id);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add the arrangement");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Arrangements</h3>
        <Button variant="outline" size="sm" onClick={() => void addArrangement()}>
          <Plus className="mr-1 h-3.5 w-3.5" /> Add
        </Button>
      </div>

      {arrangements.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No arrangements yet. Add one to record the key, tempo and section order the band plays.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {arrangements.map((a) => (
            <li key={a.id} className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium">{a.name}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {[
                      a.song_key ? `Key of ${a.song_key}` : null,
                      a.tempo_bpm ? `${a.tempo_bpm} bpm` : null,
                      a.meter,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {parseSequence(a.sequence).length > 0 && (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {sequenceSummary(parseSequence(a.sequence))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing(editing === a.id ? null : a.id)}
                  >
                    {editing === a.id ? "Done" : "Edit"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!window.confirm(`Delete the "${a.name}" arrangement?`)) return;
                      try {
                        await remove({ data: { id: a.id } });
                        onChanged();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not delete");
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {editing === a.id && (
                <ArrangementFields arrangement={a} songId={songId} onSaved={onChanged} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ArrangementFields({
  arrangement,
  songId,
  onSaved,
}: {
  arrangement: ArrangementRow;
  songId: string;
  onSaved: () => void;
}) {
  const save = useServerFn(saveArrangement);
  const [name, setName] = useState(arrangement.name);
  const [songKey, setSongKey] = useState(arrangement.song_key ?? "");
  const [bpm, setBpm] = useState(arrangement.tempo_bpm?.toString() ?? "");
  const [meter, setMeter] = useState(arrangement.meter ?? "");
  const [length, setLength] = useState(
    arrangement.length_seconds ? String(Math.round(arrangement.length_seconds / 60)) : "",
  );
  const [sections, setSections] = useState<SequenceSection[]>(() =>
    parseSequence(arrangement.sequence),
  );
  const [saving, setSaving] = useState(false);

  const move = (index: number, delta: number) =>
    setSections((prev) => {
      const next = [...prev];
      const to = index + delta;
      if (to < 0 || to >= next.length) return prev;
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });

  return (
    <div className="mt-3 space-y-4 border-t border-border pt-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1.5">
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Key</Label>
          <Input value={songKey} onChange={(e) => setSongKey(e.target.value)} placeholder="G" />
        </div>
        <div className="space-y-1.5">
          <Label>Tempo (bpm)</Label>
          <Input type="number" value={bpm} onChange={(e) => setBpm(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Meter</Label>
          <Input value={meter} onChange={(e) => setMeter(e.target.value)} placeholder="4/4" />
        </div>
        <div className="space-y-1.5">
          <Label>Length (minutes)</Label>
          <Input type="number" value={length} onChange={(e) => setLength(e.target.value)} />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3">
          <Label>Section order</Label>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setSections((prev) => [
                ...prev,
                { id: `s${Date.now().toString(36)}`, label: "Verse 1", type: "verse" },
              ])
            }
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Add section
          </Button>
        </div>
        {sections.length === 0 ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            No sections yet — add them in the order the band plays them.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {sections.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <span className="w-6 text-xs text-muted-foreground">{i + 1}.</span>
                <Input
                  className="max-w-[200px]"
                  value={s.label}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)),
                    )
                  }
                />
                <Select
                  value={s.type}
                  onValueChange={(v) =>
                    setSections((prev) =>
                      prev.map((x, n) => (n === i ? { ...x, type: v as SequenceSectionType } : x)),
                    )
                  }
                >
                  <SelectTrigger className="max-w-[160px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEQUENCE_SECTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="sm" onClick={() => move(i, -1)} disabled={i === 0}>
                  ↑
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => move(i, 1)}
                  disabled={i === sections.length - 1}
                >
                  ↓
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSections((prev) => prev.filter((_, n) => n !== i))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await save({
                data: {
                  id: arrangement.id,
                  arrangement: {
                    song_id: songId,
                    name: name.trim() || "Default",
                    song_key: songKey.trim() || null,
                    tempo_bpm: bpm.trim() ? Number(bpm) : null,
                    meter: meter.trim() || null,
                    length_seconds: length.trim() ? Math.round(Number(length) * 60) : null,
                    sequence: sections,
                    notes: arrangement.notes,
                    is_default: arrangement.is_default,
                  },
                },
              });
              toast.success("Arrangement saved");
              onSaved();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not save the arrangement");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save arrangement"}
        </Button>
      </div>
    </div>
  );
}
