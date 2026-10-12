import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { appKeys, fetchSermons } from "@/lib/app-data";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { SermonList } from "@/components/app/SermonList";
import { PullToRefresh } from "@/components/app/PullToRefresh";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/app/sermons")({
  head: () => ({ meta: [{ title: "Sermons" }] }),
  component: SermonsPage,
});

function SermonsPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const sermons = useQuery({
    queryKey: appKeys.sermons(100),
    queryFn: () => fetchSermons(100),
    staleTime: 60_000,
  });
  const notes = useQuery({
    queryKey: ["app", "sermon-notes-ids"],
    queryFn: async () => {
      const { data } = await supabase
        .from("sermon_notes")
        .select("sermon_id")
        .eq("is_hidden", false)
        .eq("generation_status", "ready");
      return new Set((data ?? []).map((n) => n.sermon_id));
    },
    staleTime: 5 * 60_000,
  });

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = sermons.data ?? [];
    if (!term) return list;
    return list.filter((s) =>
      [s.title, s.series ?? "", s.speaker ?? ""].some((v) => v.toLowerCase().includes(term)),
    );
  }, [q, sermons.data]);

  return (
    <AppPage title="Sermons" back="/app">
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search sermons"
          placeholder="Search by title, series, or speaker"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 rounded-xl pl-10 text-base"
        />
      </div>
      <PullToRefresh
        onRefresh={() => queryClient.invalidateQueries({ queryKey: ["app", "sermons"] })}
      >
        {sermons.isPending ? (
          <ListSkeleton rows={6} height="h-[5.5rem]" />
        ) : filtered.length > 0 ? (
          <SermonList items={filtered} notesIds={notes.data} />
        ) : (
          <EmptyState
            icon={Play}
            title={q ? "No matches" : "No sermons yet"}
            body={q ? "Try a different search." : "Sermons sync from the church's YouTube channel."}
          />
        )}
      </PullToRefresh>
    </AppPage>
  );
}
