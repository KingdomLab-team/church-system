import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Calendar, MapPin, Clock } from "lucide-react";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { supabase } from "@/integrations/supabase/client";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { seoLinks, canonical } from "@/lib/seo";
import { ShareMenu } from "@/components/site/ShareMenu";

export const Route = createFileRoute("/retreats")({
  head: () => ({
    meta: [
      { title: "Retreats" },
      {
        name: "description",
        content: "Upcoming and past retreats at our church — time away to rest, grow, and connect.",
      },
      { property: "og:title", content: "Retreats" },
      { property: "og:description", content: "Time away to rest, grow, and connect." },
      ...seoLinks("/retreats").meta,
    ],
    links: seoLinks("/retreats").links,
  }),
  component: RetreatsPage,
});

interface RetreatRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean | null;
  registration_mode: "none" | "rsvp" | "registration" | null;
  registration_url: string | null;
  registration_deadline: string | null;
}

function formatDateRange(
  startsAt: Date,
  endsAt: Date | null,
  allDay: boolean,
): { dateLabel: string; timeLabel: string | null } {
  const sameDay = endsAt && endsAt.toDateString() === startsAt.toDateString();
  if (endsAt && !sameDay) {
    const sameYear = startsAt.getFullYear() === endsAt.getFullYear();
    const startStr = startsAt.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    });
    const endStr = endsAt.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return { dateLabel: `${startStr} – ${endStr}`, timeLabel: null };
  }
  const dateLabel = startsAt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timeLabel = allDay
    ? null
    : startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return { dateLabel, timeLabel };
}

function RetreatsPage() {
  const [items, setItems] = useState<RetreatRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("events")
      .select(
        "id,title,description,location,starts_at,ends_at,all_day,registration_mode,registration_url,registration_deadline",
      )
      .eq("event_type", "retreat")
      .eq("published", true)
      .order("starts_at", { ascending: true });
    setItems((data as RetreatRow[]) ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useScheduleRealtime({ onChange: () => void load() });

  const now = Date.now();
  const upcoming: RetreatRow[] = [];
  const past: RetreatRow[] = [];
  for (const r of items) {
    const end = (r.ends_at ? new Date(r.ends_at) : new Date(r.starts_at)).getTime();
    if (end >= now) upcoming.push(r);
    else past.push(r);
  }
  past.reverse();
  const pastCapped = past.slice(0, 12);

  return (
    <PublicLayout>
      <PageHero pageKey="retreats" />

      <section className="mx-auto max-w-4xl px-4 py-16 md:px-6">
        {loading ? (
          <p className="text-center text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center">
            <Calendar className="mx-auto h-10 w-10 text-gold" />
            <h2 className="mt-4 font-display text-2xl text-primary">
              No retreats currently scheduled
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
              We're planning the next one — check back soon.
            </p>
            <Link
              to="/events"
              className="mt-6 inline-block text-sm font-medium text-gold hover:underline"
            >
              See all upcoming events →
            </Link>
          </div>
        ) : (
          <div className="space-y-12">
            {upcoming.length > 0 && (
              <div>
                <h2 className="font-display text-2xl text-primary">Upcoming</h2>
                <div className="mt-5 space-y-5">
                  {upcoming.map((r) => (
                    <RetreatCard key={r.id} r={r} />
                  ))}
                </div>
              </div>
            )}

            {pastCapped.length > 0 && (
              <div>
                <h2 className="font-display text-2xl text-primary">Past retreats</h2>
                <div className="mt-5 space-y-5 opacity-90">
                  {pastCapped.map((r) => (
                    <RetreatCard key={r.id} r={r} muted />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}

function RetreatCard({ r, muted }: { r: RetreatRow; muted?: boolean }) {
  const startsAt = new Date(r.starts_at);
  const endsAt = r.ends_at ? new Date(r.ends_at) : null;
  const { dateLabel, timeLabel } = formatDateRange(startsAt, endsAt, !!r.all_day);
  const month = startsAt.toLocaleString("en-US", { month: "short" });
  const day = startsAt.getDate();
  const regLabel =
    r.registration_mode === "registration"
      ? "Register"
      : r.registration_mode === "rsvp"
        ? "RSVP"
        : null;
  const deadlineStr = r.registration_deadline
    ? new Date(r.registration_deadline).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <article
      className={`flex flex-col gap-5 rounded-xl border border-border bg-card p-6 transition-shadow hover:shadow-[var(--shadow-warm)] md:flex-row md:items-center ${muted ? "opacity-80" : ""}`}
    >
      <div className="flex flex-col items-center justify-center rounded-lg bg-primary px-5 py-4 text-primary-foreground md:w-28">
        <div className="text-xs uppercase tracking-widest text-gold">{month}</div>
        <div className="font-display text-3xl">{day}</div>
      </div>
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-purple-700 dark:text-purple-400">
            Retreat
          </span>
          <Link
            to="/retreats/$retreatId"
            params={{ retreatId: r.id }}
            className="font-display text-2xl text-primary hover:underline"
          >
            {r.title}
          </Link>
          <div className="ml-auto">
            <ShareMenu
              url={canonical(`/retreats/${r.id}`)}
              title={r.title}
              description={r.description ?? undefined}
            />
          </div>
        </div>
        {r.description && <p className="mt-1 text-sm text-muted-foreground">{r.description}</p>}
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-gold" />
            {dateLabel}
          </span>
          {timeLabel && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-gold" />
              {timeLabel}
            </span>
          )}
          {r.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-gold" />
              {r.location}
            </span>
          )}
          {deadlineStr && (
            <span className="inline-flex items-center gap-1.5">Register by {deadlineStr}</span>
          )}
        </div>
        {regLabel && r.registration_url && (
          <div className="mt-3">
            <a
              href={r.registration_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              {regLabel}
            </a>
          </div>
        )}
      </div>
    </article>
  );
}
