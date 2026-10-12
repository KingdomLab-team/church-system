import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { seoLinks } from "@/lib/seo";
import { ShareMenu } from "@/components/site/ShareMenu";
import { buildProgramAnchorUrl } from "@/lib/share";
import { useHashHighlight } from "@/hooks/useHashHighlight";

export const Route = createFileRoute("/sunday-school")({
  head: () => ({
    meta: [
      { title: "Sunday School" },
      {
        name: "description",
        content: "Sunday School classes for every age and stage at our church.",
      },
      { property: "og:title", content: "Sunday School" },
      { property: "og:description", content: "Find a Sunday School class for your family." },
      ...seoLinks("/sunday-school").meta,
    ],
    links: seoLinks("/sunday-school").links,
  }),
  component: SundaySchoolPage,
});

interface ClassRow {
  id: string;
  title: string;
  audience: string | null;
  description: string | null;
  photo_url: string | null;
  leader_name: string | null;
  location: string | null;
  recurring_schedule: string | null;
  schedule_note: string | null;
  meets_starts_at: string | null;
}

function formatMeeting(c: ClassRow): string | null {
  if (c.recurring_schedule) return c.recurring_schedule;
  if (c.schedule_note) return c.schedule_note;
  if (c.meets_starts_at) {
    const d = new Date(c.meets_starts_at);
    return d.toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" });
  }
  return null;
}

function SundaySchoolPage() {
  const [items, setItems] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("programs")
      .select(
        "id,title,audience,description,photo_url,leader_name,location,recurring_schedule,schedule_note,meets_starts_at",
      )
      .eq("kind", "sunday_school")
      .eq("is_active", true)
      .order("display_order")
      .order("title");
    setItems((data as ClassRow[]) ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useScheduleRealtime({ onChange: () => void load() });

  useHashHighlight(!loading && items.length > 0);

  return (
    <PublicLayout>
      <PageHero pageKey="sunday-school" />

      <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            Sunday School information is being prepared. Check back soon.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((c) => {
              const when = formatMeeting(c);
              return (
                <article
                  key={c.id}
                  id={`program-${c.id}`}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {c.photo_url ? (
                    <img src={c.photo_url} alt={c.title} className="h-48 w-full object-cover" />
                  ) : (
                    <div className="h-48 w-full bg-gradient-to-br from-primary to-gold" />
                  )}
                  <div className="p-6">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-2xl text-primary">{c.title}</h3>
                      <ShareMenu
                        url={buildProgramAnchorUrl("sunday_school", c.id)}
                        title={c.title}
                        description={c.description ?? undefined}
                      />
                    </div>
                    {c.audience && (
                      <p className="mt-1 text-xs uppercase tracking-widest text-gold">
                        {c.audience}
                      </p>
                    )}
                    {c.description && (
                      <p className="mt-3 text-sm text-muted-foreground">{c.description}</p>
                    )}
                    <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                      {when && <div>🗓️ {when}</div>}
                      {c.location && <div>📍 {c.location}</div>}
                      {c.leader_name && <div>👤 Led by {c.leader_name}</div>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-16 rounded-2xl border border-border bg-card p-10 text-center md:p-16">
          <h2 className="font-display text-3xl text-primary">New to Sunday School?</h2>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
            Visitors are always welcome. Stop by the welcome table and we'll walk you to the right
            class.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Button asChild variant="hero" size="lg">
              <Link to="/visit">Plan a Visit</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to="/contact">Contact Us</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
