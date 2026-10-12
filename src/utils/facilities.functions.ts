import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { z } from "zod";
import { supabaseAdmin, sendViaResend } from "./email.server";
import { notifyTrigger } from "./notifications.server";

const RequestInput = z.object({
  facility_id: z.string().uuid().nullable().optional(),
  facility_name: z.string().min(1).max(200),
  requester_name: z.string().trim().min(1).max(200),
  requester_email: z.string().trim().email().max(320),
  requester_phone: z.string().trim().max(40).optional().or(z.literal("")),
  organization: z.string().trim().max(200).optional().or(z.literal("")),
  purpose: z.string().trim().max(500).optional().or(z.literal("")),
  attendee_count: z.number().int().min(1).max(10000).nullable().optional(),
  starts_at: z.string().min(1),
  ends_at: z.string().min(1),
  message: z.string().trim().max(5000).optional().or(z.literal("")),
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const submitRentalRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => RequestInput.parse(input))
  .handler(async ({ data }) => {
    const start = new Date(data.starts_at);
    const end = new Date(data.ends_at);
    if (!(end > start)) return { ok: false as const, reason: "invalid_time" as const };

    const insertRow = {
      facility_id: data.facility_id ?? null,
      facility_name_snapshot: data.facility_name,
      requester_name: data.requester_name,
      requester_email: data.requester_email,
      requester_phone: data.requester_phone || null,
      organization: data.organization || null,
      purpose: data.purpose || null,
      attendee_count: data.attendee_count ?? null,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      message: data.message || null,
    };

    const { data: row, error } = await supabaseAdmin
      .from("facility_rental_requests")
      .insert(insertRow)
      .select("id")
      .single();
    if (error) return { ok: false as const, reason: "db_error" as const, error: error.message };

    // Send email to church office
    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", ["resend.api_key", "resend.from_address", "church.email", "church.name"]);
    const cfg: Record<string, string> = {};
    for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
    const apiKey = cfg["resend.api_key"];
    const from = cfg["resend.from_address"];
    const officeEmail = cfg["church.email"];
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;

    let emailed = false;
    if (apiKey && from && officeEmail) {
      const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });
      const html = `
        <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#222">
          <h2 style="margin:0 0 12px;color:#1e3a5f">New facility rental request</h2>
          <p style="margin:0 0 16px;color:#666">A new request was submitted on the website.</p>
          <table style="border-collapse:collapse;width:100%;max-width:560px">
            <tbody>
              ${[
                ["Facility", data.facility_name],
                ["Requester", data.requester_name],
                ["Email", data.requester_email],
                ["Phone", data.requester_phone || "—"],
                ["Organization", data.organization || "—"],
                ["Purpose", data.purpose || "—"],
                ["Attendees", data.attendee_count ? String(data.attendee_count) : "—"],
                ["Start", fmt(start)],
                ["End", fmt(end)],
              ]
                .map(
                  ([k, v]) =>
                    `<tr><td style="padding:6px 12px 6px 0;color:#888;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0">${escapeHtml(v)}</td></tr>`,
                )
                .join("")}
            </tbody>
          </table>
          ${
            data.message
              ? `<div style="margin-top:18px"><div style="color:#888;margin-bottom:4px">Message</div><div style="white-space:pre-wrap;border-left:3px solid #c9a64a;padding:8px 12px;background:#faf6ec">${escapeHtml(data.message)}</div></div>`
              : ""
          }
          <p style="margin-top:24px;color:#666;font-size:12px">Reply to this email to contact ${escapeHtml(data.requester_name)} directly, or open the admin console to approve or decline.</p>
        </div>
      `;
      const result = await sendViaResend({
        apiKey,
        from,
        to: officeEmail,
        subject: `[${churchName}] Rental request: ${data.facility_name}`,
        html,
        unsubscribeUrl: "",
      });
      // Override unsubscribe header — not relevant for transactional. sendViaResend always sets it; harmless.
      emailed = result.ok;
      if (emailed && row?.id) {
        await supabaseAdmin
          .from("facility_rental_requests")
          .update({ emailed: true })
          .eq("id", row.id);
      }
    }

    await notifyTrigger("facility_rental", {
      facility_name: data.facility_name,
      requester_name: data.requester_name,
      requester_email: data.requester_email,
      requester_phone: data.requester_phone,
      organization: data.organization,
      purpose: data.purpose,
      attendee_count: data.attendee_count,
      starts_at: start.toLocaleString(),
      ends_at: end.toLocaleString(),
      message: data.message,
    });

    return { ok: true as const, id: row?.id ?? null, emailed };
  });
