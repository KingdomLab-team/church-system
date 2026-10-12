import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatWhen } from "@/components/admin/ProgramsManager";
import { ProgramRegistrationButton } from "@/components/app/ProgramRegistrationButton";
import { MemberRoster } from "@/components/site/MemberRoster";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { ShareMenu } from "@/components/site/ShareMenu";
import { buildProgramAnchorUrl } from "@/lib/share";
import { useHashHighlight } from "@/hooks/useHashHighlight";

export const Route = createFileRoute("/missions")({
  head: () => ({
    meta: [
      { title: "Missions" },
      {
        name: "description",
        content: "Our local and global mission work — and how you can join us.",
      },
      { property: "og:title", content: "Missions" },
      { property: "og:description", content: "Local and global outreach from our community." },
      ...seoLinks("/missions").meta,
    ],
    links: seoLinks("/missions").links,
  }),
  component: MissionsPage,
});

interface Program {
  id: string;
  title: string;
  description: string | null;
  photo_url: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_ongoing: boolean;
  schedule_note: string | null;
  leader_name: string | null;
  location: string | null;
  recurring_schedule: string | null;
  cost_cents: number | null;
}

function MissionsPage() {
  const church = useChurchSettings();
  const [items, setItems] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("programs")
      .select(
        "id,title,description,photo_url,starts_on,ends_on,is_ongoing,schedule_note,leader_name,location,recurring_schedule,cost_cents",
      )
      .eq("kind", "mission")
      .eq("is_active", true)
      .order("display_order")
      .order("starts_on", { ascending: false, nullsFirst: false });
    setItems((data as Program[]) ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useScheduleRealtime({ onChange: () => void load() });

  useHashHighlight(!loading && items.length > 0);

  return (
    <PublicLayout>
      <PageHero pageKey="missions" />

      <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            Mission opportunities are being prepared. Check back soon.
          </div>
        ) : (
          <>
            <h2 className="sr-only">Mission Opportunities</h2>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {items.map((m) => (
                <article
                  key={m.id}
                  id={`program-${m.id}`}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {m.photo_url ? (
                    <img src={m.photo_url} alt={m.title} className="h-48 w-full object-cover" />
                  ) : (
                    <div className="h-48 w-full bg-gradient-to-br from-gold to-primary" />
                  )}
                  <div className="p-6">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-2xl text-primary">{m.title}</h3>
                      <ShareMenu
                        url={buildProgramAnchorUrl("mission", m.id)}
                        title={m.title}
                        description={m.description ?? undefined}
                      />
                    </div>
                    {formatWhen(m) && (
                      <p className="mt-1 text-xs uppercase tracking-widest text-gold">
                        {formatWhen(m)}
                      </p>
                    )}
                    {m.description && (
                      <p className="mt-3 text-sm text-muted-foreground">{m.description}</p>
                    )}
                    <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                      {m.location && <div>📍 {m.location}</div>}
                      {m.recurring_schedule && <div>🗓️ {m.recurring_schedule}</div>}
                      {m.leader_name && <div>👤 Led by {m.leader_name}</div>}
                      {m.cost_cents != null && m.cost_cents > 0 && (
                        <div>💲 ${(m.cost_cents / 100).toFixed(2)}</div>
                      )}
                    </div>
                    <div className="mt-4">
                      <ProgramRegistrationButton programId={m.id} />
                    </div>
                    <MemberRoster source="program" id={m.id} label="Who's going" />
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        <div className="mt-16 rounded-2xl bg-[image:var(--gradient-hero)] p-10 text-center text-primary-foreground md:p-16">
          <h2 className="font-display text-4xl">Join the next trip</h2>
          <p className="mx-auto mt-4 max-w-xl text-primary-foreground/85">
            Mission trip sign-ups are managed in {church.app.name}. Sign in or join the church
            family to register for upcoming opportunities.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Button asChild variant="hero" size="lg">
              <Link to="/app/serve">Open in the app</Link>
            </Button>
            <Button asChild variant="outlineLight" size="lg">
              <Link to="/contact">Ask a Question</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
