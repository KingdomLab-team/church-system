// Server-only helpers for trigger-based admin notifications.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { sendViaResend, escapeHtml } from "./email.server";
import { sendPushToUsers } from "./push.server";

export { ALL_TRIGGER_KEYS, TRIGGER_LABELS, type TriggerKey } from "./notifications.shared";
import { TRIGGER_LABELS, TRIGGER_APP_PATHS, type TriggerKey } from "./notifications.shared";

interface ResolvedRecipients {
  emails: string[];
  /** Staff profile ids that get the same alert as a push (the "staff" category). */
  staffIds: string[];
  apiKey: string;
  from: string;
  churchName: string;
  siteUrl: string;
}

async function resolveRecipients(triggerKey: TriggerKey): Promise<ResolvedRecipients | null> {
  const [{ data: row }, { data: settings }] = await Promise.all([
    supabaseAdmin
      .from("notification_recipients")
      .select("staff_user_ids, extra_emails, forward_to_office")
      .eq("trigger_key", triggerKey)
      .maybeSingle(),
    supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", [
        "resend.api_key",
        "resend.from_address",
        "church.email",
        "church.name",
        "church.website_url",
      ]),
  ]);

  const cfg: Record<string, string> = {};
  for (const s of settings ?? []) cfg[s.key] = (s.value ?? "").trim();
  const apiKey = cfg["resend.api_key"];
  const from = cfg["resend.from_address"];

  const emails = new Set<string>();

  // Safety net: override always also notifies admins
  let staffIds = row?.staff_user_ids ?? [];
  if (triggerKey === "checkout_override") {
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    staffIds = Array.from(new Set([...staffIds, ...(admins ?? []).map((a) => a.user_id)]));
  }

  if (staffIds.length > 0) {
    const { data: profs } = await supabaseAdmin.from("profiles").select("email").in("id", staffIds);
    for (const p of profs ?? []) {
      if (p.email) emails.add(p.email.trim().toLowerCase());
    }
  }

  for (const e of row?.extra_emails ?? []) {
    const v = (e ?? "").trim().toLowerCase();
    if (v) emails.add(v);
  }

  if (row?.forward_to_office && cfg["church.email"]) {
    emails.add(cfg["church.email"].trim().toLowerCase());
  }

  return {
    emails: Array.from(emails),
    staffIds,
    apiKey: apiKey ?? "",
    from: from ?? "",
    churchName: cfg["church.name"] || DEFAULT_CHURCH_NAME,
    siteUrl: cfg["church.website_url"] || "",
  };
}

function wrap(
  churchName: string,
  title: string,
  intro: string,
  rows: [string, string][],
  ctaUrl?: string,
  ctaLabel?: string,
) {
  const body = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#666;vertical-align:top;white-space:nowrap"><strong>${escapeHtml(k)}</strong></td><td style="padding:6px 0;color:#222;white-space:pre-wrap">${escapeHtml(v || "—")}</td></tr>`,
    )
    .join("");
  const cta =
    ctaUrl && ctaLabel
      ? `<p style="margin:20px 0 0"><a href="${escapeHtml(ctaUrl)}" style="background:#1e3a5f;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(ctaLabel)}</a></p>`
      : "";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#222">
    <h2 style="margin:0 0 8px;color:#1e3a5f">${escapeHtml(title)}</h2>
    <p style="margin:0 0 16px;color:#666">${escapeHtml(intro)}</p>
    <table style="border-collapse:collapse;width:100%;max-width:560px"><tbody>${body}</tbody></table>
    ${cta}
    <p style="margin:24px 0 0;font-size:12px;color:#999">Sent from ${escapeHtml(churchName)} admin notifications.</p>
  </div>`;
}

interface RenderedEmail {
  subject: string;
  html: string;
}

export async function buildNotificationEmail(
  triggerKey: TriggerKey,
  payload: Record<string, unknown>,
  churchName: string,
  siteUrl: string,
): Promise<RenderedEmail | null> {
  const get = (k: string) => {
    const v = payload[k];
    return v == null ? "" : String(v);
  };

  switch (triggerKey) {
    case "assistance.prayer":
    case "assistance.financial":
    case "assistance.resource": {
      const kindLabel = triggerKey.split(".")[1];
      const rows: [string, string][] = [
        ["Type", kindLabel.charAt(0).toUpperCase() + kindLabel.slice(1)],
        ["Submitter", get("submitter_name")],
        ["Email", get("submitter_email")],
        ["Phone", get("submitter_phone")],
        ["Subject", get("subject")],
        ["Details", get("details")],
      ];
      return {
        subject: `[${churchName}] New ${kindLabel} request — ${get("submitter_name") || "Anonymous"}`,
        html: wrap(
          churchName,
          `New ${kindLabel} request`,
          "A new request was submitted.",
          rows,
          siteUrl ? `${siteUrl}/admin/requests` : undefined,
          "Open in admin",
        ),
      };
    }
    case "facility_rental": {
      const rows: [string, string][] = [
        ["Facility", get("facility_name")],
        ["Requester", get("requester_name")],
        ["Email", get("requester_email")],
        ["Phone", get("requester_phone")],
        ["Organization", get("organization")],
        ["Purpose", get("purpose")],
        ["Attendees", get("attendee_count")],
        ["Starts", get("starts_at")],
        ["Ends", get("ends_at")],
        ["Message", get("message")],
      ];
      return {
        subject: `[${churchName}] New facility rental request — ${get("requester_name") || "Unknown"}`,
        html: wrap(
          churchName,
          "New facility rental request",
          "A new rental request was submitted.",
          rows,
          siteUrl ? `${siteUrl}/admin/facilities` : undefined,
          "Open in admin",
        ),
      };
    }
    case "membership_request": {
      const rows: [string, string][] = [
        ["Name", get("full_name")],
        ["Email", get("email")],
        ["Status", get("requested_status")],
        ["Address", get("address")],
      ];
      return {
        subject: `[${churchName}] New membership request — ${get("full_name") || "New user"}`,
        html: wrap(
          churchName,
          "New membership request",
          "Someone signed up and indicated interest in membership.",
          rows,
          siteUrl ? `${siteUrl}/admin/membership` : undefined,
          "Open in admin",
        ),
      };
    }
    case "friend_invite": {
      const rows: [string, string][] = [
        ["Inviter", get("inviter_name")],
        ["Invited name", `${get("first_name")} ${get("last_name")}`.trim()],
        ["Invited email", get("email")],
        ["Status", get("status")],
      ];
      return {
        subject: `[${churchName}] Friend invite sent`,
        html: wrap(churchName, "Friend invite sent", "A member sent a friend invite.", rows),
      };
    }
    case "form_submission": {
      const answers = Array.isArray(payload.answers)
        ? (payload.answers as { label: string; value: string }[])
        : [];
      const rows: [string, string][] = [
        ["Form", get("form_title")],
        ["Submitted by", get("submitter") || "Anonymous"],
        ...answers.map((a): [string, string] => [a.label, a.value]),
      ];
      return {
        subject: `[${churchName}] New submission — ${get("form_title") || "form"}`,
        html: wrap(
          churchName,
          `New submission: ${get("form_title")}`,
          "Someone filled out one of your forms.",
          rows,
          siteUrl && get("form_id") ? `${siteUrl}/admin/forms/${get("form_id")}` : undefined,
          "Open submissions",
        ),
      };
    }
    case "workflow_assigned":
    case "workflow_overdue": {
      const overdue = triggerKey === "workflow_overdue";
      const cards = Array.isArray(payload.cards)
        ? (payload.cards as { person: string; workflow: string; step: string; due: string }[])
        : [];
      const rows: [string, string][] = cards.map((c): [string, string] => [
        c.person,
        `${c.workflow} · ${c.step}${c.due ? ` · due ${c.due}` : ""}`,
      ]);
      const n = cards.length;
      return {
        subject: `[${churchName}] ${overdue ? `${n} overdue follow-up${n === 1 ? "" : "s"}` : `${n} new follow-up${n === 1 ? "" : "s"} assigned to you`}`,
        html: wrap(
          churchName,
          overdue ? "Overdue follow-ups" : "New follow-ups assigned to you",
          overdue
            ? "These people are waiting on a step that is past its due date."
            : "You have been asked to follow up with these people.",
          rows,
          siteUrl ? `${siteUrl}/admin/workflows` : undefined,
          "Open my cards",
        ),
      };
    }
    case "background_check_expiring": {
      const people = Array.isArray(payload.people)
        ? (payload.people as { name: string; when: string; expires_on: string }[])
        : [];
      const rows: [string, string][] = people.map((p): [string, string] => [
        p.name,
        `${p.when} (${p.expires_on})`,
      ]);
      const n = people.length;
      return {
        subject: `[${churchName}] ${n} background check${n === 1 ? "" : "s"} expiring or expired`,
        html: wrap(
          churchName,
          "Background checks to renew",
          "These people serve with children and their clearance is lapsing. Until a check is renewed and marked cleared they cannot sign up for roles that require one.",
          rows,
          siteUrl ? `${siteUrl}/admin/background-checks` : undefined,
          "Open background checks",
        ),
      };
    }
    case "checkout_override": {
      const rows: [string, string][] = [
        ["Child", get("child_name")],
        [
          "Released to",
          `${get("released_to_name")}${get("released_to_relationship") ? ` (${get("released_to_relationship")})` : ""}`,
        ],
        ["Reason", get("reason")],
        ["Performed by", get("performed_by_name")],
        ["Co-signed by", get("co_signed_by_name")],
        ["Parents on file", get("parent_names")],
        ["When", get("when")],
      ];
      return {
        subject: `[${churchName}] Check-out override — ${get("child_name") || "child"}`,
        html: wrap(
          churchName,
          "Check-out override",
          "A staff override check-out was performed.",
          rows,
          siteUrl ? `${siteUrl}/admin/checkin/overrides` : undefined,
          "Open override log",
        ),
      };
    }
  }
}

/**
 * Send the email + staff push for a trigger. `extra` adds recipients that are
 * configured on the record itself (e.g. a form's own notify list) on top of
 * the global Settings > Notifications recipients for the trigger.
 */
export async function notifyTrigger(
  triggerKey: TriggerKey,
  payload: Record<string, unknown>,
  extra?: { emails?: string[]; staffIds?: string[] },
): Promise<{ sent: number; failed: number; skipped: boolean }> {
  try {
    const resolved = await resolveRecipients(triggerKey);
    if (!resolved) return { sent: 0, failed: 0, skipped: true };
    if (extra?.staffIds?.length) {
      resolved.staffIds = Array.from(new Set([...resolved.staffIds, ...extra.staffIds]));
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("email")
        .in("id", extra.staffIds);
      for (const p of profs ?? []) if (p.email) resolved.emails.push(p.email.trim().toLowerCase());
    }
    for (const e of extra?.emails ?? []) {
      const v = e.trim().toLowerCase();
      if (v) resolved.emails.push(v);
    }
    resolved.emails = Array.from(new Set(resolved.emails));
    const email = await buildNotificationEmail(
      triggerKey,
      payload,
      resolved.churchName,
      resolved.siteUrl,
    );
    if (!email) return { sent: 0, failed: 0, skipped: true };

    // Push is an additional channel for the same staff recipients (honoring
    // each person's "staff alerts" preference); it never replaces email.
    if (resolved.staffIds.length > 0) {
      void sendPushToUsers({
        userIds: resolved.staffIds,
        category: "staff",
        title: TRIGGER_LABELS[triggerKey],
        body: email.subject.replace(/^\[[^\]]*\]\s*/, ""),
        url: TRIGGER_APP_PATHS[triggerKey] ?? "/app",
        tag: `trigger-${triggerKey}`,
      }).catch(() => undefined);
    }

    if (!resolved.apiKey || !resolved.from || resolved.emails.length === 0) {
      return { sent: 0, failed: 0, skipped: true };
    }

    let sent = 0;
    let failed = 0;
    for (const to of resolved.emails) {
      const r = await sendViaResend({
        apiKey: resolved.apiKey,
        from: resolved.from,
        to,
        subject: email.subject,
        html: email.html,
        unsubscribeUrl: resolved.siteUrl
          ? `${resolved.siteUrl}/admin/settings`
          : "https://example.com/",
      });
      if (r.ok) sent++;
      else failed++;
    }
    return { sent, failed, skipped: false };
  } catch (e) {
    console.error("notifyTrigger failed", triggerKey, e);
    return { sent: 0, failed: 0, skipped: true };
  }
}
