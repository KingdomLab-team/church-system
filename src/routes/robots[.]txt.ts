import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { SITE_URL } from "@/lib/seo";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveFeatures } from "@/lib/features";

// Served dynamically (not a static public/robots.txt) for two reasons:
//   1. The `Sitemap:` line uses SITE_URL (baked from church.config.domain at
//      provision time), so it is always correct per deploy — no hand-editing.
//   2. A CRM-only clone (features.website = false) has no public marketing site
//      to index, so we Disallow everything in that case.
//
// Private app areas are always disallowed; the same routes also carry a
// `noindex` meta (see NOINDEX in src/lib/seo.ts) as defense-in-depth.
const DISALLOW = [
  "/admin",
  "/app",
  "/portal",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/onboarding",
  "/unsubscribe",
  "/r/",
];

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        let websiteEnabled = true;
        try {
          websiteEnabled = resolveFeatures(await getPublicChurchSettings()).website;
        } catch {
          // Never block on a settings read — default to the public-site behavior.
          websiteEnabled = true;
        }

        const lines = websiteEnabled
          ? ["User-agent: *", "Allow: /", ...DISALLOW.map((p) => `Disallow: ${p}`)]
          : ["User-agent: *", "Disallow: /"];

        const body = [...lines, "", `Sitemap: ${SITE_URL}/sitemap.xml`, ""].join("\n");

        return new Response(body, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
