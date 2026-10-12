import { createFileRoute } from "@tanstack/react-router";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { createClient } from "@supabase/supabase-js";
import { sendViaResend, escapeHtml } from "@/utils/email.server";

export const Route = createFileRoute("/api/public/hooks/send-member-approval-emails")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Require a bearer token matching the service role key. This blocks
        // unauthenticated public callers from triggering the email queue.
        const authHeader = request.headers.get("authorization") ?? "";
        const expected = `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`;
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY || authHeader !== expected) {
          return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const supabase = createClient(
          (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL)!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!,
          { auth: { autoRefreshToken: false, persistSession: false } },
        );

        const { data: due, error } = await supabase
          .from("pending_member_approval_emails")
          .select("user_id, scheduled_at")
          .lte("scheduled_at", new Date().toISOString())
          .limit(100);
        if (error) {
          return new Response(JSON.stringify({ ok: false, error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (!due || due.length === 0) {
          return new Response(JSON.stringify({ ok: true, processed: 0 }), {
            headers: { "Content-Type": "application/json" },
          });
        }

        const { data: settings } = await supabase
          .from("app_settings")
          .select("key, value")
          .in("key", [
            "resend.api_key",
            "resend.from_address",
            "church.name",
            "church.website_url",
          ]);
        const cfg: Record<string, string> = {};
        for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
        const apiKey = cfg["resend.api_key"];
        const from = cfg["resend.from_address"];
        const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;
        const siteUrl = cfg["church.website_url"] || "";

        let sent = 0,
          cancelled = 0,
          failed = 0;

        for (const row of due) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("first_name, email, affiliation")
            .eq("id", row.user_id)
            .maybeSingle();

          if (!profile || profile.affiliation !== "member" || !profile.email) {
            await supabase
              .from("pending_member_approval_emails")
              .delete()
              .eq("user_id", row.user_id);
            cancelled++;
            continue;
          }

          if (!apiKey || !from) {
            // Leave queued for later when configured.
            failed++;
            continue;
          }

          const firstName = (profile.first_name ?? "").trim() || "Friend";
          const portalUrl = siteUrl ? `${siteUrl}/app` : "/app";
          const subject = `You're now a member at ${churchName}`;
          const html = `
            <div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">
              <h2 style="margin:0 0 16px;color:#1e3a5f">Welcome, ${escapeHtml(firstName)}!</h2>
              <p style="margin:0 0 14px">Your membership at <strong>${escapeHtml(churchName)}</strong> has been approved. The app now shows you as a member.</p>
              <p style="margin:0 0 22px">You can open the church app anytime to update your profile, view giving history, join groups, and more.</p>
              <p style="margin:0 0 22px">
                <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;padding:11px 20px;border-radius:6px">Open the app</a>
              </p>
              <p style="margin:24px 0 0;color:#666;font-size:13px">Grace and peace,<br/>${escapeHtml(churchName)}</p>
            </div>
          `;

          const result = await sendViaResend({
            apiKey,
            from,
            to: profile.email,
            subject,
            html,
            unsubscribeUrl: "",
          });

          if (result.ok) {
            sent++;
            await supabase.from("email_messages").insert({
              to_email: profile.email,
              to_name: profile.first_name ?? null,
              subject,
              body_preview: `Membership approved welcome email to ${profile.email}`,
              html,
              status: "sent",
              resend_id: result.id ?? null,
            });
          } else {
            failed++;
            await supabase.from("email_messages").insert({
              to_email: profile.email,
              to_name: profile.first_name ?? null,
              subject,
              body_preview: `Membership approved welcome email to ${profile.email}`,
              html,
              status: "failed",
              error_message: result.error ?? "Send failed",
            });
          }

          await supabase.from("pending_member_approval_emails").delete().eq("user_id", row.user_id);
        }

        return new Response(JSON.stringify({ ok: true, sent, cancelled, failed }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
