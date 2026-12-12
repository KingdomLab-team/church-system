import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizePhone } from "@/utils/phone";
import { validateTwilioSignature, webhookSecretMatches } from "@/utils/twilio-signature";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";

function twiml(body = "") {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
    status: 200,
    headers: { "Content-Type": "text/xml" },
  });
}

function reply(message: string) {
  // Escape any XML-significant characters in the auto-reply.
  const safe = message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return twiml(`<Message>${safe}</Message>`);
}

export const Route = createFileRoute("/api/public/twilio-sms/$secret")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { data: settings } = await supabaseAdmin
          .from("app_settings")
          .select("key, value")
          .in("key", ["twilio.public_webhook_secret", "twilio.from_number", "twilio.auth_token"]);
        const cfg: Record<string, string> = {};
        for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
        const expected = cfg["twilio.public_webhook_secret"];
        if (!webhookSecretMatches(params.secret, expected ?? "")) {
          return new Response("Unauthorized", { status: 401 });
        }

        const form = await request.formData();
        // HMAC validate against Twilio's X-Twilio-Signature header (defense in depth).
        const authToken = cfg["twilio.auth_token"];
        if (authToken) {
          const sig = request.headers.get("x-twilio-signature");
          const allParams: Record<string, string> = {};
          for (const [k, v] of form.entries()) allParams[k] = String(v);
          if (!validateTwilioSignature(authToken, request.url, allParams, sig)) {
            return new Response("Invalid signature", { status: 401 });
          }
        }

        const fromRaw = String(form.get("From") ?? "");
        const toRaw = String(form.get("To") ?? "");
        const body = String(form.get("Body") ?? "").slice(0, 1600);
        const messageSid = String(form.get("MessageSid") ?? "") || null;

        const fromPhone = normalizePhone(fromRaw);
        const toPhone = normalizePhone(toRaw);
        if (!fromPhone) return twiml();

        // Auto-link contact / profile by phone
        let contact_id: string | null = null;
        let profile_id: string | null = null;
        let to_name: string | null = null;

        const { data: contact } = await supabaseAdmin
          .from("contacts")
          .select("id, first_name, last_name")
          .eq("phone", fromPhone)
          .maybeSingle();
        if (contact) {
          contact_id = contact.id;
          to_name = [contact.first_name, contact.last_name].filter(Boolean).join(" ") || null;
        }
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name")
          .eq("phone", fromPhone)
          .maybeSingle();
        if (profile) {
          profile_id = profile.id;
          if (!to_name)
            to_name = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || null;
        }

        // Handle STOP / HELP / START keywords (A2P 10DLC compliance).
        const upper = body.trim().toUpperCase();
        const isStop = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(upper);
        const isStart = ["START", "UNSTOP", "YES"].includes(upper);
        const isHelp = ["HELP", "INFO"].includes(upper);

        if (isStop) {
          if (contact_id) {
            await supabaseAdmin
              .from("contacts")
              .update({ opted_out_sms: true })
              .eq("id", contact_id);
          }
          if (profile_id) {
            await supabaseAdmin.from("communication_preferences").upsert(
              {
                user_id: profile_id,
                sms_all: false,
                sms_prayer_requests: false,
                sms_program_updates: false,
              },
              { onConflict: "user_id" },
            );
            await supabaseAdmin
              .from("profiles")
              .update({ sms_consent_at: null, sms_consent_source: null, sms_consent_text: null })
              .eq("id", profile_id);
          }
        } else if (isStart) {
          if (contact_id) {
            await supabaseAdmin
              .from("contacts")
              .update({ opted_out_sms: false })
              .eq("id", contact_id);
          }
        }

        await supabaseAdmin.from("sms_messages").insert({
          direction: "inbound",
          to_phone: toPhone,
          from_phone: fromPhone,
          to_name,
          body,
          status: "sent",
          twilio_sid: messageSid,
          contact_id,
          profile_id,
        });

        if (contact_id) {
          await supabaseAdmin.from("contact_activity").insert({
            contact_id,
            activity_type: "sms_received",
            description: body.length > 160 ? body.slice(0, 157) + "…" : body,
          });
        }

        // Send required carrier-compliant auto-replies for STOP / HELP, using
        // the church's configured name/phone/email.
        const { data: cfgRows } = await supabaseAdmin
          .from("app_settings")
          .select("key, value")
          .in("key", ["church.name", "church.phone", "church.email"]);
        const churchCfg = Object.fromEntries((cfgRows ?? []).map((r) => [r.key, r.value ?? ""]));
        const churchName = churchCfg["church.name"] || DEFAULT_CHURCH_NAME;
        const contactBits = [
          churchCfg["church.phone"] ? `call ${churchCfg["church.phone"]}` : "",
          churchCfg["church.email"] ? `email ${churchCfg["church.email"]}` : "",
        ]
          .filter(Boolean)
          .join(" or ");

        if (isStop) {
          return reply(
            `You have been unsubscribed from ${churchName} text messages and will not receive any more messages. Reply START to opt back in.`,
          );
        }
        if (isHelp) {
          return reply(
            `${churchName}: For help${contactBits ? ` ${contactBits}` : ""}. Msg & data rates may apply. Reply STOP to unsubscribe.`,
          );
        }

        return twiml();
      },
    },
  },
});
