import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveChurchSettings } from "@/lib/church-settings";
import { renderSplashPng } from "@/lib/app-icon-png";
import { parseSplashSpec } from "@/lib/ios-splash";

// iOS launch images, drawn on request (`/app-splash/1179x2556`).
//
// Generated from the church's own brand colours and initials — the same mark
// the app icon uses — rather than a folder of static PNGs checked into the
// repo. A church that changes its colour gets new launch images on the next
// page load, with nobody regenerating anything; a new iPhone is one line in
// `src/lib/ios-splash.ts`, not twenty new binaries.
//
// Only sizes this app itself asks for are served: the handler allocates
// width*height*4 bytes, so an unbounded size from the URL would be a way to
// exhaust memory from the open internet.
export const Route = createFileRoute("/app-splash/$spec")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const size = parseSplashSpec(params.spec);
        if (!size) return new Response("Not found", { status: 404 });

        let raw: Record<string, string> = {};
        try {
          raw = await getPublicChurchSettings();
        } catch {
          raw = {};
        }
        const church = resolveChurchSettings(raw);
        const png = renderSplashPng({
          width: size.width,
          height: size.height,
          background: church.app.backgroundColor,
          tile: church.app.themeColor,
          foreground: church.app.themeForeground,
          text: church.initials,
        });
        return new Response(png, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=86400",
          },
        });
      },
    },
  },
});
