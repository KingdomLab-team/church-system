import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveChurchSettings } from "@/lib/church-settings";
import { renderIconPng } from "@/lib/app-icon-png";

// Built-in fallback app icons (`/app-icon/192`, `/app-icon/512?maskable=1`,
// `/app-icon/180`). Drawn from the church's brand color + initials so a church
// that has not uploaded an icon still gets a valid, installable manifest and a
// real apple-touch-icon. Uploaded icons (Admin → App) replace these URLs in the
// manifest; this route keeps working either way.
const SIZES = new Set([180, 192, 512]);

export const Route = createFileRoute("/app-icon/$size")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const size = Number(params.size);
        if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
        const maskable = new URL(request.url).searchParams.get("maskable") === "1";

        let raw: Record<string, string> = {};
        try {
          raw = await getPublicChurchSettings();
        } catch {
          raw = {};
        }
        const church = resolveChurchSettings(raw);
        const png = renderIconPng({
          size,
          background: church.app.themeColor,
          foreground: church.app.themeForeground,
          text: church.initials,
          maskable,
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
