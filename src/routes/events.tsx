import { createFileRoute, Link } from "@tanstack/react-router";
import { useCampus } from "@/hooks/useCampus";
import { CampusPicker } from "@/components/site/CampusPicker";
import { seoLinks, SITE_URL } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Calendar, MapPin, Clock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { EventRow, EventOverrideRow } from "@/utils/events";
import {
  buildPublicCalendarItems,
  KIND_BADGE,
  type PublicCalItem,
  type PublicProgramRow,
  type PublicVolunteerRow,
} from "@/utils/public-calendar";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { ShareMenu } from "@/components/site/ShareMenu";
import { entityIdFromPublicCalId, shareUrlForCalItem } from "@/lib/share";

export const Route = createFileRoute("/events")({
  head: () => ({
    meta: [
      { title: "Events" },
      { name: "description", content: "Upcoming events, services, and gatherings at our church." },
      { property: "og:title", content: "Events" },
      { property: "og:description", content: "See what's happening this season." },
      ...seoLinks("/events").meta,
    ],
    links: seoLinks("/events").links,
  }),
  component: EventsPage,
});

function EventsPage() {
  const church = useChurchSettings();
  const [allItems, setItems] = useState<PublicCalItem[]>([]);
  const campusCtx = useCampus();
  // Identity when multi-site is off; church-wide items always come through.
  const items = campusCtx.filter(allItems);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const [{ data: e }, { data: o }, { data: progs }, { data: opps }] = await Promise.all([
      supabase.from("events").select("*").eq("published", true),
      supabase.from("event_overrides").select("*"),
      supabase
        .from("programs")
        .select(
          "id,title,description,location,kind,meets_starts_at,meets_duration_minutes,meets_recurrence,meets_recurrence_until,meets_recurrence_count",
        )
        .eq("is_active", true),
      supabase
        .from("volunteer_opportunities")
        .select("id,title,description,location,starts_at,ends_at")
        .eq("is_active", true)
        .gte("starts_at", nowIso),
    ]);
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setMonth(to.getMonth() + 6);
    const merged = buildPublicCalendarItems({
      events: (e ?? []) as EventRow[],
      eventOverrides: (o ?? []) as EventOverrideRow[],
      programs: (progs ?? []) as PublicProgramRow[],
      opportunities: (opps ?? []) as PublicVolunteerRow[],
      from,
      to,
    }).slice(0, 60);
    setItems(merged);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useScheduleRealtime({ onChange: () => void refresh() });

  const eventJsonLd =
    items.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: items.slice(0, 20).map((e, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Event",
              name: e.title,
              startDate: e.startsAt.toISOString(),
              ...(e.endsAt ? { endDate: e.endsAt.toISOString() } : {}),
              ...(e.location ? { location: { "@type": "Place", name: e.location } } : {}),
              ...(e.description ? { description: e.description } : {}),
              eventStatus: "https://schema.org/EventScheduled",
              eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              organizer: { "@type": "Organization", name: church.name, url: SITE_URL },
            },
          })),
        }
      : null;

  return (
    <PublicLayout>
      {eventJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
        />
      )}
      <PageHero pageKey="events" />

      <section className="mx-auto max-w-4xl px-4 py-16 md:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          {/* Renders nothing unless the church has more than one campus. */}
          <CampusPicker className="w-full sm:w-[220px]" />
          <Link to="/retreats" className="ml-auto text-gold hover:underline">
            Looking for retreats? See all retreats →
          </Link>
        </div>
        {loading ? (
          <p className="text-center text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center">
            <Calendar className="mx-auto h-10 w-10 text-gold" />
            <h2 className="mt-4 font-display text-2xl text-primary">
              Nothing on the calendar right now
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
              We update this page regularly — please check back soon.
            </p>
          </div>
        ) : (
          <>
            <h2 className="sr-only">Upcoming Events</h2>
            <div className="space-y-5">
              {items.map((e) => {
                const d = e.startsAt;
                const month = d.toLocaleString("en-US", { month: "short" });
                const day = d.getDate();
                const isRetreat = e.kind === "retreat";
                const sameDay = e.endsAt && e.endsAt.toDateString() === d.toDateString();
                const dateRange =
                  isRetreat && e.endsAt && !sameDay
                    ? `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} – ${e.endsAt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`
                    : null;
                const time =
                  !isRetreat || !e.allDay
                    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
                    : null;
                const badge = KIND_BADGE[e.kind];
                const regLabel =
                  e.registrationMode === "registration"
                    ? "Register"
                    : e.registrationMode === "rsvp"
                      ? "RSVP"
                      : null;
                const deadlineStr = e.registrationDeadline
                  ? new Date(e.registrationDeadline).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })
                  : null;
                const entityId = entityIdFromPublicCalId(e.id);
                const shareUrl = shareUrlForCalItem(e.kind, entityId);
                const isLinkable =
                  e.kind === "service" || e.kind === "event" || e.kind === "retreat";
                return (
                  <article
                    key={e.id}
                    id={`item-${e.id}`}
                    className="flex flex-col gap-5 rounded-xl border border-border bg-card p-6 transition-shadow hover:shadow-[var(--shadow-warm)] md:flex-row md:items-center"
                  >
                    <div className="flex flex-col items-center justify-center rounded-lg bg-primary px-5 py-4 text-primary-foreground md:w-28">
                      <div className="text-xs uppercase tracking-widest text-gold">{month}</div>
                      <div className="font-display text-3xl">{day}</div>
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {isLinkable ? (
                          <Link
                            to={e.kind === "retreat" ? "/retreats/$retreatId" : "/events/$eventId"}
                            params={
                              e.kind === "retreat" ? { retreatId: entityId } : { eventId: entityId }
                            }
                            className="font-display text-2xl text-primary hover:underline"
                          >
                            {e.title}
                          </Link>
                        ) : (
                          <h3 className="font-display text-2xl text-primary">{e.title}</h3>
                        )}
                        <div className="ml-auto">
                          <ShareMenu
                            url={shareUrl}
                            title={e.title}
                            description={e.description ?? undefined}
                          />
                        </div>
                      </div>
                      {e.description && (
                        <p className="mt-1 text-sm text-muted-foreground">{e.description}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                        {dateRange ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-gold" />
                            {dateRange}
                          </span>
                        ) : (
                          <>
                            {time && (
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-gold" />
                                {time}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-gold" />
                              {d.getFullYear()}
                            </span>
                          </>
                        )}
                        {e.location && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-gold" />
                            {e.location}
                          </span>
                        )}
                        {deadlineStr && (
                          <span className="inline-flex items-center gap-1.5">By {deadlineStr}</span>
                        )}
                      </div>
                      {regLabel && (
                        <div className="mt-3">
                          {e.registrationUrl ? (
                            <a
                              href={e.registrationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
                            >
                              {regLabel}
                            </a>
                          ) : (
                            <span className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground">
                              {regLabel} — details coming soon
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </PublicLayout>
  );
}
