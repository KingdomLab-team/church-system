import { createFileRoute } from "@tanstack/react-router";
import { ProgramsManager } from "@/components/admin/ProgramsManager";

export const Route = createFileRoute("/admin/sunday-school")({
  head: () => ({ meta: [{ title: "Sunday School · Admin" }] }),
  component: () => (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <ProgramsManager kindFilter="sunday_school" />
    </div>
  ),
});
