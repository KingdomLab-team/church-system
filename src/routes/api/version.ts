import { createFileRoute } from "@tanstack/react-router";
import { versionStamp } from "@/lib/version";

/**
 * GET /api/version: which template release and commit this clone runs.
 * Public and secret-free so anyone maintaining several churches (or
 * `npm run update:check --url`) can see at a glance which are behind.
 */
export const Route = createFileRoute("/api/version")({
  server: {
    handlers: {
      GET: async () =>
        Response.json(versionStamp(), {
          headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
        }),
    },
  },
  component: () => null,
});
