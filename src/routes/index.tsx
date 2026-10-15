import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/site/PublicLayout";
import sanctuary from "@/assets/sanctuary-hero.jpg";
import { Calendar, Heart, Users, BookOpen, Music, Shirt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { EventRow, EventOverrideRow } from "@/utils/events";
import {
  buildPublicCalendarItems,
  KIND_BADGE,
  type PublicCalItem,
  type PublicProgramRow,
  type PublicVolunteerRow,
} from "@/utils/public-calendar";
import { getLatestVideoId } from "@/utils/youtube.functions";
import { FacebookFeed } from "@/components/site/FacebookFeed";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { HeroBackground } from "@/components/site/HeroBackground";
import { DEFAULT_HERO_SENTINEL } from "@/lib/hero-images";
import { parseServiceTimes } from "@/lib/site-content";

import { seoLinks } from "@/lib/seo";
import { useChurchSettings, useTemplate } from "@/hooks/useChurchSettings";
import { ShareMenu } from "@/components/site/ShareMenu";
import { entityIdFromPublicCalId, shareUrlForCalItem } from "@/lib/share";

export const Route = createFileRoute("/")({
  // Title/description/OG + Church JSON-LD come from the root route, which loads
  // the church's configured identity at runtime. Here we only add the canonical.
  head: () => {
    const seo = seoLinks("/");
    return { meta: [...seo.meta], links: seo.links };
  },
  component: HomePage,
});

function HomePage() {
  const church = useChurchSettings();
  const t = useTemplate();
  const [latestVideoId, setLatestVideoId] = useState<string | null>(null);
  const [occurrences, setOccurrences] = useState<PublicCalItem[]>([]);

  // Editable homepage copy + section toggles (Admin → Settings → Homepage),
  // resolved with generic defaults in the root loader — SSR-correct, no
  // client settings query (app_settings has no anonymous read policy).
  const { homeHero, homeSections, homePillars, homeServices, homeCta, hero } = church.content;

  const heroImages = useMemo(
    () => hero.images.map((url) => (url === DEFAULT_HERO_SENTINEL ? sanctuary : url)),
    [hero.images],
  );

  // "Sunday School · 9:00 AM" lines → structured label/time pairs for the
  // hero strip, schedule card, and CTA tiles. Times always come from the
  // church's own `church.service_times` setting — never hardcoded.
  const serviceTimes = useMemo(() => parseServiceTimes(church.serviceTimes), [church.serviceTimes]);

  const loadCalendar = useCallback(async () => {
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
    to.setMonth(to.getMonth() + 3);
    const args = {
      events: (e ?? []) as EventRow[],
      eventOverrides: (o ?? []) as EventOverrideRow[],
      programs: (progs ?? []) as PublicProgramRow[],
      opportunities: (opps ?? []) as PublicVolunteerRow[],
      from,
      to,
    };
    let items = buildPublicCalendarItems({ ...args, excludeRoutineServices: true });
    if (items.length === 0) {
      items = buildPublicCalendarItems({ ...args, excludeRoutineServices: false });
    }
    setOccurrences(items.slice(0, 4));
  }, []);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  // Only ask YouTube for the latest upload when a channel is configured —
  // there is deliberately no fallback channel (a fresh install must never
  // embed some other church's livestream).
  const channelId = church.youtubeChannel;
  useEffect(() => {
    if (!channelId) return;
    void getLatestVideoId({ data: { channelId } })
      .then((r) => setLatestVideoId(r.videoId))
      .catch(() => {});
  }, [channelId]);

  useScheduleRealtime({ onChange: () => void loadCalendar() });

  const embedUrl = useMemo(() => {
    // Priority: admin-pinned featured video → latest from channel feed →
    // channel uploads playlist → nothing (section hidden).
    const extract = (raw: string) => {
      const urlMatch = raw.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
      return urlMatch ? urlMatch[1] : (raw.match(/[A-Za-z0-9_-]{11}/)?.[0] ?? "");
    };
    if (church.youtubeFeaturedVideoId) {
      const clean = extract(church.youtubeFeaturedVideoId);
      if (clean) return `https://www.youtube.com/embed/${clean}`;
    }
    if (latestVideoId) return `https://www.youtube.com/embed/${latestVideoId}`;
    if (channelId && channelId.startsWith("UC")) {
      return `https://www.youtube.com/embed/videoseries?list=UU${channelId.slice(2)}`;
    }
    return null;
  }, [church.youtubeFeaturedVideoId, latestVideoId, channelId]);

  const showLivestream = homeSections.livestream && embedUrl !== null;
  const showFacebook = homeSections.facebook && Boolean(church.social.facebook);

  const pillarIcons = [BookOpen, Users, Heart];
  const serviceIcons = [Music, Shirt];

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <HeroBackground
            images={heroImages}
            intervalMs={hero.intervalMs}
            alt={`${church.name} sanctuary`}
          />
          <div className="absolute inset-0 bg-gradient-to-br from-primary/85 via-primary/75 to-primary/60" />
        </div>
        <div className="mx-auto max-w-7xl px-4 py-28 md:px-6 md:py-40">
          <div className="max-w-2xl text-primary-foreground">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs uppercase tracking-[0.2em] text-gold">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" />
              {church.location}
            </div>
            <h1 className="font-display text-5xl leading-tight md:text-7xl">
              <span className="sr-only">Welcome to {church.name} — </span>
              {t(homeHero.titleLine1)}
              <span className="block text-gold">{t(homeHero.titleLine2)}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-primary-foreground/85">
              {t(homeHero.subtitle)}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="hero" size="lg">
                <Link to="/visit">Plan Your Visit</Link>
              </Button>
              <Button asChild variant="outlineLight" size="lg">
                <Link to="/sermons">Watch a Sermon</Link>
              </Button>
            </div>

            {serviceTimes.length > 0 && (
              <div className="mt-12 grid gap-6 border-t border-gold/20 pt-8 sm:grid-cols-3">
                {serviceTimes.slice(0, 3).map((s) => (
                  <div key={`${s.label}-${s.time}`}>
                    <div className="text-xs uppercase tracking-widest text-gold">
                      {s.time ? s.label : "Join Us"}
                    </div>
                    <div className="mt-1 font-display text-2xl">{s.time || s.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pillars */}
      {homeSections.pillars && (
        <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
          <div className="mb-12 max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
              {t(homePillars.eyebrow)}
            </div>
            <h2 className="mt-3 font-display text-4xl text-primary md:text-5xl">
              {t(homePillars.heading)}
            </h2>
            <p className="mt-4 text-muted-foreground">{t(homePillars.subtitle)}</p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {homePillars.items.map((p, i) => {
              const Icon = pillarIcons[i % pillarIcons.length];
              return (
                <div
                  key={p.title}
                  className="group rounded-xl border border-border bg-card p-8 shadow-sm transition-all hover:-translate-y-1 hover:shadow-[var(--shadow-warm)]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gold/15 text-gold transition-colors group-hover:bg-gold group-hover:text-gold-foreground">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-6 font-display text-2xl text-primary">{t(p.title)}</h3>
                  <p className="mt-3 text-sm text-muted-foreground">{t(p.body)}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Our Services */}
      {homeSections.services && (
        <section className="bg-accent/30 py-20">
          <div className="mx-auto max-w-7xl px-4 md:px-6">
            <div className="grid gap-10 md:grid-cols-2 md:items-center">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
                  {t(homeServices.eyebrow)}
                </div>
                <h2 className="mt-3 font-display text-4xl text-primary md:text-5xl">
                  {t(homeServices.heading)}
                </h2>
                <p className="mt-4 text-muted-foreground">{t(homeServices.body)}</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {homeServices.features.map((f, i) => {
                    const Icon = serviceIcons[i % serviceIcons.length];
                    return (
                      <div key={f.title} className="flex items-start gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold/15 text-gold">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="font-semibold text-primary">{t(f.title)}</div>
                          <p className="text-sm text-muted-foreground">{t(f.body)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-8">
                  <Button asChild variant="hero">
                    <Link to="/visit">Plan Your Visit</Link>
                  </Button>
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-warm)]">
                <h3 className="font-display text-xl text-primary">Weekly Schedule</h3>
                {serviceTimes.length > 0 ? (
                  <ul className="mt-4 space-y-3 text-sm">
                    {serviceTimes.map((s) => (
                      <li key={`${s.label}-${s.time}`} className="flex justify-between gap-4">
                        <span>{s.label}</span>
                        {s.time && <span className="font-semibold text-primary">{s.time}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Service times are being finalized — contact us for this week's schedule.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Featured sermon / livestream */}
      {showLivestream && (
        <section className="py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 md:grid-cols-2 md:px-6 md:items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
                Watch With Us
              </div>
              <h2 className="mt-3 font-display text-4xl text-primary md:text-5xl">
                This Week's Livestream
              </h2>
              <p className="mt-4 text-muted-foreground">
                Can't make it in person? Catch the latest livestream right here, or browse the full
                archive of services.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {church.social.youtube && (
                  <Button asChild>
                    <a href={church.social.youtube} target="_blank" rel="noreferrer">
                      All Livestreams
                    </a>
                  </Button>
                )}
                <Button asChild variant="outline">
                  <Link to="/sermons">Sermon Archive</Link>
                </Button>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-border bg-primary shadow-[var(--shadow-elevated)]">
              <div className="aspect-video w-full bg-primary/95">
                <iframe
                  className="h-full w-full"
                  src={embedUrl ?? undefined}
                  title={`${church.shortName} livestream`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Events preview */}
      {homeSections.events && (
        <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
          <div className="mb-10 flex items-end justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
                What's Coming Up
              </div>
              <h2 className="mt-3 font-display text-4xl text-primary md:text-5xl">
                Upcoming Events
              </h2>
            </div>
            <Button asChild variant="ghost">
              <Link to="/events">View all →</Link>
            </Button>
          </div>
          {occurrences.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
              <p className="text-muted-foreground">
                No special events on the calendar right now — check back soon. In the meantime, we'd
                love to see you at one of our weekly services.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-3">
              {occurrences.map((e) => {
                const dateStr = e.startsAt.toLocaleString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                });
                const entityId = entityIdFromPublicCalId(e.id);
                const shareUrl = shareUrlForCalItem(e.kind, entityId);
                return (
                  <article
                    key={e.id}
                    className="rounded-xl border border-border bg-card p-6 transition-shadow hover:shadow-[var(--shadow-warm)]"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold">
                      <Calendar className="h-3.5 w-3.5" />
                      {dateStr}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${KIND_BADGE[e.kind].className}`}
                      >
                        {KIND_BADGE[e.kind].label}
                      </span>
                      <div className="ml-auto">
                        <ShareMenu
                          url={shareUrl}
                          title={e.title}
                          description={e.description ?? undefined}
                        />
                      </div>
                    </div>
                    <h3 className="mt-3 font-display text-xl text-primary">{e.title}</h3>
                    {e.description && (
                      <p className="mt-2 text-sm text-muted-foreground line-clamp-3">
                        {e.description}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showFacebook && <FacebookFeed />}

      {homeSections.cta && (
        <section className="mx-auto max-w-7xl px-4 pb-20 md:px-6">
          <div className="relative overflow-hidden rounded-2xl bg-[image:var(--gradient-hero)] px-8 py-16 text-center text-primary-foreground shadow-[var(--shadow-elevated)] md:px-16 md:py-24">
            {/* Decorative texture / glow */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.18]"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 20% 20%, oklch(0.78 0.13 78 / 0.55), transparent 45%), radial-gradient(circle at 80% 80%, oklch(0.78 0.13 78 / 0.35), transparent 50%)",
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.08]"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(45deg, oklch(1 0 0) 0 1px, transparent 1px 14px)",
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full blur-3xl"
              style={{ background: "oklch(0.78 0.13 78 / 0.35)" }}
            />

            <div className="relative">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs uppercase tracking-[0.25em] text-gold">
                <Heart className="h-3.5 w-3.5" />
                You're Invited
              </div>
              <h2 className="font-display text-4xl text-primary-foreground md:text-6xl">
                {t(homeCta.title)}
                <span className="block text-gold">{t(homeCta.titleAccent)}</span>
              </h2>
              <p className="mx-auto mt-5 max-w-2xl text-base text-primary-foreground/85 md:text-lg">
                {t(homeCta.body)}
              </p>

              <div className="mx-auto mt-8 grid max-w-md gap-3 text-sm text-primary-foreground/80 sm:grid-cols-3 sm:gap-4">
                {serviceTimes.slice(0, 2).map((s) => (
                  <div
                    key={`${s.label}-${s.time}`}
                    className="rounded-lg border border-gold/30 bg-background/95 px-3 py-2 shadow-sm"
                  >
                    <div className="text-[10px] uppercase tracking-widest text-gold">
                      {s.time ? s.label : "Join Us"}
                    </div>
                    <div className="mt-0.5 font-display text-lg text-primary">
                      {s.time || s.label}
                    </div>
                  </div>
                ))}
                <div className="rounded-lg border border-gold/30 bg-background/95 px-3 py-2 shadow-sm">
                  <div className="text-[10px] uppercase tracking-widest text-gold">Where</div>
                  <div className="mt-0.5 font-display text-lg text-primary">{church.location}</div>
                </div>
              </div>

              <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
                <Button asChild variant="hero" size="lg">
                  <Link to="/visit">Plan Your Visit</Link>
                </Button>
                <Button asChild variant="outlineLight" size="lg">
                  <Link to="/contact">Ask a Question</Link>
                </Button>
              </div>
              <p className="mt-6 text-xs uppercase tracking-[0.25em] text-gold/90">
                Come as you are · A seat is saved for you
              </p>
            </div>
          </div>
        </section>
      )}
    </PublicLayout>
  );
}
