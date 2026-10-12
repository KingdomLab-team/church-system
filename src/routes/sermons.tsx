import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Input } from "@/components/ui/input";
import { useEffect, useState } from "react";
import { Search, Play, FileText, BookOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/sermons")({
  head: () => ({
    meta: [
      { title: "Sermons" },
      {
        name: "description",
        content:
          "Watch sermons from our church online — full archive searchable by topic, series, and date.",
      },
      { property: "og:title", content: "Sermon Archive" },
      { property: "og:description", content: "Browse our full library of sermons and teachings." },
      ...seoLinks("/sermons").meta,
    ],
    links: seoLinks("/sermons").links,
  }),
  component: SermonsPage,
});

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
}

function SermonsPage() {
  const church = useChurchSettings();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Sermon[]>([]);
  const [loading, setLoading] = useState(true);

  const [notesIds, setNotesIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("sermons")
        .select("id,youtube_video_id,title,series,speaker,preached_on,notes,pdf_url,is_featured")
        .eq("is_hidden", false)
        .order("is_featured", { ascending: false })
        .order("preached_on", { ascending: false, nullsFirst: false });
      setItems((data as Sermon[]) ?? []);
      const { data: notes } = await supabase
        .from("sermon_notes")
        .select("sermon_id")
        .eq("is_hidden", false)
        .eq("generation_status", "ready");
      setNotesIds(new Set((notes ?? []).map((n) => n.sermon_id)));
      setLoading(false);
    })();
  }, []);

  const filtered = items.filter((s) =>
    [s.title, s.series ?? "", s.speaker ?? ""].some((v) =>
      v.toLowerCase().includes(q.toLowerCase()),
    ),
  );

  return (
    <PublicLayout>
      <PageHero pageKey="sermons" />

      <section className="mx-auto max-w-7xl px-4 py-12 md:px-6">
        <div className="mx-auto mb-10 max-w-md relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search sermons"
            placeholder="Search by title, series, or speaker"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-10"
          />
        </div>

        {loading ? (
          <div className="py-20 text-center text-muted-foreground">Loading sermons…</div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((s) => (
              <article
                key={s.id}
                className="group overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-[var(--shadow-warm)]"
              >
                <div className="relative aspect-video bg-primary">
                  <iframe
                    src={`https://www.youtube.com/embed/${s.youtube_video_id}`}
                    title={s.title}
                    className="absolute inset-0 h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                  {s.is_featured && (
                    <span className="absolute left-2 top-2 rounded bg-gold px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-gold-foreground">
                      Featured
                    </span>
                  )}
                </div>
                <div className="p-5">
                  {s.series && (
                    <div className="text-xs font-semibold uppercase tracking-widest text-gold">
                      {s.series}
                    </div>
                  )}
                  <h3 className="mt-2 font-display text-xl text-primary">
                    {s.title || "Sunday Worship"}
                  </h3>
                  <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground">
                    <span>{s.speaker ?? church.name}</span>
                    {s.preached_on && (
                      <span className="text-xs">
                        {new Date(s.preached_on + "T00:00:00").toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  {notesIds.has(s.id) && (
                    <Link
                      to="/sermons/$sermonId/notes"
                      params={{ sermonId: s.id }}
                      className="mt-3 inline-flex items-center gap-1 text-xs text-gold hover:underline"
                    >
                      <BookOpen className="h-3 w-3" /> View study notes
                    </Link>
                  )}
                  {s.pdf_url && (
                    <a
                      href={s.pdf_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 ml-3 inline-flex items-center gap-1 text-xs text-gold hover:underline"
                    >
                      <FileText className="h-3 w-3" /> PDF
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {!loading && filtered.length === 0 && (
          <div className="py-20 text-center text-muted-foreground">
            {items.length === 0
              ? "Sermons will appear here once synced."
              : "No sermons matched your search."}
          </div>
        )}

        <p className="mt-12 text-center text-sm text-muted-foreground">
          <Play className="mr-1 inline h-3 w-3" />
          Sermons sync from our YouTube channel.
        </p>
      </section>
    </PublicLayout>
  );
}
