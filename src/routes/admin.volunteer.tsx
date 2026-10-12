import { createFileRoute } from "@tanstack/react-router";
import { VolunteerManager } from "@/components/admin/VolunteerManager";

export const Route = createFileRoute("/admin/volunteer")({
  head: () => ({ meta: [{ title: "Volunteer Slots · Admin" }] }),
  component: () => (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <VolunteerManager />
    </div>
  ),
});
