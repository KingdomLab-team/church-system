import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { EventRegistrationForm } from "@/components/EventRegistrationForm";
import { useEffect, useState } from "react";
import { Calendar, Clock, MapPin, ArrowLeft } from "lucide-react";
import { PublicLayout } from "@/components/site/PublicLayout";
import { supabase } from "@/integrations/supabase/client";
import { ShareMenu } from "@/components/site/ShareMenu";
import { canonical, breadcrumbJsonLd } from "@/lib/seo";
import {
  expandOccurrences,
  type EventRow,
  type EventOverrideRow,
  type Occurrence,
} from "@/utils/events";

export const Route = createFileRoute("/events/$eventId")({
  component: EventDetailPage,
  head: ({ params }) => {
    const path = `/events/${params.eventId}`;
    const url = canonical(path);
    return {
      meta: [
        { title: "Event" },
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
              { name: "Events", path: "/events" },
              { name: "Event", path },
            ]),
          ),
        },
      ],
    };
  },
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="font-display text-3xl text-primary">Event not found</h1>
        <p className="mt-3 text-muted-foreground">
          This event may have been removed or is no longer published.
        </p>
        <Link
          to="/events"
          className="mt-6 inline-block text-sm font-medium text-gold hover:underline"
        >
          ← Back to all events
        </Link>
      </div>
    </PublicLayout>
  ),
});

function EventDetailPage() {
  const { eventId } = Route.useParams();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [next, setNext] = useState<Occurrence | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [{ data: ev }, { data: ovs }] = await Promise.all([
        supabase.from("events").select("*").eq("id", eventId).eq("published", true).maybeSingle(),
        supabase.from("event_overrides").select("*").eq("event_id", eventId),
      ]);
      if (!active) return;
      if (!ev) {
        setMissing(true);
        setLoading(false);
        return;
      }
      const row = ev as EventRow;
      setEvent(row);
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const to = new Date(from);
      to.setMonth(to.getMonth() + 12);
      const occs = expandOccurrences(row, (ovs ?? []) as EventOverrideRow[], from, to);
      setNext(occs[0] ?? null);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [eventId]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="mx-auto max-w-3xl px-4 py-24 text-center text-sm text-muted-foreground">
          Loading…
        </div>
      </PublicLayout>
    );
  }
  if (missing || !event) throw notFound();

  const startsAt = next?.startsAt ?? new Date(event.starts_at);
  const endsAt = next?.endsAt ?? (event.ends_at ? new Date(event.ends_at) : null);
  const allDay = !!event.all_day;
  const sameDay = endsAt && endsAt.toDateString() === startsAt.toDateString();
  const dateLabel = startsAt.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const timeLabel = allDay
    ? null
    : `${startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` +
      (endsAt && sameDay
        ? ` – ${endsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
        : "");
  const dateRange =
    endsAt && !sameDay
      ? `${dateLabel} – ${endsAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`
      : dateLabel;

  const regLabel =
    event.registration_mode === "registration"
      ? "Register"
      : event.registration_mode === "rsvp"
        ? "RSVP"
        : null;

  const shareUrl = canonical(`/events/${event.id}`);
  const mapUrl = event.location
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`
    : null;

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-20">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            to="/events"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="mr-1 h-4 w-4" /> All events
          </Link>
          <ShareMenu
            url={shareUrl}
            title={event.title}
            description={event.description ?? undefined}
            showLabel
          />
        </div>

        <header>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            {event.event_type === "retreat" ? "Retreat" : event.is_service ? "Worship" : "Event"}
          </div>
          <h1 className="mt-3 font-display text-4xl text-primary md:text-5xl">{event.title}</h1>
          <div className="mt-5 flex flex-wrap gap-4 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-gold" /> {dateRange}
            </span>
            {timeLabel && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-gold" /> {timeLabel}
              </span>
            )}
            {event.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-gold" />
                {mapUrl ? (
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {event.location}
                  </a>
                ) : (
                  event.location
                )}
              </span>
            )}
          </div>
        </header>

        {event.description && (
          <div className="mt-8 whitespace-pre-line text-base leading-relaxed text-foreground/90">
            {event.description}
          </div>
        )}

        {/* Registration that lives here. Falls back to the external link below
            for churches that still send people to Eventbrite. */}
        <div className="mt-10">
          <EventRegistrationForm eventId={event.id} />
        </div>

        {regLabel && (
          <div className="mt-10">
            {event.registration_url ? (
              <a
                href={event.registration_url}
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
            {event.registration_deadline && (
              <p className="mt-2 text-xs text-muted-foreground">
                Register by{" "}
                {new Date(event.registration_deadline).toLocaleDateString("en-US", {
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
