import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar } from "lucide-react";
import { appKeys, fetchCalendar } from "@/lib/app-data";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { EventList } from "@/components/app/EventList";
import { PullToRefresh } from "@/components/app/PullToRefresh";

export const Route = createFileRoute("/app/events")({
  head: () => ({ meta: [{ title: "Events" }] }),
  component: EventsPage,
});

function EventsPage() {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: appKeys.calendar(180),
    queryFn: () => fetchCalendar(180, 80),
    staleTime: 60_000,
  });
  return (
    <AppPage title="Events" back="/app">
      <PullToRefresh
        onRefresh={() => queryClient.invalidateQueries({ queryKey: ["app", "calendar"] })}
      >
        {q.isPending ? (
          <ListSkeleton rows={5} height="h-16" />
        ) : q.data && q.data.length > 0 ? (
          <EventList items={q.data} />
        ) : (
          <EmptyState
            icon={Calendar}
            title="Nothing on the calendar yet"
            body="Services, events, and gatherings will show up here."
          />
        )}
      </PullToRefresh>
    </AppPage>
  );
}
