import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { listMyAnnouncements } from "@/utils/announcements.functions";
import { htmlToPreview } from "@/lib/push";

/** Unread announcements teaser on Home (everyone sees public ones). */
export function HomeInboxCard() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["app", "announcements", "list", user?.id ?? "anon"],
    queryFn: () => listMyAnnouncements(),
    staleTime: 60_000,
  });
  const unread = (q.data?.announcements ?? []).filter((a) => !a.read).slice(0, 3);
  if (unread.length === 0) return null;
  return (
    <section className="rounded-2xl border border-border bg-card">
      <Link
        to="/app/inbox"
        search={{}}
        className="flex items-center gap-2 px-4 pt-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold"
      >
        <Bell className="h-3.5 w-3.5" /> {user ? "Unread" : "Announcements"}
        <ChevronRight className="ml-auto h-4 w-4" />
      </Link>
      <ul>
        {unread.map((a) => (
          <li key={a.id} className="border-t border-border first:border-0">
            <Link
              to="/app/inbox"
              search={{ open: a.id }}
              className="block px-4 py-3 active:bg-accent/60"
            >
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" />
                <span className="truncate font-medium">{a.title}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                {htmlToPreview(a.body_html)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
