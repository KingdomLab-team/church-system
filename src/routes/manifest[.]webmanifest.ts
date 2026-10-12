import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveChurchSettings } from "@/lib/church-settings";
import { resolveFeatures } from "@/lib/features";
import { buildManifest } from "@/lib/app-manifest";

// Served dynamically (like robots.txt / sitemap.xml) because the manifest is
// built from church settings: the app name, icons, and theme color are all
// admin-uploaded at runtime, so a static public/manifest file could never be
// right per church without a redeploy. A church with `features.app` off gets
// a 404 so browsers never offer to install a disabled app.
export const Route = createFileRoute("/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async () => {
        let raw: Record<string, string> = {};
        try {
          raw = await getPublicChurchSettings();
        } catch {
          raw = {};
        }
        const church = resolveChurchSettings(raw);
        const features = resolveFeatures(raw);
        const manifest = buildManifest({ app: church.app, appEnabled: features.app });
        if (!manifest) {
          return new Response("Not found", {
            status: 404,
            headers: { "Cache-Control": "no-store" },
          });
        }
        return new Response(JSON.stringify(manifest), {
          headers: {
            "Content-Type": "application/manifest+json",
            // Short: an icon upload or rename should show up on the next install.
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
