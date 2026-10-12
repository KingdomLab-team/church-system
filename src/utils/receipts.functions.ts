import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendDonationReceiptByDonationId } from "./receipts.server";
import { renderReceiptHtml, type ReceiptChurch } from "./receipt-template";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const SendInput = z.object({
  donation_id: z.string().uuid(),
  force: z.boolean().optional(),
});

function originFromHeaders(): string {
  const o = getRequestHeader("origin");
  if (o) return o.replace(/\/$/, "");
  const h = getRequestHeader("host");
  return h ? `https://${h}` : "";
}

async function isStaff(supabase: { from: (t: string) => any }, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
}

export const sendDonationReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SendInput.parse(i))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    // Authorization: staff can send any; donor can resend their own.
    const staff = await isStaff(supabase, userId);
    if (!staff) {
      const { data: own } = await supabase
        .from("donations")
        .select("id")
        .eq("id", data.donation_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!own) return { ok: false as const, reason: "forbidden" as const };
    }
    return sendDonationReceiptByDonationId(data.donation_id, {
      force: data.force,
      origin: originFromHeaders(),
    });
  });

const HtmlInput = z.object({ donation_id: z.string().uuid() });

export const getDonationReceiptHtml = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => HtmlInput.parse(i))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const staff = await isStaff(supabase, userId);
    const { data: d } = await supabaseAdmin
      .from("donations")
      .select(
        "id, donor_name, donor_email, amount_cents, fund, is_recurring, payment_method, donated_at, user_id",
      )
      .eq("id", data.donation_id)
      .maybeSingle();
    if (!d) return { ok: false as const, reason: "not_found" as const };
    if (!staff && d.user_id !== userId) return { ok: false as const, reason: "forbidden" as const };

    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", [
        "church.name",
        "church.address",
        "church.ein",
        "church.email",
        "church.website_url",
      ]);
    const cfg: Record<string, string> = {};
    for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
    const church: ReceiptChurch = {
      name: cfg["church.name"] || DEFAULT_CHURCH_NAME,
      address: cfg["church.address"] || undefined,
      ein: cfg["church.ein"] || undefined,
      email: cfg["church.email"] || undefined,
      website: cfg["church.website_url"] || undefined,
    };
    return { ok: true as const, html: renderReceiptHtml(d, church) };
  });
