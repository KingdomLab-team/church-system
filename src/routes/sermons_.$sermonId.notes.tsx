import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PublicLayout } from "@/components/site/PublicLayout";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";
import { SermonNotesView } from "@/components/sermons/SermonNotesView";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download } from "lucide-react";
import { downloadNotesPdf } from "@/lib/sermon-notes-pdf";
import { useAuth } from "@/hooks/useAuth";
import { canonical, breadcrumbJsonLd } from "@/lib/seo";

export const Route = createFileRoute("/sermons_/$sermonId/notes")({
  head: ({ params }) => {
    const path = `/sermons/${params.sermonId}/notes`;
    return {
      meta: [{ title: "Sermon Notes" }, { property: "og:url", content: canonical(path) }],
      links: [{ rel: "canonical", href: canonical(path) }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Sermons", path: "/sermons" },
              { name: "Sermon notes", path },
            ]),
          ),
        },
      ],
    };
  },
  component: SermonNotesPage,
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-3xl p-12 text-center">
        <h1 className="font-display text-3xl text-primary">Notes not found</h1>
        <p className="mt-3 text-muted-foreground">These sermon notes aren't available.</p>
        <Link to="/sermons" className="mt-6 inline-block text-gold hover:underline">
          ← Back to sermons
        </Link>
      </div>
    </PublicLayout>
  ),
  errorComponent: ({ error }) => (
    <PublicLayout>
      <div className="mx-auto max-w-3xl p-12 text-center">
        <h1 className="font-display text-3xl text-primary">Something went wrong</h1>
        <p className="mt-3 text-muted-foreground">
          {error instanceof Error ? error.message : "Please try again."}
        </p>
      </div>
    </PublicLayout>
  ),
});

interface NotesData {
  sermon: {
    id: string;
    title: string;
    speaker: string | null;
    series: string | null;
    preached_on: string | null;
    youtube_video_id: string;
  };
  notes: { notes_markdown: string | null };
}

function SermonNotesPage() {
  const { sermonId } = Route.useParams();
  const { user } = useAuth();
  const [data, setData] = useState<NotesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data: s } = await supabase
        .from("sermons")
        .select("id,title,speaker,series,preached_on,youtube_video_id")
        .eq("id", sermonId)
        .eq("is_hidden", false)
        .maybeSingle();
      if (!s) {
        setMissing(true);
        setLoading(false);
        return;
      }
      const { data: n } = await supabase
        .from("sermon_notes")
        .select("notes_markdown")
        .eq("sermon_id", sermonId)
        .eq("is_hidden", false)
        .eq("generation_status", "ready")
        .maybeSingle();
      if (!n) {
        setMissing(true);
        setLoading(false);
        return;
      }
      setData({ sermon: s, notes: n });
      setLoading(false);
    })();
  }, [sermonId]);

  if (loading)
    return (
      <PublicLayout>
        <div className="p-12 text-center text-muted-foreground">Loading…</div>
      </PublicLayout>
    );
  if (missing || !data) throw notFound();

  const meta = [
    data.sermon.speaker,
    data.sermon.series,
    data.sermon.preached_on && new Date(data.sermon.preached_on + "T00:00:00").toLocaleDateString(),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-12 md:px-6">
        <Link
          to="/sermons"
          className="inline-flex items-center gap-1 text-sm text-gold hover:underline"
        >
          <ArrowLeft className="h-3 w-3" /> Back to sermons
        </Link>
        <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl text-primary md:text-4xl">
              {data.sermon.title || "Sermon Notes"}
            </h1>
            {meta && <p className="mt-1 text-sm text-muted-foreground">{meta}</p>}
          </div>
          {user && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadNotesPdf(
                  `${data.sermon.title || "sermon-notes"}.pdf`,
                  data.sermon.title || "Sermon Notes",
                  meta,
                  data.notes.notes_markdown ?? "",
                )
              }
            >
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          )}
        </div>
        <div className="mt-8 rounded-xl border border-border bg-card p-6 md:p-8">
          <SermonNotesView markdown={data.notes.notes_markdown ?? ""} />
        </div>
        {!user && (
          <p className="mt-4 text-center text-xs text-muted-foreground">
            <Link to="/login" className="text-gold hover:underline">
              Sign in
            </Link>{" "}
            to download these notes as a PDF.
          </p>
        )}
      </article>
    </PublicLayout>
  );
}
