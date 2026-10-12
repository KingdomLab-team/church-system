import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/households")({
  head: () => ({ meta: [{ title: "Households · Admin" }] }),
  component: () => <Outlet />,
});
