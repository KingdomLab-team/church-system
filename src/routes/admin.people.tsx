import { createFileRoute } from "@tanstack/react-router";
import { PeopleManager } from "@/components/admin/PeopleManager";

export const Route = createFileRoute("/admin/people")({
  head: () => ({ meta: [{ title: "People · Admin" }] }),
  component: () => (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <PeopleManager />
    </div>
  ),
});
