import { createFileRoute } from "@tanstack/react-router";
import { SermonsManager } from "@/components/admin/SermonsManager";

export const Route = createFileRoute("/admin/sermons")({
  head: () => ({ meta: [{ title: "Sermons · Admin" }] }),
  component: () => (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <SermonsManager />
    </div>
  ),
});
