import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import swSource from "@/sw/sw.js?raw";
import { BUILD_ID } from "@/lib/build-id";

// The service worker is served from a route (not public/) so the build id can
// be stamped into it. That is what makes the cache name change per deploy and
// lets installed apps pick up the "Update available" prompt.
export const Route = createFileRoute("/sw.js")({
  server: {
    handlers: {
      GET: async () => {
        const body = swSource.replaceAll("__SW_VERSION__", BUILD_ID);
        return new Response(body, {
          headers: {
            "Content-Type": "application/javascript; charset=utf-8",
            // Browsers re-check the worker script at most every 24h; no-cache
            // makes each check hit the server so a deploy is noticed promptly.
            "Cache-Control": "no-cache",
            "Service-Worker-Allowed": "/app",
          },
        });
      },
    },
  },
});
