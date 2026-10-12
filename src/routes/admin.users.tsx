import { createFileRoute } from "@tanstack/react-router";
import { RoleManager } from "@/components/admin/RoleManager";

export const Route = createFileRoute("/admin/users")({
  head: () => ({ meta: [{ title: "User Management · Admin" }] }),
  component: UsersPage,
});

function UsersPage() {
  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
        Access Control
      </div>
      <h1 className="mt-2 font-display text-4xl text-primary">User Management</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        See all portal users, invite new people by email, and grant admin or staff (leader) access.
      </p>
      <div className="mt-8">
        <RoleManager />
      </div>
    </div>
  );
}
