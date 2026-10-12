import { createFileRoute, redirect } from "@tanstack/react-router";
import { legacyPortalTarget } from "@/lib/legacy-portal";

// /portal is retired. Every old link lands on the equivalent app screen with a
// permanent redirect; see src/lib/legacy-portal.ts for the mapping.
export const Route = createFileRoute("/portal")({
  beforeLoad: ({ location }) => {
    throw redirect({ href: legacyPortalTarget(location.pathname, location.hash), statusCode: 301 });
  },
  component: () => null,
});
