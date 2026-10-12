import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Calendar, Clock, MapPin, ArrowLeft } from "lucide-react";
import { PublicLayout } from "@/components/site/PublicLayout";
import { supabase } from "@/integrations/supabase/client";
import { ShareMenu } from "@/components/site/ShareMenu";
import { canonical, breadcrumbJsonLd } from "@/lib/seo";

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

export const Route = createFileRoute("/retreats/$retreatId")({
  component: RetreatDetailPage,
  head: ({ params }) => {
    const path = `/retreats/${params.retreatId}`;
    const url = canonical(path);
    return {
      meta: [
        { title: "Retreat" },
        { property: "og:url", content: url },
        { property: "og:type", content: "event" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Retreats", path: "/retreats" },
              { name: "Retreat", path },
            ]),
          ),
        },
      ],
    };
  },
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="font-display text-3xl text-primary">Retreat not found</h1>
        <p className="mt-3 text-muted-foreground">
          This retreat may have been removed or is no longer published.
        </p>
        <Link
          to="/retreats"
          className="mt-6 inline-block text-sm font-medium text-gold hover:underline"
        >
          ← Back to all retreats
        </Link>
      </div>
    </PublicLayout>
  ),
});

function RetreatDetailPage() {
  const { retreatId } = Route.useParams();
  const [r, setR] = useState<RetreatRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("events")
        .select(
          "id,title,description,location,starts_at,ends_at,all_day,registration_mode,registration_url,registration_deadline",
        )
        .eq("id", retreatId)
        .eq("event_type", "retreat")
        .eq("published", true)
        .maybeSingle();
      if (!active) return;
      if (!data) {
        setMissing(true);
        setLoading(false);
        return;
      }
      setR(data as RetreatRow);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [retreatId]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-3xl px-4 py-24 text-center text-sm text-muted-foreground">
          Loading…
        </div>
      </PublicLayout>
    );
  }
  if (missing || !r) throw notFound();

  const startsAt = new Date(r.starts_at);
  const endsAt = r.ends_at ? new Date(r.ends_at) : null;
  const sameDay = endsAt && endsAt.toDateString() === startsAt.toDateString();
  const dateLabel =
    endsAt && !sameDay
      ? `${startsAt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} – ${endsAt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`
      : startsAt.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        });
  const timeLabel = !r.all_day
    ? startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : null;
  const regLabel =
    r.registration_mode === "registration"
      ? "Register"
      : r.registration_mode === "rsvp"
        ? "RSVP"
        : null;
  const shareUrl = canonical(`/retreats/${r.id}`);
  const mapUrl = r.location
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.location)}`
    : null;

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-20">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            to="/retreats"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="mr-1 h-4 w-4" /> All retreats
          </Link>
          <ShareMenu
            url={shareUrl}
            title={r.title}
            description={r.description ?? undefined}
            showLabel
          />
        </div>

        <header>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Retreat</div>
          <h1 className="mt-3 font-display text-4xl text-primary md:text-5xl">{r.title}</h1>
          <div className="mt-5 flex flex-wrap gap-4 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-gold" />
              {dateLabel}
            </span>
            {timeLabel && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-gold" />
                {timeLabel}
              </span>
            )}
            {r.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-gold" />
                {mapUrl ? (
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {r.location}
                  </a>
                ) : (
                  r.location
                )}
              </span>
            )}
          </div>
        </header>

        {r.description && (
          <div className="mt-8 whitespace-pre-line text-base leading-relaxed text-foreground/90">
            {r.description}
          </div>
        )}

        {regLabel && (
          <div className="mt-10">
            {r.registration_url ? (
              <a
                href={r.registration_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                {regLabel}
              </a>
            ) : (
              <span className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground">
                {regLabel} — details coming soon
              </span>
            )}
            {r.registration_deadline && (
              <p className="mt-2 text-xs text-muted-foreground">
                Register by{" "}
                {new Date(r.registration_deadline).toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            )}
          </div>
        )}
      </article>
    </PublicLayout>
  );
}
