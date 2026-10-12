import { createFileRoute } from "@tanstack/react-router";
import { ServiceAttendanceCard } from "@/components/admin/ServiceAttendanceCard";

export const Route = createFileRoute("/admin/attendance")({
  head: () => ({ meta: [{ title: "Attendance · Admin" }] }),
  component: AttendancePage,
});

function AttendancePage() {
  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Attendance</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        The Sunday headcount. Children&apos;s check-in already counts the children; this counts
        everybody else, so the trend on Reports is the whole church rather than the nursery.
      </p>
      <div className="mt-8">
        <ServiceAttendanceCard />
      </div>
    </div>
  );
}
