import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin, sendViaResend, escapeHtml } from "@/utils/email.server";
import { notifyTrigger } from "@/utils/notifications.server";

const RequestNotifyInput = z.object({
  request_id: z.string().uuid(),
});

async function loadEmailConfig() {
  const { data: settings } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", [
      "resend.api_key",
      "resend.from_address",
      "church.email",
      "church.name",
      "church.website_url",
    ]);
  const cfg: Record<string, string> = {};
  for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
  return cfg;
}

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const staff = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (!staff) throw new Error("Forbidden");
}

export const notifyMembershipRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RequestNotifyInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: req } = await supabaseAdmin
      .from("membership_requests")
      .select("id, user_id, requested_status, status")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!req) return { ok: false as const, reason: "not_found" as const };

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select(
        "first_name, last_name, email, address_line1, address_line2, city, state, postal_code",
      )
      .eq("id", req.user_id)
      .maybeSingle();

    const cfg = await loadEmailConfig();
    const apiKey = cfg["resend.api_key"];
    const from = cfg["resend.from_address"];
    const officeEmail = cfg["church.email"];
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;
    const siteUrl = cfg["church.website_url"] || "";

    if (!apiKey || !from || !officeEmail) {
      return { ok: false as const, reason: "email_not_configured" as const };
    }

    const fullName =
      [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || "(no name)";
    const addressBits = [
      profile?.address_line1,
      profile?.address_line2,
      [profile?.city, profile?.state, profile?.postal_code].filter(Boolean).join(", "),
    ]
      .filter(Boolean)
      .join("\n");

    const isMember = req.requested_status === "member_pending";
    const subject = isMember
      ? `[${churchName}] New member certification request`
      : `[${churchName}] New "interested in membership" sign-up`;

    const certifyUrl = `${siteUrl}/admin/membership?action=certify&id=${req.id}`;
    const interestedUrl = `${siteUrl}/admin/membership?action=interested&id=${req.id}`;
    const declineUrl = `${siteUrl}/admin/membership?action=decline&id=${req.id}`;

    const rows: [string, string][] = [
      ["Name", fullName],
      ["Email", profile?.email ?? "—"],
      ["Requested", isMember ? "Member (needs certification)" : "Interested in becoming a member"],
      ["Address", addressBits || "(not provided)"],
    ];

    const html = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#222">
        <h2 style="margin:0 0 12px;color:#1e3a5f">${escapeHtml(subject.replace(/^\[[^\]]+\]\s*/, ""))}</h2>
        <p style="margin:0 0 16px;color:#555">A new portal sign-up needs your attention.</p>
        <table style="border-collapse:collapse;width:100%;max-width:560px">
          <tbody>
            ${rows
              .map(
                ([k, v]) =>
                  `<tr><td style="padding:6px 12px 6px 0;color:#888;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`,
              )
              .join("")}
          </tbody>
        </table>
        <div style="margin-top:24px">
          <a href="${escapeHtml(certifyUrl)}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;margin-right:8px">Certify as Member</a>
          <a href="${escapeHtml(interestedUrl)}" style="display:inline-block;background:#c9a64a;color:#1e3a5f;text-decoration:none;padding:10px 16px;border-radius:6px;margin-right:8px">Mark Interested</a>
          <a href="${escapeHtml(declineUrl)}" style="display:inline-block;background:#eee;color:#333;text-decoration:none;padding:10px 16px;border-radius:6px">Decline</a>
        </div>
        <p style="margin-top:24px;color:#666;font-size:12px">You can also review the queue at <a href="${escapeHtml(siteUrl)}/admin/membership">${escapeHtml(siteUrl)}/admin/membership</a>.</p>
      </div>
    `;

    const result = await sendViaResend({
      apiKey,
      from,
      to: officeEmail,
      subject,
      html,
      unsubscribeUrl: "",
    });

    // Also fire configurable notification recipients (additive)
    await notifyTrigger("membership_request", {
      full_name: fullName,
      email: profile?.email,
      requested_status: req.requested_status,
      address: addressBits,
    });

    return { ok: result.ok, error: result.error } as const;
  });

const DecideInput = z.object({
  request_id: z.string().uuid(),
  decision: z.enum(["certify", "interested", "attendee", "decline"]),
  notes: z.string().trim().max(2000).optional(),
});

export const decideMembershipRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DecideInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    // Verify staff
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const staff = (roles ?? []).some(
      (r: { role: string }) => r.role === "admin" || r.role === "leader",
    );
    if (!staff) throw new Error("Forbidden");

    const { data: req } = await supabaseAdmin
      .from("membership_requests")
      .select("id, user_id, status")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!req) throw new Error("Request not found");

    let newAffiliation: "visitor" | "attendee" | "interested" | "member";
    let reqStatus: string;
    switch (data.decision) {
      case "certify":
        newAffiliation = "member";
        reqStatus = "certified";
        break;
      case "interested":
        newAffiliation = "interested";
        reqStatus = "certified";
        break;
      case "attendee":
        newAffiliation = "attendee";
        reqStatus = "declined";
        break;
      case "decline":
        newAffiliation = "visitor";
        reqStatus = "declined";
        break;
    }

    await supabaseAdmin
      .from("profiles")
      .update({ affiliation: newAffiliation })
      .eq("id", req.user_id);

    await supabaseAdmin
      .from("membership_requests")
      .update({
        status: reqStatus,
        decided_by: userId,
        decided_at: new Date().toISOString(),
        notes: data.notes ?? null,
      })
      .eq("id", req.id);

    return { ok: true as const };
  });
