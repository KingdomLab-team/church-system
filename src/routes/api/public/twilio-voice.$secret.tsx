import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizePhone } from "@/utils/phone";
import { validateTwilioSignature } from "@/utils/twilio-signature";

function escapeXml(s: string) {
  return s.replace(
    /[<>&'"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!,
  );
}

export const Route = createFileRoute("/api/public/twilio-voice/$secret")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { data: settings } = await supabaseAdmin
          .from("app_settings")
          .select("key, value")
          .in("key", [
            "twilio.public_webhook_secret",
            "twilio.voice_forward_to",
            "twilio.auth_token",
          ]);
        const cfg: Record<string, string> = {};
        for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
        if (
          !cfg["twilio.public_webhook_secret"] ||
          params.secret !== cfg["twilio.public_webhook_secret"]
        ) {
          return new Response("Unauthorized", { status: 401 });
        }

        // HMAC validate against Twilio's X-Twilio-Signature header (defense in depth).
        const authToken = cfg["twilio.auth_token"];
        if (authToken) {
          const sig = request.headers.get("x-twilio-signature");
          let allParams: Record<string, string> = {};
          try {
            const form = await request.formData();
            for (const [k, v] of form.entries()) allParams[k] = String(v);
          } catch {
            allParams = {};
          }
          if (!validateTwilioSignature(authToken, request.url, allParams, sig)) {
            return new Response("Invalid signature", { status: 401 });
          }
        }

        const forward = normalizePhone(cfg["twilio.voice_forward_to"]);
        const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>';
        const body = forward
          ? `<Response><Dial timeout="20" callerId="">${escapeXml(forward)}</Dial></Response>`
          : `<Response><Say>This number is not yet configured. Goodbye.</Say><Hangup/></Response>`;
        return new Response(xmlHeader + body, {
          status: 200,
          headers: { "Content-Type": "text/xml" },
        });
      },
    },
  },
});
