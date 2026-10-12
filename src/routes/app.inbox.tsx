import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, CheckCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  listMyAnnouncements,
  markAnnouncementRead,
  markAllAnnouncementsRead,
  type AnnouncementRow,
} from "@/utils/announcements.functions";
import { htmlToPreview } from "@/lib/push";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { PullToRefresh } from "@/components/app/PullToRefresh";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

// Announcements inbox. Public announcements show for everyone; group- and
// role-targeted ones only for their audience (RLS decides). Read state syncs
// per person; opening an item marks it read and updates the badge.
export const Route = createFileRoute("/app/inbox")({
  head: () => ({ meta: [{ title: "Inbox" }] }),
  validateSearch: (s: Record<string, unknown>): { open?: string } => ({
    ...(typeof s.open === "string" ? { open: s.open } : {}),
  }),
  component: InboxPage,
});

type Item = AnnouncementRow & { read: boolean };

function InboxPage() {
  const { user } = useAuth();
  const { open: openId } = Route.useSearch();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<Item | null>(null);
  const key = ["app", "announcements", "list", user?.id ?? "anon"] as const;

  const q = useQuery({ queryKey: key, queryFn: () => listMyAnnouncements(), staleTime: 30_000 });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["app", "announcements"] });
  };
  const markRead = useMutation({
    mutationFn: (id: string) => markAnnouncementRead({ data: { announcement_id: id } }),
    onMutate: (id) => {
      queryClient.setQueryData<{ announcements: Item[] }>(key, (prev) =>
        prev
          ? {
              announcements: prev.announcements.map((a) =>
                a.id === id ? { ...a, read: true } : a,
              ),
            }
          : prev,
      );
    },
    onSettled: invalidate,
  });
  const markAll = useMutation({
    mutationFn: () => markAllAnnouncementsRead(),
    onMutate: () => {
      queryClient.setQueryData<{ announcements: Item[] }>(key, (prev) =>
        prev ? { announcements: prev.announcements.map((a) => ({ ...a, read: true })) } : prev,
      );
    },
    onSettled: invalidate,
  });

  const mutateRead = markRead.mutate;
  const openItem = (a: Item) => {
    setOpen(a);
    if (user && !a.read) mutateRead(a.id);
  };

  // `?open=<id>` (from a push notification tap or the Home card) opens that
  // announcement once the list has loaded.
  const handledOpenId = useRef<string | null>(null);
  useEffect(() => {
    if (!openId || !q.data || handledOpenId.current === openId) return;
    const hit = q.data.announcements.find((a) => a.id === openId);
    if (!hit) return;
    handledOpenId.current = openId;
    setOpen(hit);
    if (user && !hit.read) mutateRead(hit.id);
  }, [openId, q.data, user, mutateRead]);

  const items = q.data?.announcements ?? [];
  const unread = items.filter((a) => !a.read).length;

  return (
    <AppPage
      title="Inbox"
      back="/app"
      action={
        user && unread > 0 ? (
          <Button variant="ghost" size="sm" className="h-10" onClick={() => markAll.mutate()}>
            <CheckCheck className="mr-1 h-4 w-4" /> Read all
          </Button>
        ) : undefined
      }
    >
      <PullToRefresh onRefresh={invalidate}>
        {q.isPending ? (
          <ListSkeleton rows={4} height="h-20" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nothing here yet"
            body="Announcements from the church will show up here."
          />
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-border bg-card">
            {items.map((a) => (
              <li key={a.id} className="border-b border-border last:border-0">
                <button
                  type="button"
                  onClick={() => openItem(a)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-accent/60"
                >
                  <span
                    className={`mt-2 h-2 w-2 shrink-0 rounded-full ${a.read || !user ? "bg-transparent" : "bg-destructive"}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate ${a.read ? "text-foreground" : "font-semibold text-foreground"}`}
                    >
                      {a.title}
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {htmlToPreview(a.body_html)}
                    </p>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {new Date(a.publish_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PullToRefresh>

      <Drawer open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DrawerContent className="max-h-[92dvh]">
          {open && (
            <div className="flex min-h-0 flex-1 flex-col">
              <DrawerHeader className="text-left">
                <DrawerTitle className="font-display text-xl text-primary">
                  {open.title}
                </DrawerTitle>
                <DrawerDescription>
                  {new Date(open.publish_at).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </DrawerDescription>
              </DrawerHeader>
              <div
                className="prose prose-sm min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-foreground prose-headings:font-display prose-headings:text-primary prose-a:text-primary [&_a]:underline [&_h1]:text-xl [&_h2]:text-lg [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
                dangerouslySetInnerHTML={{ __html: open.body_html }}
              />
            </div>
          )}
        </DrawerContent>
      </Drawer>
    </AppPage>
  );
}
