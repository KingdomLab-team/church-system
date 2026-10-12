import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { SermonNotesView } from "@/components/sermons/SermonNotesView";
import { downloadNotesPdf } from "@/lib/sermon-notes-pdf";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

// Sermon notes library (replaces /portal/sermon-notes). `?sermon=<id>` opens
// that sermon's notes directly, which is how the Sermons screen links in.
export const Route = createFileRoute("/app/sermon-notes")({
  head: () => ({ meta: [{ title: "Sermon notes" }] }),
  validateSearch: (s: Record<string, unknown>): { sermon?: string } => ({
    ...(typeof s.sermon === "string" ? { sermon: s.sermon } : {}),
  }),
  component: SermonNotesPage,
});

interface Row {
  sermon_id: string;
  notes_markdown: string;
  theme: string | null;
  sermons: {
    id: string;
    title: string;
    speaker: string | null;
    series: string | null;
    preached_on: string | null;
    youtube_video_id: string;
  } | null;
}

async function fetchNotes(): Promise<Row[]> {
  const { data } = await supabase
    .from("sermon_notes")
    .select(
      "sermon_id, notes_markdown, theme, sermons!inner(id,title,speaker,series,preached_on,youtube_video_id,is_hidden)",
    )
    .eq("generation_status", "ready")
    .eq("is_hidden", false);
  const rows = ((data ?? []) as unknown as Row[]).filter(
    (r) => r.sermons && !(r.sermons as unknown as { is_hidden?: boolean }).is_hidden,
  );
  rows.sort((a, b) => (b.sermons?.preached_on ?? "").localeCompare(a.sermons?.preached_on ?? ""));
  return rows;
}

function metaFor(r: Row) {
  return [
    r.sermons?.speaker,
    r.sermons?.series,
    r.sermons?.preached_on && new Date(r.sermons.preached_on + "T00:00:00").toLocaleDateString(),
  ]
    .filter(Boolean)
    .join(" · ");
}

function SermonNotesPage() {
  const { sermon } = Route.useSearch();
  const [q, setQ] = useState("");
  const [viewing, setViewing] = useState<Row | null>(null);
  const notes = useQuery({
    queryKey: ["app", "sermon-notes"],
    queryFn: fetchNotes,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (sermon && notes.data) {
      const hit = notes.data.find((r) => r.sermon_id === sermon);
      if (hit) setViewing(hit);
    }
  }, [sermon, notes.data]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const rows = notes.data ?? [];
    if (!term) return rows;
    return rows.filter((r) =>
      `${r.sermons?.title ?? ""} ${r.sermons?.speaker ?? ""} ${r.sermons?.series ?? ""} ${r.theme ?? ""} ${r.notes_markdown}`
        .toLowerCase()
        .includes(term),
    );
  }, [q, notes.data]);

  function download(r: Row) {
    downloadNotesPdf(
      `${r.sermons?.title || "sermon-notes"}.pdf`,
      r.sermons?.title || "Sermon Notes",
      metaFor(r),
      r.notes_markdown,
    );
  }

  return (
    <AppPage title="Sermon notes" back="/app/sermons">
      <SignInGate message="Study notes are available to people with an account.">
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search sermon notes"
            placeholder="Search title, speaker, theme, content"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-12 rounded-xl pl-10 text-base"
          />
        </div>
        {notes.isPending ? (
          <ListSkeleton rows={5} height="h-20" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title={q ? "No matches" : "No study notes yet"}
            body={
              q ? "Try a different search." : "Notes appear here once the church publishes them."
            }
          />
        ) : (
          <ul className="space-y-3">
            {filtered.map((r) => (
              <li key={r.sermon_id}>
                <button
                  type="button"
                  onClick={() => setViewing(r)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left active:bg-accent/60"
                >
                  {r.sermons && (
                    <img
                      src={`https://i.ytimg.com/vi/${r.sermons.youtube_video_id}/mqdefault.jpg`}
                      alt=""
                      loading="lazy"
                      className="h-14 w-24 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 font-medium text-foreground">
                      {r.sermons?.title || "(untitled)"}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{metaFor(r)}</div>
                    {r.theme && (
                      <div className="truncate text-xs italic text-muted-foreground">{r.theme}</div>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}

        <Drawer open={!!viewing} onOpenChange={(v) => !v && setViewing(null)}>
          <DrawerContent className="max-h-[92dvh]">
            {viewing && (
              <div className="flex min-h-0 flex-1 flex-col">
                <DrawerHeader className="text-left">
                  <DrawerTitle className="font-display text-xl text-primary">
                    {viewing.sermons?.title || "Sermon notes"}
                  </DrawerTitle>
                  <DrawerDescription>{metaFor(viewing)}</DrawerDescription>
                </DrawerHeader>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 [-webkit-overflow-scrolling:touch]">
                  <SermonNotesView markdown={viewing.notes_markdown} />
                </div>
                <div className="border-t border-border p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                  <Button
                    className="h-12 w-full"
                    variant="outline"
                    onClick={() => download(viewing)}
                  >
                    <Download className="mr-2 h-4 w-4" /> Download PDF
                  </Button>
                </div>
              </div>
            )}
          </DrawerContent>
        </Drawer>
      </SignInGate>
    </AppPage>
  );
}
