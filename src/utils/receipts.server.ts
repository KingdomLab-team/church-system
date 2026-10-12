import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { countsTowardGiving } from "@/lib/giving";
import { sendViaResend, generateToken, buildUnsubscribeFooter } from "@/utils/email.server";
import { renderReceiptHtml, receiptSubject, type ReceiptChurch } from "@/utils/receipt-template";
import { SITE_URL } from "@/lib/seo";

export interface SendReceiptResult {
  ok: boolean;
  reason?:
    | "no_email"
    | "not_configured"
    | "already_sent"
    | "not_found"
    | "send_failed"
    | "not_settled";
  error?: string;
  resend_id?: string;
}

const RESEND_KEYS = ["resend.api_key", "resend.from_address"] as const;
const CHURCH_KEYS = [
  "church.name",
  "church.address",
  "church.ein",
  "church.email",
  "church.website_url",
] as const;

export async function sendDonationReceiptByDonationId(
  donationId: string,
  opts: { force?: boolean; origin?: string } = {},
): Promise<SendReceiptResult> {
  const { data: d } = await supabaseAdmin
    .from("donations")
    .select(
      "id, donor_name, donor_email, amount_cents, fund, is_recurring, payment_method, donated_at, receipt_sent_at, status",
    )
    .eq("id", donationId)
    .maybeSingle();

  if (!d) return { ok: false, reason: "not_found" };
  // A receipt is a tax document. A bank transfer that has not cleared, or
  // one that bounced, has not been given — so no receipt goes out for it, no
  // matter who presses the button. It sends itself when the money lands.
  if (!countsTowardGiving(d)) return { ok: false, reason: "not_settled" };
  if (!d.donor_email) return { ok: false, reason: "no_email" };
  if (d.receipt_sent_at && !opts.force) return { ok: false, reason: "already_sent" };

  const { data: settings } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", [...RESEND_KEYS, ...CHURCH_KEYS] as unknown as string[]);

  const cfg: Record<string, string> = {};
  for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
  const apiKey = cfg["resend.api_key"];
  const from = cfg["resend.from_address"];
  if (!apiKey || !from) return { ok: false, reason: "not_configured" };

  const church: ReceiptChurch = {
    name: cfg["church.name"] || DEFAULT_CHURCH_NAME,
    address: cfg["church.address"] || undefined,
    ein: cfg["church.ein"] || undefined,
    email: cfg["church.email"] || undefined,
    website: cfg["church.website_url"] || undefined,
  };

  const html = renderReceiptHtml(d, church);
  const subject = receiptSubject(d, church);

  // Build/reuse an unsubscribe token (for List-Unsubscribe header compliance).
  const emailLower = d.donor_email.toLowerCase();
  let token: string | null = null;
  const { data: existing } = await supabaseAdmin
    .from("email_unsubscribes")
    .select("token")
    .eq("email", emailLower)
    .maybeSingle();
  if (existing?.token) {
    token = existing.token;
  } else {
    token = generateToken();
    await supabaseAdmin.from("email_unsubscribes").insert({ email: emailLower, token });
  }
  const origin = opts.origin || SITE_URL;
  const unsubUrl = `${origin}/unsubscribe?token=${token}`;
  const finalHtml = html.replace(
    "</body></html>",
    `${buildUnsubscribeFooter(unsubUrl, church.name)}</body></html>`,
  );

  const result = await sendViaResend({
    apiKey,
    from,
    to: d.donor_email,
    subject,
    html: finalHtml,
    unsubscribeUrl: unsubUrl,
  });

  // Log to email_messages for audit
  await supabaseAdmin.from("email_messages").insert({
    to_email: d.donor_email,
    to_name: d.donor_name,
    subject,
    html: finalHtml,
    body_preview: `Donation receipt for ${d.donor_name}`,
    status: result.ok ? "sent" : "failed",
    resend_id: result.id ?? null,
    error_message: result.error ?? null,
  });

  if (!result.ok) return { ok: false, reason: "send_failed", error: result.error };

  await supabaseAdmin
    .from("donations")
    .update({ receipt_sent_at: new Date().toISOString() })
    .eq("id", donationId);

  return { ok: true, resend_id: result.id };
}
