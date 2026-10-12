// Server-only helpers for the Email Center.

export { supabaseAdmin } from "@/integrations/supabase/client.server";

export function htmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}

export function renderTemplate(input: string, firstName: string | null | undefined): string {
  const name = (firstName ?? "").trim() || "Friend";
  return input.replace(/\{\{\s*first_name\s*\}\}/g, name);
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * `churchName` is a required argument on purpose. It used to read the
 * build-time `DEFAULT_CHURCH_NAME`, which is the template's placeholder
 * church on every install that sets its name in Admin → Settings rather
 * than regenerating `church.config.ts` — that is, all of them. Every bulk
 * email then went out footed with the wrong church's name. Callers must
 * pass the church name they resolved from `app_settings`.
 */
export function buildUnsubscribeFooter(unsubscribeUrl: string, churchName: string): string {
  const safe = escapeHtml(unsubscribeUrl);
  const name = escapeHtml(churchName);
  return `<hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0 16px" /><p style="font-size:12px;color:#888;font-family:Arial,sans-serif;line-height:1.5;margin:0">You're receiving this email from ${name}. <a href="${safe}" style="color:#888;text-decoration:underline">Unsubscribe</a></p>`;
}

export function generateToken(): string {
  // 32 hex chars from crypto.getRandomValues — Worker-safe.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ResendSendInput {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  unsubscribeUrl: string;
}

export interface ResendSendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

export interface TransactionalSendInput {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface TransactionalSendResult {
  ok: boolean;
  id?: string;
  /** HTTP status (0 on network error) — the queue uses this for 429/403 handling. */
  status: number;
  error?: string;
  retryAfterSeconds?: number;
}

/**
 * Send a transactional/auth email via Resend, surfacing the HTTP status and
 * Retry-After so the email queue can apply rate-limit cooldowns and DLQ routing.
 * Transactional emails intentionally omit List-Unsubscribe headers.
 */
export async function sendTransactionalViaResend(
  input: TransactionalSendInput,
): Promise<TransactionalSendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };
    if (!res.ok) {
      const ra = parseInt(res.headers.get("retry-after") ?? "", 10);
      return {
        ok: false,
        status: res.status,
        error: json.message || json.name || `HTTP ${res.status}`,
        retryAfterSeconds: isNaN(ra) ? undefined : ra,
      };
    }
    return { ok: true, id: json.id, status: res.status };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "Network error" };
  }
}

export async function sendViaResend(input: ResendSendInput): Promise<ResendSendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        headers: {
          "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
      statusCode?: number;
    };
    if (!res.ok) {
      const msg = json.message || json.name || `HTTP ${res.status}`;
      return { ok: false, error: msg };
    }
    return { ok: true, id: json.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}
