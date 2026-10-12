import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { legacyPortalTarget } from "@/lib/legacy-portal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Clock, ChevronRight, Play, MapPin } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { parseServiceTimes } from "@/lib/site-content";
import { appKeys, fetchCalendar, fetchSermons, fmtTime, relativeDay } from "@/lib/app-data";
import { InstallPrompt } from "@/components/app/InstallPrompt";
import { PullToRefresh } from "@/components/app/PullToRefresh";
import { SectionTitle, EmptyState } from "@/components/app/AppPage";
import { SermonList } from "@/components/app/SermonList";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useSignInHref } from "@/components/app/SignInGate";
import { KIND_BADGE } from "@/utils/public-calendar";
import { HomeInboxCard } from "@/components/app/HomeInboxCard";
import { HomeCheckinCard } from "@/components/app/HomeCheckinCard";

// Home: a feed. Service times, the latest sermon, this week's events, unread
// announcements, and a check-in card on service days. Logged-out visitors see
// the same public content plus a soft sign-in prompt.
export const Route = createFileRoute("/app/")({
  component: HomePage,
});

function HomePage() {
  const church = useChurchSettings();
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Old `/portal#section` deep links are 301'd to /app with the hash intact;
  // finish the hop to the matching screen here.
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    const target = legacyPortalTarget("/portal", hash);
    if (target !== "/app") void navigate({ href: target, replace: true });
  }, [navigate]);
  const signInHref = useSignInHref();
  const hidden = church.app.hiddenSections;
  const times = parseServiceTimes(church.serviceTimes);

  const calendar = useQuery({
    queryKey: appKeys.calendar(7),
    queryFn: () => fetchCalendar(7, 8),
    staleTime: 60_000,
  });
  const sermons = useQuery({
    queryKey: appKeys.sermons(1),
    queryFn: () => fetchSermons(1),
    staleTime: 60_000,
    enabled: !hidden.includes("sermons"),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["app"] });

  return (
    <PullToRefresh onRefresh={refresh}>
      <div className="space-y-4">
        {/* Service times */}
        <section className="rounded-2xl bg-[image:var(--gradient-hero)] p-5 text-primary-foreground">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Join us</div>
          <h1 className="mt-1 font-display text-2xl">{church.name}</h1>
          {times.length > 0 ? (
            <ul className="mt-3 space-y-1.5">
              {times.map((t) => (
                <li
                  key={t.label + t.time}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="inline-flex items-center gap-2 opacity-90">
                    <Clock className="h-4 w-4 text-gold" /> {t.label}
                  </span>
                  <span className="font-medium">{t.time}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm opacity-85">{church.tagline}</p>
          )}
          {church.address && (
            <div className="mt-3 flex items-start gap-2 text-xs opacity-80">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {church.address}
            </div>
          )}
        </section>

        {!loading && !user && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="min-w-0 text-sm">
              <div className="font-medium">Have an account?</div>
              <div className="text-muted-foreground">Sign in for giving, groups, and check-in.</div>
            </div>
            <Button asChild size="sm" className="h-10 shrink-0">
              <Link to="/login" search={{ redirect: signInHref }}>
                Sign in
              </Link>
            </Button>
          </div>
        )}

        {!hidden.includes("checkin") && <HomeCheckinCard />}
        {!hidden.includes("inbox") && <HomeInboxCard />}
        <InstallPrompt />

        {/* Latest sermon */}
        {!hidden.includes("sermons") && (
          <section>
            <SectionTitle
              action={
                <Link
                  to="/app/sermons"
                  className="inline-flex h-9 items-center gap-1 text-sm text-primary"
                >
                  All sermons <ChevronRight className="h-4 w-4" />
                </Link>
              }
            >
              Latest sermon
            </SectionTitle>
            {sermons.isPending ? (
              <Skeleton className="h-24 w-full rounded-2xl" />
            ) : sermons.data && sermons.data.length > 0 ? (
              <SermonList items={sermons.data} />
            ) : (
              <EmptyState
                icon={Play}
                title="No sermons yet"
                body="Recent messages will appear here."
              />
            )}
          </section>
        )}

        {/* This week */}
        {!hidden.includes("events") && (
          <section>
            <SectionTitle
              action={
                <Link
                  to="/app/events"
                  className="inline-flex h-9 items-center gap-1 text-sm text-primary"
                >
                  Full calendar <ChevronRight className="h-4 w-4" />
                </Link>
              }
            >
              This week
            </SectionTitle>
            {calendar.isPending ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
              </div>
            ) : calendar.data && calendar.data.length > 0 ? (
              <ul className="overflow-hidden rounded-2xl border border-border bg-card">
                {calendar.data.map((e) => (
                  <li key={e.id} className="border-b border-border last:border-0">
                    <Link
                      to="/app/events"
                      className="flex items-center gap-3 px-4 py-3 active:bg-accent/60"
                    >
                      <div className="w-16 shrink-0">
                        <div className="text-xs font-semibold uppercase text-gold">
                          {relativeDay(e.startsAt)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {e.allDay ? "All day" : fmtTime(e.startsAt)}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{e.title}</div>
                        <span
                          className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${KIND_BADGE[e.kind].className}`}
                        >
                          {KIND_BADGE[e.kind].label}
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={Calendar}
                title="Nothing this week"
                body="Check the full calendar for what's coming up."
              />
            )}
          </section>
        )}
      </div>
    </PullToRefresh>
  );
}
