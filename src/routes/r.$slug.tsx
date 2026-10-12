import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createHash } from "crypto";

export const Route = createFileRoute("/r/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { data: code } = await supabaseAdmin
          .from("qr_codes")
          .select("id, target, is_archived")
          .eq("slug", params.slug)
          .maybeSingle();

        if (!code || code.is_archived) {
          return new Response("Not found", { status: 404 });
        }

        const parsedTarget = URL.canParse(code.target) ? new URL(code.target) : null;
        if (!parsedTarget || !["https:", "http:"].includes(parsedTarget.protocol)) {
          return new Response("Invalid redirect target", { status: 400 });
        }

        const ua = request.headers.get("user-agent") ?? "";
        const ref = request.headers.get("referer") ?? null;
        const ipRaw =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "";
        const ipHash = ipRaw ? createHash("sha256").update(ipRaw).digest("hex").slice(0, 32) : null;

        let device: string | null = null;
        let os: string | null = null;
        try {
          const { UAParser } = await import("ua-parser-js");
          const parsed = new UAParser(ua).getResult();
          device = parsed.device.type ?? "desktop";
          os = parsed.os.name ?? null;
        } catch {
          // ignore
        }

        // Fire-and-forget log; don't block redirect on insert failure.
        void supabaseAdmin.from("qr_scans").insert({
          qr_code_id: code.id,
          user_agent: ua.slice(0, 500),
          device_type: device,
          os,
          referrer: ref,
          ip_hash: ipHash,
        });

        return new Response(null, {
          status: 302,
          headers: { Location: parsedTarget.toString(), "Cache-Control": "no-store" },
        });
      },
    },
  },
  component: () => null,
});
