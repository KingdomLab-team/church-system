import { createFileRoute } from "@tanstack/react-router";
import { GroupsManager } from "@/components/admin/GroupsManager";

export const Route = createFileRoute("/admin/groups")({
  head: () => ({ meta: [{ title: "Groups · Admin" }] }),
  component: () => (
    <div className="p-6 md:p-10">
      <GroupsManager />
    </div>
  ),
});
