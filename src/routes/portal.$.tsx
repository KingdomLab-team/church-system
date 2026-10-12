import { createFileRoute } from "@tanstack/react-router";

// Catches /portal/* so the parent route's permanent redirect applies to every
// old deep link (for example /portal/sermon-notes).
export const Route = createFileRoute("/portal/$")({
  component: () => null,
});
