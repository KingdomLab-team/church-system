import { createFileRoute } from "@tanstack/react-router";
import { FacilitiesManager } from "@/components/admin/FacilitiesManager";

export const Route = createFileRoute("/admin/facilities")({
  head: () => ({ meta: [{ title: "Facilities · Admin" }] }),
  component: () => (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <FacilitiesManager />
    </div>
  ),
});
