import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { SITE_URL } from "@/lib/seo";

const RecipientSchema = z.object({
  phone: z.string().min(4).max(32),
  first_name: z.string().max(100).nullable().optional(),
  contact_id: z.string().uuid().nullable().optional(),
});

const SendSmsInput = z.object({
  recipients: z.array(RecipientSchema).min(1).max(2000),
  template: z.string().min(1).max(1600),
});

const TWILIO_KEYS = ["twilio.account_sid", "twilio.auth_token", "twilio.from_number"] as const;

function renderTemplate(template: string, firstName: string | null | undefined) {
  const name = (firstName ?? "").trim() || "Friend";
  return template.replace(/\{\{\s*first_name\s*\}\}/g, name);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const sendSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendSmsInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;

    // Verify staff role server-side
    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isStaff = (roleRows ?? []).some((r) => r.role === "admin" || r.role === "leader");
    if (!isStaff) {
      return { ok: false as const, reason: "forbidden" as const, sent: 0, failed: 0 };
    }

    // Load Twilio config
    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", TWILIO_KEYS as unknown as string[]);

    const cfg: Record<string, string> = {};
    for (const row of settings ?? []) cfg[row.key] = (row.value ?? "").trim();
    const sid = cfg["twilio.account_sid"];
    const token = cfg["twilio.auth_token"];
    const from = cfg["twilio.from_number"];

    if (!sid || !token || !from) {
      return { ok: false as const, reason: "not_configured" as const, sent: 0, failed: 0 };
    }

    const auth = "Basic " + Buffer.from(`${sid}:${token}`).toString("base64");
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

    let sent = 0;
    let failed = 0;

    for (let i = 0; i < data.recipients.length; i++) {
      const r = data.recipients[i];
      const body = renderTemplate(data.template, r.first_name);

      let status: "sent" | "failed" = "sent";
      let errorMessage: string | null = null;
      let twilioSid: string | null = null;

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: auth,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: r.phone, From: from, Body: body }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          sid?: string;
          message?: string;
          code?: number;
        };
        if (!res.ok) {
          status = "failed";
          errorMessage = json.message
            ? `${json.code ?? res.status}: ${json.message}`
            : `HTTP ${res.status}`;
        } else {
          twilioSid = json.sid ?? null;
        }
      } catch (e) {
        status = "failed";
        errorMessage = e instanceof Error ? e.message : "Network error";
      }

      if (status === "sent") sent++;
      else failed++;

      await supabaseAdmin.from("sms_messages").insert({
        direction: "outbound",
        to_phone: r.phone,
        from_phone: from,
        to_name: r.first_name ?? null,
        body,
        status,
        error_message: errorMessage,
        twilio_sid: twilioSid,
        sent_by: userId,
        contact_id: r.contact_id ?? null,
      });

      if (status === "sent" && r.contact_id) {
        await supabaseAdmin.from("contact_activity").insert({
          contact_id: r.contact_id,
          activity_type: "sms_sent",
          description: body.length > 160 ? body.slice(0, 157) + "…" : body,
          created_by: userId,
        });
      }

      if (i < data.recipients.length - 1) await sleep(50);
    }

    return { ok: true as const, sent, failed };
  });

// ---- Two-way conversations ----

async function ensureStaff(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: any) => r.role === "admin" || r.role === "leader");
}

export const listSmsThreads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const, threads: [] };

    const { data: fromCfg } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "twilio.from_number")
      .maybeSingle();
    const ourNumber = (fromCfg?.value ?? "").trim();

    const { data: rows } = await supabaseAdmin
      .from("sms_messages")
      .select(
        "id, direction, to_phone, from_phone, to_name, body, status, created_at, read_at, contact_id, profile_id",
      )
      .order("created_at", { ascending: false })
      .limit(2000);

    const threadsMap = new Map<string, any>();
    for (const m of rows ?? []) {
      const counterparty = m.direction === "inbound" ? m.from_phone : m.to_phone;
      if (!counterparty || counterparty === ourNumber) continue;
      const existing = threadsMap.get(counterparty);
      if (!existing) {
        threadsMap.set(counterparty, {
          phone: counterparty,
          name: m.to_name,
          last_body: m.body,
          last_at: m.created_at,
          last_direction: m.direction,
          unread: m.direction === "inbound" && !m.read_at ? 1 : 0,
          contact_id: m.contact_id,
          profile_id: m.profile_id,
        });
      } else {
        if (m.direction === "inbound" && !m.read_at) existing.unread += 1;
        if (!existing.name && m.to_name) existing.name = m.to_name;
        if (!existing.contact_id && m.contact_id) existing.contact_id = m.contact_id;
        if (!existing.profile_id && m.profile_id) existing.profile_id = m.profile_id;
      }
    }

    return { ok: true as const, threads: Array.from(threadsMap.values()) };
  });

const ThreadInput = z.object({ phone: z.string().min(4).max(32) });

export const getSmsThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ThreadInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const, messages: [] };
    const { data: rows } = await supabaseAdmin
      .from("sms_messages")
      .select(
        "id, direction, to_phone, from_phone, body, status, error_message, created_at, read_at",
      )
      .or(`to_phone.eq.${data.phone},from_phone.eq.${data.phone}`)
      .order("created_at", { ascending: true });
    return { ok: true as const, messages: rows ?? [] };
  });

const ConfigureWebhooksInput = z.object({ baseUrl: z.string().url().optional() });

export const configureTwilioWebhooks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ConfigureWebhooksInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) {
      return { ok: false as const, error: "Forbidden" };
    }

    const keys = [
      "twilio.account_sid",
      "twilio.auth_token",
      "twilio.from_number",
      "twilio.public_webhook_secret",
    ];
    const { data: rows } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", keys);
    const cfg: Record<string, string> = {};
    for (const r of rows ?? []) cfg[r.key] = (r.value ?? "").trim();

    const sid = cfg["twilio.account_sid"];
    const token = cfg["twilio.auth_token"];
    const from = cfg["twilio.from_number"];
    if (!sid || !token || !from) {
      return {
        ok: false as const,
        error: "Twilio Account SID, Auth Token, and Sending Phone Number must be saved first.",
      };
    }

    let secret = cfg["twilio.public_webhook_secret"];
    if (!secret) {
      secret = crypto.randomUUID();
      await supabaseAdmin.from("app_settings").upsert({
        key: "twilio.public_webhook_secret",
        value: secret,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      });
    }

    const baseUrl = (data.baseUrl ?? SITE_URL).replace(/\/+$/, "");
    const smsUrl = `${baseUrl}/api/public/twilio-sms/${secret}`;
    const voiceUrl = `${baseUrl}/api/public/twilio-voice/${secret}`;

    const auth = "Basic " + Buffer.from(`${sid}:${token}`).toString("base64");
    const apiBase = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}`;

    // Find the phone number SID
    const lookupRes = await fetch(
      `${apiBase}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(from)}`,
      {
        headers: { Authorization: auth },
      },
    );
    const lookupJson = (await lookupRes.json().catch(() => ({}))) as any;
    if (!lookupRes.ok) {
      return {
        ok: false as const,
        error: `Twilio lookup failed: ${lookupJson?.message ?? lookupRes.status}`,
      };
    }
    const phoneSid = lookupJson?.incoming_phone_numbers?.[0]?.sid as string | undefined;
    if (!phoneSid) {
      return {
        ok: false as const,
        error: `Phone number ${from} not found on this Twilio account.`,
      };
    }

    const updateRes = await fetch(`${apiBase}/IncomingPhoneNumbers/${phoneSid}.json`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        SmsUrl: smsUrl,
        SmsMethod: "POST",
        VoiceUrl: voiceUrl,
        VoiceMethod: "POST",
      }),
    });
    const updateJson = (await updateRes.json().catch(() => ({}))) as any;
    if (!updateRes.ok) {
      return {
        ok: false as const,
        error: `Twilio update failed: ${updateJson?.message ?? updateRes.status}`,
      };
    }

    return { ok: true as const, phoneSid, smsUrl, voiceUrl, baseUrl };
  });

export const markThreadRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ThreadInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { ok: false as const };
    await supabaseAdmin
      .from("sms_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("from_phone", data.phone)
      .eq("direction", "inbound")
      .is("read_at", null);
    return { ok: true as const };
  });

export const unansweredSmsCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await ensureStaff(supabase, userId))) return { count: 0 };
    const { data, error } = await supabaseAdmin.rpc("unanswered_sms_count");
    if (error) return { count: 0 };
    return { count: typeof data === "number" ? data : 0 };
  });
