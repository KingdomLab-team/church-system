import { useQuery } from "@tanstack/react-query";
import { Download, Music } from "lucide-react";
import {
  ATTACHMENT_KIND_LABELS,
  formatDuration,
  layOutPlan,
  PLAN_ITEM_TYPE_LABELS,
  type AttachmentKind,
  type PlanItemType,
} from "@/lib/services";
import { getServicePlan, songFileUrls } from "@/utils/services.functions";

/**
 * The order of service for a plan a person is scheduled on, with the set list,
 * the key each song is in, and the rehearsal media they are allowed to open.
 *
 * Everything here is gated twice: RLS only returns a plan to someone assigned
 * to it, and the files come back as short-lived signed URLs minted after the
 * server has checked this person against that specific song.
 */
export function PlanSetList({ planId }: { planId: string }) {
  const q = useQuery({
    queryKey: ["app", "plan", planId],
    queryFn: () => getServicePlan({ data: { id: planId } }),
    staleTime: 60_000,
  });

  if (q.isPending) {
    return <p className="mt-3 text-sm text-muted-foreground">Loading the plan…</p>;
  }
  if (q.isError || !q.data) {
    return (
      <p className="mt-3 text-sm text-destructive">
        {q.error instanceof Error ? q.error.message : "Could not load this plan."}
      </p>
    );
  }

  const { plan, items, arrangements, songs } = q.data;
  const startsAt = plan.starts_at ? new Date(plan.starts_at) : null;
  const laidOut = layOutPlan(
    items.map((i) => ({
      ...i,
      id: i.id,
      sort_order: i.sort_order,
      duration_seconds: i.duration_seconds,
    })),
    startsAt,
  );

  const songByArrangement = new Map<
    string,
    { songId: string; title: string; key: string | null }
  >();
  const songTitles = new Map(songs.map((s) => [s.id, s.title]));
  for (const a of arrangements) {
    songByArrangement.set(a.id, {
      songId: a.song_id,
      title: songTitles.get(a.song_id) ?? "Song",
      key: a.song_key,
    });
  }

  const setList = laidOut.items
    .map((t) => t.item)
    .filter((i) => i.item_type === "song" && i.arrangement_id)
    .map((i) => ({ item: i, song: songByArrangement.get(i.arrangement_id!) }))
    .filter((x): x is { item: (typeof items)[number]; song: NonNullable<typeof x.song> } =>
      Boolean(x.song),
    );

  return (
    <div className="mt-3 rounded-lg border border-border bg-background p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          Order of service
        </h3>
        <span className="text-xs text-muted-foreground">
          {formatDuration(laidOut.totalSeconds)}
        </span>
      </div>

      <ol className="mt-2 space-y-1">
        {laidOut.items.map((t) => {
          const song = t.item.arrangement_id
            ? songByArrangement.get(t.item.arrangement_id)
            : undefined;
          return (
            <li key={t.item.id} className="flex gap-2 text-sm">
              <span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground">
                {t.startsAt
                  ? t.startsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
                  : formatDuration(t.offsetSeconds)}
              </span>
              <span className="min-w-0">
                <span>{t.item.title}</span>
                <span className="ml-1.5 text-xs text-muted-foreground">
                  {PLAN_ITEM_TYPE_LABELS[t.item.item_type as PlanItemType] ?? t.item.item_type}
                  {(t.item.song_key || song?.key) && ` · key of ${t.item.song_key ?? song?.key}`}
                </span>
                {t.item.public_notes && (
                  <span className="block text-xs text-muted-foreground">{t.item.public_notes}</span>
                )}
                {/* Private notes only arrive from the server for staff and team
                    leaders; for everyone else the field comes back null. */}
                {t.item.private_notes && (
                  <span className="block text-xs text-amber-700 dark:text-amber-300">
                    Team note: {t.item.private_notes}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {setList.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
            Songs &amp; rehearsal media
          </h3>
          <ul className="mt-2 space-y-2">
            {setList.map(({ item, song }) => (
              <li key={item.id} className="rounded-md border border-border p-2">
                <div className="flex items-center gap-1.5 text-sm">
                  <Music className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-medium">{song.title}</span>
                  {(item.song_key || song.key) && (
                    <span className="text-xs text-muted-foreground">
                      key of {item.song_key ?? song.key}
                    </span>
                  )}
                </div>
                <SongFiles songId={song.songId} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SongFiles({ songId }: { songId: string }) {
  const q = useQuery({
    queryKey: ["app", "song-files", songId],
    queryFn: () => songFileUrls({ data: { song_id: songId } }),
    // Signed links last an hour; refetch a little before they expire.
    staleTime: 45 * 60_000,
    retry: false,
  });

  if (q.isPending) return <p className="mt-1 text-xs text-muted-foreground">Loading files…</p>;
  // A refusal here is not an error worth shouting about — it just means this
  // song has nothing shared with this person.
  if (q.isError) return null;

  const files = q.data?.files ?? [];
  if (files.length === 0) {
    return <p className="mt-1 text-xs text-muted-foreground">No charts or tracks yet.</p>;
  }

  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {files.map((f) => (
        <li key={f.id}>
          {f.url ? (
            <a
              href={f.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary/40 hover:bg-primary/5"
            >
              <Download className="h-3 w-3" />
              {ATTACHMENT_KIND_LABELS[f.kind as AttachmentKind] ?? f.kind}
              {f.song_key ? ` (${f.song_key})` : ""}
            </a>
          ) : (
            <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
              {f.title} — unavailable
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
