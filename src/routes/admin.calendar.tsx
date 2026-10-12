import { createFileRoute } from "@tanstack/react-router";
import { MasterCalendar } from "@/components/admin/MasterCalendar";

export const Route = createFileRoute("/admin/calendar")({
  head: () => ({ meta: [{ title: "Master Calendar · Admin" }] }),
  component: AdminCalendarPage,
});

function AdminCalendarPage() {
  return (
    <div className="p-6">
      <div className="mb-4">
        <h1 className="font-display text-2xl text-primary">Master Calendar</h1>
        <p className="text-sm text-muted-foreground">
          Everything scheduled across services, events, ministries, missions, Sunday School,
          volunteers, and facility reservations.
        </p>
      </div>
      <MasterCalendar />
    </div>
  );
}
