import { useState } from "react";
import { Calendar, Clock, MapPin, ExternalLink } from "lucide-react";
import { KIND_BADGE, type PublicCalItem } from "@/utils/public-calendar";
import { fmtTime, relativeDay } from "@/lib/app-data";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { EventRegistrationForm } from "@/components/EventRegistrationForm";

/** Tappable calendar rows; details open in a bottom sheet. */
export function EventList({ items }: { items: PublicCalItem[] }) {
  const [open, setOpen] = useState<PublicCalItem | null>(null);

  // Group by day for scannability.
  const groups = new Map<string, PublicCalItem[]>();
  for (const i of items) {
    const key = i.startsAt.toDateString();
    const arr = groups.get(key) ?? [];
    arr.push(i);
    groups.set(key, arr);
  }

  return (
    <>
      <div className="space-y-5">
        {Array.from(groups.entries()).map(([day, list]) => (
          <section key={day}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {relativeDay(list[0].startsAt)}
            </h3>
            <ul className="overflow-hidden rounded-2xl border border-border bg-card">
              {list.map((e) => {
                const badge = KIND_BADGE[e.kind];
                return (
                  <li key={e.id} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => setOpen(e)}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-accent/60"
                    >
                      <div className="w-14 shrink-0 pt-0.5 text-sm font-medium text-primary">
                        {e.allDay ? "All day" : fmtTime(e.startsAt)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-foreground">{e.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {e.location && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="h-3 w-3" /> {e.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <Drawer open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DrawerContent>
          {open && (
            <div className="max-h-[85vh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <DrawerHeader className="text-left">
                <span
                  className={`inline-block w-fit rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${KIND_BADGE[open.kind].className}`}
                >
                  {KIND_BADGE[open.kind].label}
                </span>
                <DrawerTitle className="font-display text-2xl text-primary">
                  {open.title}
                </DrawerTitle>
                <DrawerDescription className="sr-only">Event details</DrawerDescription>
              </DrawerHeader>
              <div className="space-y-2 px-4 text-sm">
                <div className="flex items-center gap-2 text-foreground">
                  <Calendar className="h-4 w-4 text-gold" />
                  {open.startsAt.toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </div>
                {!open.allDay && (
                  <div className="flex items-center gap-2 text-foreground">
                    <Clock className="h-4 w-4 text-gold" />
                    {fmtTime(open.startsAt)}
                    {open.endsAt ? ` – ${fmtTime(open.endsAt)}` : ""}
                  </div>
                )}
                {open.location && (
                  <div className="flex items-center gap-2 text-foreground">
                    <MapPin className="h-4 w-4 text-gold" /> {open.location}
                  </div>
                )}
                {open.description && (
                  <p className="pt-2 leading-relaxed text-muted-foreground">{open.description}</p>
                )}
              </div>
              {/* Built-in registration. Renders nothing for an event that has
                  none, so ordinary calendar entries are unchanged. Members
                  could previously only see details here, never register. */}
              {open.eventId && (
                <div className="px-4 pt-4">
                  <EventRegistrationForm eventId={open.eventId} />
                </div>
              )}
              {open.registrationUrl && (
                <div className="px-4 pt-4">
                  <Button asChild className="h-12 w-full text-base" variant="hero">
                    <a href={open.registrationUrl} target="_blank" rel="noopener noreferrer">
                      {open.registrationMode === "rsvp" ? "RSVP" : "Register"}
                      <ExternalLink className="ml-2 h-4 w-4" />
                    </a>
                  </Button>
                </div>
              )}
            </div>
          )}
        </DrawerContent>
      </Drawer>
    </>
  );
}
