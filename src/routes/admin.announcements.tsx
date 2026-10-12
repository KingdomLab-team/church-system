import { createFileRoute } from "@tanstack/react-router";
import { AnnouncementsManager } from "@/components/admin/AnnouncementsManager";

export const Route = createFileRoute("/admin/announcements")({
  head: () => ({ meta: [{ title: "Announcements · Admin" }] }),
  component: () => (
    <div className="p-6 md:p-10">
      <AnnouncementsManager />
    </div>
  ),
});
