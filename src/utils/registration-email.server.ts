// The registration confirmation email.
//
// Sent once, when a registration is confirmed. It carries the QR code people
// are checked in with at the door, embedded as a data URI so it survives being
// forwarded, printed, or read on a phone with no signal in a car park.
//
// Nothing here may throw into the Stripe webhook: an email that fails must
// never make Stripe retry a payment that already succeeded. Every caller
// catches, and every failure is logged rather than propagated.

import QRCode from "qrcode";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { checkinQrUrl, formatCents } from "@/lib/registrations";
import { escapeHtml, htmlToText, sendTransactionalViaResend } from "./email.server";

async function resendConfig(): Promise<{ apiKey: string; from: string } | null> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", ["resend.api_key", "resend.from_address"]);
  const map: Record<string, string> = {};
  for (const row of data ?? []) map[row.key] = (row.value ?? "").trim();
  if (!map["resend.api_key"] || !map["resend.from_address"]) return null;
  return { apiKey: map["resend.api_key"], from: map["resend.from_address"] };
}

async function churchName(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", "church.name")
    .maybeSingle();
  return (data?.value ?? "").trim() || "Your church";
}

function siteOrigin(): string {
  return (process.env.PUBLIC_SITE_URL ?? process.env.VITE_SITE_URL ?? "").replace(/\/$/, "");
}

export type ConfirmationResult =
  | { sent: true }
  | { sent: false; reason: "not-found" | "no-email" | "not-configured" | "failed"; error?: string };

/**
 * Send the confirmation for one registration.
 *
 * Idempotent by intent rather than by force: the caller is the webhook's
 * "created" branch, which only fires the first time a registration comes into
 * existence. A duplicate confirmation is an annoyance, not a financial error,
 * so this deliberately does not add a second dedupe table.
 */
export async function sendRegistrationConfirmation(
  registrationId: string,
): Promise<ConfirmationResult> {
  const { data: registration } = await supabaseAdmin
    .from("event_registrations")
    .select(
      "id, event_id, settings_id, contact_name, contact_email, quantity, status, amount_due_cents, amount_paid_cents, is_deposit, checkin_token, waitlist_position",
    )
    .eq("id", registrationId)
    .maybeSingle();
  if (!registration) return { sent: false, reason: "not-found" };
  if (!registration.contact_email) return { sent: false, reason: "no-email" };

  const cfg = await resendConfig();
  if (!cfg) return { sent: false, reason: "not-configured" };

  const [{ data: event }, { data: settings }, name] = await Promise.all([
    supabaseAdmin
      .from("events")
      .select("title, starts_at, location")
      .eq("id", registration.event_id)
      .maybeSingle(),
    supabaseAdmin
      .from("event_registration_settings")
      .select("confirmation_message, cancellation_policy")
      .eq("id", registration.settings_id)
      .maybeSingle(),
    churchName(),
  ]);

  const waitlisted = registration.status === "waitlisted";
  const balance = Math.max(0, registration.amount_due_cents - registration.amount_paid_cents);

  // The QR is only meaningful for somebody who actually has a place.
  let qrDataUri: string | null = null;
  if (!waitlisted) {
    try {
      qrDataUri = await QRCode.toDataURL(checkinQrUrl(siteOrigin(), registration.checkin_token), {
        width: 320,
        margin: 1,
      });
    } catch {
      // A missing QR is a smaller problem than a missing confirmation.
      qrDataUri = null;
    }
  }

  const when = event?.starts_at
    ? new Date(event.starts_at).toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  const subject = waitlisted
    ? `You are on the waitlist for ${event?.title ?? "an event"}`
    : `You are registered for ${event?.title ?? "an event"}`;

  const rows: string[] = [
    row("Event", escapeHtml(event?.title ?? "")),
    when ? row("When", escapeHtml(when)) : "",
    event?.location ? row("Where", escapeHtml(event.location)) : "",
    row("Name", escapeHtml(registration.contact_name)),
    row("How many", String(registration.quantity)),
  ];
  if (waitlisted && registration.waitlist_position) {
    rows.push(row("Waitlist position", String(registration.waitlist_position)));
  }
  if (registration.amount_paid_cents > 0) {
    rows.push(row("Paid", formatCents(registration.amount_paid_cents)));
  }
  if (balance > 0) {
    rows.push(
      row(
        "Still to pay",
        `${formatCents(balance)}${registration.is_deposit ? " (balance after your deposit)" : ""}`,
      ),
    );
  }

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
      <h1 style="font-size:20px;margin:0 0 4px">${escapeHtml(subject)}</h1>
      <p style="margin:0 0 16px;color:#6b7280">${escapeHtml(name)}</p>
      ${
        waitlisted
          ? `<p style="margin:0 0 16px">There was not a place free when you registered, so you are on the waitlist. We will email you the moment one opens up — you do not need to do anything.</p>`
          : `<p style="margin:0 0 16px">You are all set. Keep this email — the code below is how we check you in.</p>`
      }
      <table style="width:100%;border-collapse:collapse;margin:0 0 16px">${rows.join("")}</table>
      ${
        qrDataUri
          ? `<div style="text-align:center;margin:24px 0">
               <img src="${qrDataUri}" alt="Your check-in code" width="200" height="200" style="display:block;margin:0 auto" />
               <p style="margin:8px 0 0;font-size:12px;color:#6b7280">Show this at the door</p>
             </div>`
          : ""
      }
      ${
        settings?.confirmation_message
          ? `<div style="padding:12px;background:#f9fafb;border-radius:8px;margin:0 0 16px">${escapeHtml(settings.confirmation_message)}</div>`
          : ""
      }
      ${
        balance > 0
          ? `<p style="margin:0 0 16px">The balance is due before the event. Contact the church office to pay it.</p>`
          : ""
      }
      ${
        settings?.cancellation_policy
          ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7280"><strong>If you need to cancel:</strong> ${escapeHtml(settings.cancellation_policy)}</p>`
          : ""
      }
      <p style="margin:24px 0 0;font-size:13px;color:#6b7280">${escapeHtml(name)}</p>
    </div>`;

  const result = await sendTransactionalViaResend({
    apiKey: cfg.apiKey,
    from: cfg.from,
    to: registration.contact_email,
    subject,
    html,
    text: htmlToText(html),
  });
  if (!result.ok) return { sent: false, reason: "failed", error: result.error };
  return { sent: true };
}

function row(label: string, value: string): string {
  if (!value) return "";
  return `<tr>
    <td style="padding:6px 12px 6px 0;color:#6b7280;font-size:14px;white-space:nowrap">${label}</td>
    <td style="padding:6px 0;font-size:14px"><strong>${value}</strong></td>
  </tr>`;
}
