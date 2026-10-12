import { supabaseAdmin } from "./admin.server";
import {
  decideApply,
  type CurrentStanding,
  type RequestResult,
} from "@/lib/background-check-requests";
import { effectiveStatus, defaultExpiry, type StoredStatus } from "@/lib/background-checks";

// Shared server-side logic for background-check requests.
//
// Lives apart from the server functions because the inbound webhook route needs
// the same code: recording a result by hand and recording one from a provider
// must go through ONE path, or the two will drift and only one of them will be
// the safe one.

export const WEBHOOK_SECRET_KEY = "background_check.webhook_secret";

/** Where a provider posts results. Documented in docs/BACKGROUND_CHECKS.md. */
export const WEBHOOK_PATH = "/api/hooks/background-check";

export async function getWebhookSecret(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", WEBHOOK_SECRET_KEY)
    .maybeSingle();
  return (data?.value ?? "").trim();
}

/** A token with enough entropy that it cannot be walked or guessed. */
export function randomToken(bytes = 24): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Where this person's clearance record stands today. */
export async function currentStanding(contactId: string): Promise<CurrentStanding> {
  const { data } = await supabaseAdmin
    .from("background_checks")
    .select("status, checked_on, expires_on")
    .eq("contact_id", contactId)
    .maybeSingle();
  if (!data) return "none";
  return effectiveStatus({
    status: data.status as StoredStatus,
    checked_on: data.checked_on,
    expires_on: data.expires_on,
  }) as CurrentStanding;
}

export interface ApplyResultInput {
  requestId: string;
  contactId: string;
  result: RequestResult;
  provider: string | null;
  reference: string | null;
  completedOn: string | null;
  expiresOn: string | null;
  notes: string | null;
  source: "staff" | "webhook";
  actorUserId?: string | null;
  externalId?: string | null;
}

export interface ApplyResultOutcome {
  /** Was the person's clearance record actually changed? */
  applied: boolean;
  /** Set when the result was recorded but deliberately not applied. */
  heldReason?: string;
}

/**
 * Record a result against the request, and — when it is safe to — write it onto
 * the person's clearance record.
 *
 * This is the ONLY place `background_checks` is written from the request
 * workflow, and `background_checks` is the only thing the volunteer-signup
 * trigger consults. Everything else in this feature moves paperwork around.
 *
 * `decideApply` decides whether the clearance may be written. The case it
 * refuses — a provider webhook trying to clear somebody a staff member marked
 * NOT cleared — is recorded on the request and surfaced in the admin UI instead,
 * so nothing is lost and no machine overturns a person's safeguarding decision.
 */
export async function applyBackgroundCheckResult(
  input: ApplyResultInput,
): Promise<ApplyResultOutcome> {
  const standing = await currentStanding(input.contactId);
  const decision = decideApply(input.result, standing, input.source);
  const completedOn = input.completedOn || new Date().toISOString().slice(0, 10);

  await supabaseAdmin
    .from("background_check_requests")
    .update({
      status: "completed",
      result: input.result,
      result_notes: input.notes,
      completed_on: completedOn,
      expires_on: input.expiresOn,
      completed_at: new Date().toISOString(),
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.reference ? { provider_reference: input.reference } : {}),
    })
    .eq("id", input.requestId);

  if (decision.apply) {
    await supabaseAdmin.from("background_checks").upsert(
      {
        contact_id: input.contactId,
        status: decision.status as StoredStatus,
        provider: input.provider,
        reference: input.reference,
        checked_on: completedOn,
        expires_on:
          decision.status === "cleared"
            ? input.expiresOn || defaultExpiry(completedOn)
            : input.expiresOn,
        notes: input.notes,
        created_by: input.actorUserId ?? null,
      },
      { onConflict: "contact_id" },
    );
  }

  await supabaseAdmin.from("background_check_request_events").insert({
    request_id: input.requestId,
    to_status: "completed",
    source: input.source,
    actor_user_id: input.actorUserId ?? null,
    external_id: input.externalId ?? null,
    note: decision.apply
      ? `Result: ${input.result === "cleared" ? "cleared" : "not cleared"}${
          input.provider ? ` (${input.provider})` : ""
        }`
      : `Result: cleared, HELD — ${decision.reason}`,
  });

  return decision.apply ? { applied: true } : { applied: false, heldReason: decision.reason };
}

/** Has this exact provider delivery already been recorded? Providers retry. */
export async function alreadyRecorded(externalId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("background_check_request_events")
    .select("id")
    .eq("external_id", externalId)
    .maybeSingle();
  return Boolean(data);
}
