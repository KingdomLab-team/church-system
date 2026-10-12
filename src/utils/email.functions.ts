import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import {
  buildUnsubscribeFooter,
  generateToken,
  htmlToText,
  renderTemplate,
  sendViaResend,
  supabaseAdmin,
  truncate,
} from "./email.server";

const RecipientSchema = z.object({
  email: z.string().email().max(320),
  first_name: z.string().max(100).nullable().optional(),
  contact_id: z.string().uuid().nullable().optional(),
});

const SendEmailInput = z.object({
  recipients: z.array(RecipientSchema).min(1).max(2000),
  subject: z.string().min(1).max(500),
  html: z.string().min(1).max(200_000),
});

const RESEND_KEYS = ["resend.api_key", "resend.from_address", "church.name"] as const;

async function checkStaff(supabase: { from: (table: string) => any }, userId: string) {
  const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (roleRows ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
}

function originFromHeaders(): string {
  const origin = getRequestHeader("origin");
  if (origin) return origin.replace(/\/$/, "");
  const referer = getRequestHeader("referer");
  if (referer) {
    try {
      const u = new URL(referer);
      return `${u.protocol}//${u.host}`;
    } catch {
      // ignore
    }
  }
  const host = getRequestHeader("host");
  if (host) return `https://${host}`;
  return "";
}

export const sendEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendEmailInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;

    const isStaff = await checkStaff(supabase, userId);
    if (!isStaff) {
      return { ok: false as const, reason: "forbidden" as const, sent: 0, failed: 0 };
    }

    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", RESEND_KEYS as unknown as string[]);

    const cfg: Record<string, string> = {};
    for (const row of settings ?? []) cfg[row.key] = (row.value ?? "").trim();
    const apiKey = cfg["resend.api_key"];
    const from = cfg["resend.from_address"];
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;

    if (!apiKey || !from) {
      return { ok: false as const, reason: "not_configured" as const, sent: 0, failed: 0 };
    }

    const origin = originFromHeaders();
    const lowerEmails = Array.from(new Set(data.recipients.map((r) => r.email.toLowerCase())));

    // Pre-load suppression sets.
    const [contactsSup, unsubSup] = await Promise.all([
      supabaseAdmin
        .from("contacts")
        .select("email")
        .eq("unsubscribed_email", true)
        .in("email", lowerEmails),
      supabaseAdmin
        .from("email_unsubscribes")
        .select("email")
        .not("unsubscribed_at", "is", null)
        .in("email", lowerEmails),
    ]);

    const suppressed = new Set<string>();
    for (const r of contactsSup.data ?? []) if (r.email) suppressed.add(r.email.toLowerCase());
    for (const r of unsubSup.data ?? []) if (r.email) suppressed.add(r.email.toLowerCase());

    let sent = 0;
    let failed = 0;

    for (const r of data.recipients) {
      const emailLower = r.email.toLowerCase();
      const renderedSubject = renderTemplate(data.subject, r.first_name);
      const renderedBodyHtml = renderTemplate(data.html, r.first_name);

      let status: "sent" | "failed" = "sent";
      let errorMessage: string | null = null;
      let resendId: string | null = null;
      let finalHtml = renderedBodyHtml;

      if (suppressed.has(emailLower)) {
        status = "failed";
        errorMessage = "unsubscribed";
      } else {
        // Ensure unsubscribe token.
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
          const { error: insErr } = await supabaseAdmin
            .from("email_unsubscribes")
            .insert({ email: emailLower, token });
          if (insErr) {
            // Race: re-read.
            const { data: again } = await supabaseAdmin
              .from("email_unsubscribes")
              .select("token")
              .eq("email", emailLower)
              .maybeSingle();
            token = again?.token ?? token;
          }
        }

        const unsubUrl = `${origin}/unsubscribe?token=${encodeURIComponent(token)}`;
        finalHtml = renderedBodyHtml + buildUnsubscribeFooter(unsubUrl, churchName);

        const result = await sendViaResend({
          apiKey,
          from,
          to: r.email,
          subject: renderedSubject,
          html: finalHtml,
          unsubscribeUrl: unsubUrl,
        });
        if (!result.ok) {
          status = "failed";
          errorMessage = result.error ?? "Send failed";
        } else {
          resendId = result.id ?? null;
        }
      }

      if (status === "sent") sent++;
      else failed++;

      const preview = truncate(htmlToText(finalHtml), 300);
      await supabaseAdmin.from("email_messages").insert({
        to_email: r.email,
        to_name: r.first_name ?? null,
        subject: renderedSubject,
        body_preview: preview,
        html: finalHtml,
        status,
        error_message: errorMessage,
        resend_id: resendId,
        sent_by: userId,
      });

      if (status === "sent" && r.contact_id) {
        await supabaseAdmin.from("contact_activity").insert({
          contact_id: r.contact_id,
          activity_type: "email_sent",
          description: truncate(renderedSubject, 200),
          created_by: userId,
        });
      }
    }

    return { ok: true as const, sent, failed };
  });

const SaveTemplateInput = z.object({
  id: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(120),
  subject: z.string().min(1).max(500),
  html: z.string().min(1).max(200_000),
});

export const saveTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SaveTemplateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const isStaff = await checkStaff(supabase, userId);
    if (!isStaff) return { ok: false as const, reason: "forbidden" as const };

    if (data.id) {
      const { data: row, error } = await supabaseAdmin
        .from("email_templates")
        .update({ name: data.name, subject: data.subject, html: data.html })
        .eq("id", data.id)
        .select("id, name, subject, html, updated_at")
        .single();
      if (error) return { ok: false as const, reason: "error" as const, error: error.message };
      return { ok: true as const, template: row };
    }
    const { data: row, error } = await supabaseAdmin
      .from("email_templates")
      .insert({ name: data.name, subject: data.subject, html: data.html, created_by: userId })
      .select("id, name, subject, html, updated_at")
      .single();
    if (error) return { ok: false as const, reason: "error" as const, error: error.message };
    return { ok: true as const, template: row };
  });

const DeleteTemplateInput = z.object({ id: z.string().uuid() });

export const deleteTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DeleteTemplateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const isStaff = await checkStaff(supabase, userId);
    if (!isStaff) return { ok: false as const, reason: "forbidden" as const };
    const { error } = await supabaseAdmin.from("email_templates").delete().eq("id", data.id);
    if (error) return { ok: false as const, reason: "error" as const, error: error.message };
    return { ok: true as const };
  });

const UnsubInput = z.object({ token: z.string().min(8).max(128) });

export const unsubscribeByToken = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => UnsubInput.parse(input))
  .handler(async ({ data }) => {
    const { data: row } = await supabaseAdmin
      .from("email_unsubscribes")
      .select("email, unsubscribed_at")
      .eq("token", data.token)
      .maybeSingle();
    if (!row) return { ok: false as const, reason: "not_found" as const };
    if (!row.unsubscribed_at) {
      await supabaseAdmin
        .from("email_unsubscribes")
        .update({ unsubscribed_at: new Date().toISOString() })
        .eq("token", data.token);
      await supabaseAdmin
        .from("contacts")
        .update({ unsubscribed_email: true })
        .eq("email", row.email);
    }
    return { ok: true as const, email: row.email };
  });
