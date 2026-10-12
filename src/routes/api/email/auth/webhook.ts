import * as React from "react";
import { render } from "@react-email/components";
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { SignupEmail } from "@/lib/email-templates/signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";
import { verifyStandardWebhook } from "@/utils/standard-webhooks.server";
import { churchConfig } from "@/config/church.config";

// Supabase "Send Email Hook" handler. Verifies the Standard Webhooks signature
// (secret from SUPABASE_AUTH_HOOK_SECRET), renders the matching React Email
// template, and enqueues it for delivery via Resend (see ../queue/process).

const EMAIL_SUBJECTS: Record<string, string> = {
  signup: "Confirm your email",
  invite: "You've been invited",
  magiclink: "Your login link",
  recovery: "Reset your password",
  email_change: "Confirm your new email",
  reauthentication: "Your verification code",
};

const EMAIL_TEMPLATES: Record<string, React.ComponentType<any>> = {
  signup: SignupEmail,
  invite: InviteEmail,
  magiclink: MagicLinkEmail,
  recovery: RecoveryEmail,
  email_change: EmailChangeEmail,
  reauthentication: ReauthenticationEmail,
};

// Build-time fallbacks only. The church's real name and address live in
// `app_settings` (written by /onboarding or the setup runbook) and are read per
// request below, so a fresh install never mails out the template placeholders.
const FALLBACK_SITE_NAME = churchConfig.shortName;
const FALLBACK_SITE_URL =
  (process.env.PUBLIC_SITE_URL ?? "").replace(/\/$/, "") ||
  churchConfig.contact.websiteUrl ||
  `https://${churchConfig.domain}`;

const IDENTITY_KEYS = [
  "church.short_name",
  "church.name",
  "church.website_url",
  "site.domain",
  "resend.from_address",
];

/** Bare host of a site URL for a fallback From address; tolerant of a URL typed without a scheme. */
function hostnameOf(siteUrl: string): string {
  try {
    return new URL(/^https?:\/\//i.test(siteUrl) ? siteUrl : `https://${siteUrl}`).hostname.replace(
      /^www\./,
      "",
    );
  } catch {
    return churchConfig.domain;
  }
}

function redactEmail(email: string | null | undefined): string {
  if (!email) return "***";
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return "***";
  return `${localPart[0]}***@${domain}`;
}

export const Route = createFileRoute("/api/email/auth/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const hookSecret = process.env.SUPABASE_AUTH_HOOK_SECRET;
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!hookSecret || !supabaseUrl || !supabaseServiceKey) {
          console.error("Missing SUPABASE_AUTH_HOOK_SECRET / Supabase env");
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }

        // Read the raw body once — signature verification must run over the exact bytes.
        const rawBody = await request.text();
        const valid = await verifyStandardWebhook(rawBody, request.headers, hookSecret);
        if (!valid) {
          console.error("Invalid auth hook signature");
          return Response.json({ error: "Invalid signature" }, { status: 401 });
        }

        let payload: any;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return Response.json({ error: "Invalid JSON" }, { status: 400 });
        }

        // Native Supabase Send Email Hook payload shape.
        const user = payload?.user ?? {};
        const emailData = payload?.email_data ?? {};
        const rawType = String(emailData.email_action_type || "");
        const emailType = rawType.startsWith("email_change") ? "email_change" : rawType;
        const recipient = user.email || user.new_email;
        const run_id = crypto.randomUUID();

        if (!recipient) {
          console.error("Auth hook payload missing recipient", { run_id });
          return Response.json({ error: "Invalid payload" }, { status: 400 });
        }

        const EmailTemplate = EMAIL_TEMPLATES[emailType];
        if (!EmailTemplate) {
          console.error("Unknown email type", { emailType, run_id });
          return Response.json({ error: `Unknown email type: ${rawType}` }, { status: 400 });
        }

        const supabase = createClient(supabaseUrl, supabaseServiceKey);
        const messageId = crypto.randomUUID();

        // The church's identity (for the template copy) and its Resend sender
        // (so the queue worker has a verified From), in one read.
        const { data: settingRows } = await supabase
          .from("app_settings")
          .select("key, value")
          .in("key", IDENTITY_KEYS);
        const settings: Record<string, string> = {};
        for (const row of settingRows ?? []) settings[row.key] = (row.value ?? "").trim();

        const siteName =
          settings["church.short_name"] || settings["church.name"] || FALLBACK_SITE_NAME;
        const siteUrl =
          (settings["church.website_url"] ?? "").replace(/\/$/, "") ||
          (settings["site.domain"] ? `https://${settings["site.domain"]}` : "") ||
          FALLBACK_SITE_URL;
        const fromAddress =
          settings["resend.from_address"] || `${siteName} <noreply@${hostnameOf(siteUrl)}>`;

        // Build the verification URL Supabase expects clients to hit.
        const redirectTo = emailData.redirect_to || siteUrl;
        const confirmationUrl =
          `${supabaseUrl}/auth/v1/verify?token=${encodeURIComponent(emailData.token_hash || "")}` +
          `&type=${encodeURIComponent(rawType)}&redirect_to=${encodeURIComponent(redirectTo)}`;

        const templateProps = {
          siteName,
          siteUrl,
          recipient,
          confirmationUrl,
          token: emailData.token,
          email: recipient,
          oldEmail: user.email,
          newEmail: user.new_email,
        };

        const element = React.createElement(EmailTemplate, templateProps);
        const html = await render(element);
        const text = await render(element, { plainText: true });

        // Log pending BEFORE enqueue so we have a record even if enqueue crashes.
        await supabase.from("email_send_log").insert({
          message_id: messageId,
          template_name: emailType,
          recipient_email: recipient,
          status: "pending",
        });

        const { error: enqueueError } = await supabase.rpc("enqueue_email", {
          queue_name: "auth_emails",
          payload: {
            run_id,
            message_id: messageId,
            to: recipient,
            from: fromAddress,
            subject: EMAIL_SUBJECTS[emailType] || "Notification",
            html,
            text,
            purpose: "transactional",
            label: emailType,
            queued_at: new Date().toISOString(),
          },
        });

        if (enqueueError) {
          console.error("Failed to enqueue auth email", { error: enqueueError, run_id, emailType });
          await supabase.from("email_send_log").insert({
            message_id: messageId,
            template_name: emailType,
            recipient_email: recipient,
            status: "failed",
            error_message: "Failed to enqueue email",
          });
          return Response.json({ error: "Failed to enqueue email" }, { status: 500 });
        }

        console.log("Auth email enqueued", {
          emailType,
          email_redacted: redactEmail(recipient),
          run_id,
        });

        return Response.json({ success: true, queued: true });
      },
    },
  },
});
