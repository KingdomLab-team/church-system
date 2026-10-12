import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, BookOpen, Play } from "lucide-react";
import type { AppSermon } from "@/lib/app-data";
import { fmtDateOnly } from "@/lib/app-data";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";

export function SermonCard({ sermon, onOpen }: { sermon: AppSermon; onOpen: () => void }) {
  const church = useChurchSettings();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left active:bg-accent/60"
    >
      <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-primary">
        <img
          src={`https://img.youtube.com/vi/${sermon.youtube_video_id}/mqdefault.jpg`}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <span className="absolute inset-0 flex items-center justify-center text-white/90">
          <Play className="h-6 w-6 drop-shadow" fill="currentColor" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        {sermon.series && (
          <div className="truncate text-[10px] font-semibold uppercase tracking-widest text-gold">
            {sermon.series}
          </div>
        )}
        <div className="line-clamp-2 font-medium text-foreground">
          {sermon.title || "Sunday Worship"}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {sermon.preached_on ? fmtDateOnly(sermon.preached_on) : ""}
          {sermon.speaker ? ` · ${sermon.speaker}` : ` · ${church.name}`}
        </div>
      </div>
    </button>
  );
}

/** Sermon rows; the player opens in a bottom sheet so people never leave the app. */
export function SermonList({ items, notesIds }: { items: AppSermon[]; notesIds?: Set<string> }) {
  const [open, setOpen] = useState<AppSermon | null>(null);
  return (
    <>
      <div className="space-y-3">
        {items.map((s) => (
          <SermonCard key={s.id} sermon={s} onOpen={() => setOpen(s)} />
        ))}
      </div>
      <Drawer open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DrawerContent>
          {open && (
            <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <div className="relative mx-4 mt-2 aspect-video overflow-hidden rounded-xl bg-primary">
                <iframe
                  src={`https://www.youtube.com/embed/${open.youtube_video_id}?playsinline=1`}
                  title={open.title || "Sermon"}
                  className="absolute inset-0 h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <DrawerHeader className="text-left">
                <DrawerTitle className="font-display text-xl text-primary">
                  {open.title || "Sunday Worship"}
                </DrawerTitle>
                <DrawerDescription>
                  {[
                    open.series,
                    open.speaker,
                    open.preached_on ? fmtDateOnly(open.preached_on) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DrawerDescription>
              </DrawerHeader>
              <div className="flex flex-wrap gap-2 px-4">
                {notesIds?.has(open.id) && (
                  <Button asChild variant="outline" className="h-11">
                    <Link to="/app/sermon-notes" search={{ sermon: open.id }}>
                      <BookOpen className="mr-2 h-4 w-4" /> Study notes
                    </Link>
                  </Button>
                )}
                {open.pdf_url && (
                  <Button asChild variant="outline" className="h-11">
                    <a href={open.pdf_url} target="_blank" rel="noreferrer">
                      <FileText className="mr-2 h-4 w-4" /> PDF
                    </a>
                  </Button>
                )}
              </div>
            </div>
          )}
        </DrawerContent>
      </Drawer>
    </>
  );
}
