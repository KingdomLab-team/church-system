import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, FileMusic, Trash2, Upload } from "lucide-react";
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
import { ATTACHMENT_KIND_LABELS, ATTACHMENT_KINDS, type AttachmentKind } from "@/lib/services";
import {
  deleteSongAttachment,
  recordSongAttachment,
  songFileUrls,
  songUploadPath,
} from "@/utils/services.functions";

/** 50 MB — a rehearsal track, not an album master. */
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Chord charts, lead sheets and rehearsal tracks for one song.
 *
 * These files are LICENSED MUSIC. They live in a private bucket and are never
 * public: every URL here is a short-lived signed link minted server-side after
 * the caller has been checked against this particular song.
 */
export function SongAttachments({
  songId,
  canEdit,
  onChanged,
}: {
  songId: string;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<AttachmentKind>("chord_chart");
  const [songKey, setSongKey] = useState("");
  const [uploading, setUploading] = useState(false);

  const getUrls = useServerFn(songFileUrls);
  const getUploadPath = useServerFn(songUploadPath);
  const record = useServerFn(recordSongAttachment);
  const remove = useServerFn(deleteSongAttachment);

  const q = useQuery({
    queryKey: ["song-files", songId],
    queryFn: () => getUrls({ data: { song_id: songId } }),
    // Signed links expire; refetch a little before they do.
    staleTime: 45 * 60_000,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["song-files", songId] });
    onChanged?.();
  };

  async function upload(file: File) {
    if (file.size > MAX_BYTES) {
      toast.error("That file is larger than 50 MB. Upload a smaller version.");
      return;
    }
    setUploading(true);
    try {
      const { path, token } = await getUploadPath({
        data: { song_id: songId, filename: file.name },
      });
      // Upload straight to storage with the one-shot token, so a large
      // rehearsal track never passes through a serverless function.
      const { supabase } = await import("@/integrations/supabase/client");
      const { error } = await supabase.storage
        .from("song-files")
        .uploadToSignedUrl(path, token, file);
      if (error) throw new Error(error.message);
      await record({
        data: {
          song_id: songId,
          arrangement_id: null,
          kind,
          title: file.name,
          storage_path: path,
          mime_type: file.type || null,
          size_bytes: file.size,
          song_key: songKey.trim() || null,
        },
      });
      toast.success("File uploaded");
      setSongKey("");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the file");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const files = q.data?.files ?? [];

  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
        Charts &amp; audio
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Stored privately and shared only with the people scheduled on a service that uses this song.
        A chart is stored per key — set the key below so the band gets the right one.
      </p>

      {q.isPending ? (
        <p className="mt-2 text-sm text-muted-foreground">Loading files…</p>
      ) : files.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <FileMusic className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="truncate text-sm">{f.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {ATTACHMENT_KIND_LABELS[f.kind as AttachmentKind] ?? f.kind}
                    {f.song_key ? ` · key of ${f.song_key}` : ""}
                    {f.size_bytes ? ` · ${Math.round(f.size_bytes / 1024)} KB` : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {f.url && (
                  <a href={f.url} target="_blank" rel="noreferrer">
                    <Button variant="outline" size="sm">
                      <Download className="mr-1 h-3.5 w-3.5" /> Open
                    </Button>
                  </a>
                )}
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!window.confirm(`Delete "${f.title}"?`)) return;
                      try {
                        await remove({ data: { id: f.id } });
                        refresh();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not delete");
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as AttachmentKind)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ATTACHMENT_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {ATTACHMENT_KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Key (for charts)</Label>
            <Input
              className="w-[120px]"
              value={songKey}
              onChange={(e) => setSongKey(e.target.value)}
              placeholder="G"
            />
          </div>
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
            <Upload className="mr-1 h-4 w-4" />
            {uploading ? "Uploading…" : "Upload a file"}
          </Button>
        </div>
      )}
    </div>
  );
}
