import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { sendViaResend } from "./email.server";
import {
  WEBHOOK_PATH,
  WEBHOOK_SECRET_KEY,
  applyBackgroundCheckResult,
  randomToken,
} from "./background-check-requests.server";
import { advanceError, consentPath, type RequestStatus } from "@/lib/background-check-requests";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";

// Background-check REQUESTS: ordering a check, chasing it, recording what came
// back. Staff read, admins write — the same boundary the existing tracking has
// always had. Nothing here loosens the volunteer sign-up block.

const uuid = z.string().uuid();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function roleOf(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  const isAdmin = roles.some((r) => r === "admin" || r === "superadmin");
  return { isAdmin, isStaff: isAdmin || roles.includes("leader") };
}
async function assertStaff(userId: string) {
  const r = await roleOf(userId);
  if (!r.isStaff) throw new Error("Staff access only");
  return r;
}
async function assertAdmin(userId: string) {
  const r = await roleOf(userId);
  if (!r.isAdmin) throw new Error("Admin access only");
  return r;
}

function origin(): string {
  const o = getRequestHeader("origin");
  if (o) return o.replace(/\/$/, "");
  const host = getRequestHeader("host");
  return host ? `https://${host}` : "";
}

const REQUEST_COLUMNS =
  "id, contact_id, status, provider, provider_reference, consent_form_id, consent_submission_id, consent_token, result, result_notes, completed_on, expires_on, requested_at, consent_sent_at, consent_signed_at, submitted_at, completed_at, cancelled_at, last_nudged_at, notes, updated_at";

export interface RequestRow {
  id: string;
  contact_id: string;
  name: string;
  email: string | null;
  status: RequestStatus;
  provider: string | null;
  provider_reference: string | null;
  consent_form_id: string | null;
  consent_slug: string | null;
  consent_token: string | null;
  consent_submission_id: string | null;
  result: "cleared" | "not_cleared" | null;
  result_notes: string | null;
  completed_on: string | null;
  expires_on: string | null;
  requested_at: string;
  consent_sent_at: string | null;
  consent_signed_at: string | null;
  submitted_at: string | null;
  last_nudged_at: string | null;
  notes: string | null;
}

/** Every request, plus the forms a church could use for consent. Staff only. */
export const listBackgroundCheckRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdmin } = await assertStaff(context.userId);
    const [{ data: rows }, { data: forms }, { data: secret }] = await Promise.all([
      supabaseAdmin
        .from("background_check_requests")
        .select(REQUEST_COLUMNS)
        .order("requested_at", { ascending: false })
        .limit(500),
      supabaseAdmin.from("forms").select("id, slug, title, status").order("title"),
      supabaseAdmin.from("app_settings").select("key").eq("key", WEBHOOK_SECRET_KEY).maybeSingle(),
    ]);

    const list = rows ?? [];
    const contactIds = [...new Set(list.map((r) => r.contact_id))];
    const { data: contacts } = contactIds.length
      ? await supabaseAdmin
          .from("contacts")
          .select("id, first_name, last_name, email")
          .in("id", contactIds)
      : {
          data: [] as {
            id: string;
            first_name: string;
            last_name: string | null;
            email: string | null;
          }[],
        };
    const byContact = new Map((contacts ?? []).map((c) => [c.id, c]));
    const formById = new Map((forms ?? []).map((f) => [f.id, f]));

    return {
      isAdmin,
      // The secret itself is never returned — only whether one exists.
      webhook: {
        path: WEBHOOK_PATH,
        url: `${origin()}${WEBHOOK_PATH}`,
        configured: Boolean(secret),
      },
      forms: (forms ?? []).map((f) => ({
        id: f.id,
        slug: f.slug,
        title: f.title,
        status: f.status,
      })),
      rows: list.map((r): RequestRow => {
        const c = byContact.get(r.contact_id);
        return {
          id: r.id,
          contact_id: r.contact_id,
          name: `${c?.first_name ?? ""} ${c?.last_name ?? ""}`.trim() || "(deleted contact)",
          email: c?.email ?? null,
          status: r.status as RequestStatus,
          provider: r.provider,
          provider_reference: r.provider_reference,
          consent_form_id: r.consent_form_id,
          consent_slug: r.consent_form_id ? (formById.get(r.consent_form_id)?.slug ?? null) : null,
          consent_token: r.consent_token,
          consent_submission_id: r.consent_submission_id,
          result: r.result as "cleared" | "not_cleared" | null,
          result_notes: r.result_notes,
          completed_on: r.completed_on,
          expires_on: r.expires_on,
          requested_at: r.requested_at,
          consent_sent_at: r.consent_sent_at,
          consent_signed_at: r.consent_signed_at,
          submitted_at: r.submitted_at,
          last_nudged_at: r.last_nudged_at,
          notes: r.notes,
        };
      }),
    };
  });

/** The paper trail for one request. Staff only. */
export const getBackgroundCheckRequestEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ request_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: events } = await supabaseAdmin
      .from("background_check_request_events")
      .select("id, from_status, to_status, source, actor_user_id, note, created_at")
      .eq("request_id", data.request_id)
      .order("created_at", { ascending: false })
      .limit(200);
    const actorIds = [
      ...new Set((events ?? []).map((e) => e.actor_user_id).filter((x): x is string => Boolean(x))),
    ];
    const { data: profiles } = actorIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", actorIds)
      : {
          data: [] as {
            id: string;
            first_name: string | null;
            last_name: string | null;
            email: string | null;
          }[],
        };
    const nameById = new Map(
      (profiles ?? []).map((p) => [
        p.id,
        `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.email || "Someone",
      ]),
    );
    return (events ?? []).map((e) => ({
      id: e.id,
      from_status: e.from_status,
      to_status: e.to_status,
      source: e.source,
      note: e.note,
      created_at: e.created_at,
      actor: e.actor_user_id ? (nameById.get(e.actor_user_id) ?? "Someone") : null,
    }));
  });

/**
 * Open a request. Admin only.
 *
 * Writes nothing to `background_checks`: asking for a check must never change
 * whether somebody may serve. A person already cleared keeps their clearance
 * while their renewal is in flight; a person who is not stays blocked.
 */
export const createBackgroundCheckRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        contact_id: uuid,
        provider: z.string().trim().max(120).nullable().default(null),
        consent_form_id: uuid.nullable().default(null),
        notes: z.string().trim().max(4000).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: open } = await supabaseAdmin
      .from("background_check_requests")
      .select("id")
      .eq("contact_id", data.contact_id)
      .in("status", ["requested", "consent_sent", "consent_signed", "submitted"])
      .maybeSingle();
    if (open) {
      throw new Error("There is already an open request for this person.");
    }
    const { data: row, error } = await supabaseAdmin
      .from("background_check_requests")
      .insert({
        contact_id: data.contact_id,
        provider: data.provider,
        consent_form_id: data.consent_form_id,
        consent_token: randomToken(),
        notes: data.notes,
        requested_by: context.userId,
      })
      .select("id, consent_token")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id, consent_token: row.consent_token as string };
  });

/** Move a request along. Admin only. */
export const advanceBackgroundCheckRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        request_id: uuid,
        to: z.enum(["consent_sent", "consent_signed", "submitted", "cancelled"]),
        note: z.string().trim().max(1000).nullable().default(null),
        provider: z.string().trim().max(120).nullable().default(null),
        provider_reference: z.string().trim().max(120).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: row } = await supabaseAdmin
      .from("background_check_requests")
      .select("id, status")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!row) throw new Error("That request no longer exists.");
    const problem = advanceError(row.status as RequestStatus, data.to);
    if (problem) throw new Error(problem);

    const now = new Date().toISOString();
    const stamps: Record<string, string> = {
      consent_sent: "consent_sent_at",
      consent_signed: "consent_signed_at",
      submitted: "submitted_at",
      cancelled: "cancelled_at",
    };
    const { error } = await supabaseAdmin
      .from("background_check_requests")
      .update({
        status: data.to,
        [stamps[data.to]]: now,
        ...(data.provider ? { provider: data.provider } : {}),
        ...(data.provider_reference ? { provider_reference: data.provider_reference } : {}),
        ...(data.note ? { notes: data.note } : {}),
      })
      .eq("id", data.request_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Record what came back, by hand. Admin only.
 *
 * The manual path is first-class, not a fallback: most small churches will read
 * a result off a piece of paper and key it in, and a workflow that treats that
 * as the awkward case is a workflow they abandon.
 */
export const recordBackgroundCheckResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        request_id: uuid,
        result: z.enum(["cleared", "not_cleared"]),
        provider: z.string().trim().max(120).nullable().default(null),
        provider_reference: z.string().trim().max(120).nullable().default(null),
        completed_on: isoDay.nullable().default(null),
        expires_on: isoDay.nullable().default(null),
        notes: z.string().trim().max(4000).nullable().default(null),
      })
      .refine((v) => !v.completed_on || !v.expires_on || v.expires_on >= v.completed_on, {
        message: "The renewal date must be on or after the check date",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: row } = await supabaseAdmin
      .from("background_check_requests")
      .select("id, contact_id, status, provider, provider_reference")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!row) throw new Error("That request no longer exists.");
    if (row.status === "completed") throw new Error("A result has already been recorded.");
    if (row.status === "cancelled") throw new Error("That request was cancelled.");

    return applyBackgroundCheckResult({
      requestId: row.id,
      contactId: row.contact_id,
      result: data.result,
      provider: data.provider || row.provider,
      reference: data.provider_reference || row.provider_reference,
      completedOn: data.completed_on,
      expiresOn: data.expires_on,
      notes: data.notes,
      source: "staff",
      actorUserId: context.userId,
    });
  });

export const deleteBackgroundCheckRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ request_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin
      .from("background_check_requests")
      .delete()
      .eq("id", data.request_id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Email somebody their consent link, or nudge them again.
 *
 * Never fails hard when email is not configured: the admin screen always shows
 * the link to copy, so the workflow runs on a site with no Resend account at
 * all. A church should not be blocked from ordering a check because nobody has
 * set up transactional email yet.
 */
export const sendConsentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ request_id: uuid, nudge: z.boolean().default(false) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: row } = await supabaseAdmin
      .from("background_check_requests")
      .select("id, contact_id, status, consent_token, consent_form_id")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!row) throw new Error("That request no longer exists.");
    if (!row.consent_form_id) {
      return { ok: false as const, reason: "no_form" as const };
    }

    const [{ data: contact }, { data: form }, { data: settings }] = await Promise.all([
      supabaseAdmin
        .from("contacts")
        .select("first_name, email")
        .eq("id", row.contact_id)
        .maybeSingle(),
      supabaseAdmin
        .from("forms")
        .select("slug, title, status")
        .eq("id", row.consent_form_id)
        .maybeSingle(),
      supabaseAdmin
        .from("app_settings")
        .select("key, value")
        .in("key", ["resend.api_key", "resend.from_address", "church.name"]),
    ]);
    if (!form) return { ok: false as const, reason: "no_form" as const };
    if (form.status === "draft") return { ok: false as const, reason: "form_draft" as const };

    const cfg: Record<string, string> = {};
    for (const s of settings ?? []) cfg[s.key] = (s.value ?? "").trim();
    const churchName = cfg["church.name"] || DEFAULT_CHURCH_NAME;
    const link = `${origin()}${consentPath(form.slug, row.consent_token ?? "")}`;

    const stamp = data.nudge
      ? { last_nudged_at: new Date().toISOString() }
      : {
          consent_sent_at: new Date().toISOString(),
          ...(row.status === "requested" ? { status: "consent_sent" } : {}),
        };
    await supabaseAdmin.from("background_check_requests").update(stamp).eq("id", row.id);
    await supabaseAdmin.from("background_check_request_events").insert({
      request_id: row.id,
      to_status: data.nudge ? null : "consent_sent",
      source: "staff",
      actor_user_id: context.userId,
      note: data.nudge ? "Nudged" : "Consent link sent",
    });

    if (!contact?.email) return { ok: false as const, reason: "no_email" as const, link };
    if (!cfg["resend.api_key"] || !cfg["resend.from_address"]) {
      return { ok: false as const, reason: "email_not_configured" as const, link };
    }

    const greeting = contact.first_name ? `Hi ${contact.first_name},` : "Hello,";
    const sent = await sendViaResend({
      apiKey: cfg["resend.api_key"],
      from: cfg["resend.from_address"],
      to: contact.email,
      subject: data.nudge
        ? `Reminder: ${churchName} needs your background-check consent`
        : `${churchName}: background-check consent form`,
      html: `<p>${greeting}</p>
<p>Before you can serve in this role, ${churchName} needs your written consent to run a background check. It takes a couple of minutes.</p>
<p><a href="${link}">Open the consent form</a></p>
<p>If the link does not work, copy and paste this into your browser:<br>${link}</p>
<p>This link is personal to you — please do not forward it.</p>
<p>Thank you,<br>${churchName}</p>`,
      unsubscribeUrl: `${origin()}/app/settings`,
    });
    return sent.ok
      ? { ok: true as const, link }
      : { ok: false as const, reason: "send_failed" as const, link, error: sent.error };
  });

/**
 * Generate (or replace) the shared secret a provider signs with. Admin only,
 * and the secret is shown once — it is never readable again, here or from a
 * browser, because it is classified as an integration credential.
 */
export const rotateBackgroundCheckWebhookSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    // Standard base64, padding kept: the verifier base64-decodes this, and a
    // url-safe variant would not decode.
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const secret = `whsec_${btoa(String.fromCharCode(...raw))}`;
    const { error } = await supabaseAdmin
      .from("app_settings")
      .upsert({ key: WEBHOOK_SECRET_KEY, value: secret, updated_by: context.userId });
    if (error) throw new Error(error.message);
    return { secret, url: `${origin()}${WEBHOOK_PATH}` };
  });
