import { createFileRoute } from "@tanstack/react-router";
import { verifyStandardWebhook } from "@/utils/standard-webhooks.server";
import { supabaseAdmin } from "@/utils/admin.server";
import {
  alreadyRecorded,
  applyBackgroundCheckResult,
  getWebhookSecret,
} from "@/utils/background-check-requests.server";
import {
  authorizeWebhook,
  deliveryKey,
  parsePayload,
  type WebhookPayload,
} from "@/lib/background-check-webhook";
import { acceptedOutcomeWords, readOutcome } from "@/lib/background-check-requests";

// Inbound background-check results, from any provider.
//
// DELIBERATELY VENDOR-NEUTRAL. There is no SDK, no vendor-shaped payload and no
// account anywhere in this file. A screening company, a denominational service,
// or a Zapier/Make scenario watching an inbox can all post the same small JSON
// document. The payload is documented in docs/BACKGROUND_CHECKS.md.
//
// Authentication is a shared secret the church generates in the admin screen,
// checked the same way the Supabase email hook is (Standard Webhooks HMAC),
// with a plain bearer token accepted for connectors that cannot sign. Until a
// secret exists this endpoint refuses everything: an open endpoint that writes
// screening results is a hole, not a default.
//
// Safety properties this handler is responsible for:
//   * an unrecognised status word is REJECTED, never optimistically read as a
//     pass (see readOutcome);
//   * a redelivered result is recorded once (see deliveryKey);
//   * a result can never overturn a staff member's "not cleared" — that case is
//     recorded and held for a person (see applyBackgroundCheckResult).

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const Route = createFileRoute("/api/hooks/background-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = await getWebhookSecret();
        const rawBody = await request.text();

        const signaturePresent = Boolean(
          request.headers.get("webhook-signature") && request.headers.get("webhook-id"),
        );
        const auth = authorizeWebhook({
          secret,
          signaturePresent,
          signatureValid:
            signaturePresent && secret
              ? await verifyStandardWebhook(rawBody, request.headers, secret)
              : false,
          bearer: request.headers.get("authorization") ?? "",
        });
        if (!auth.ok) {
          // The reason is deliberately vague to a caller and specific in the
          // response only where it cannot help an attacker.
          return json(
            {
              ok: false,
              error:
                auth.reason === "no_secret"
                  ? "This site has not been set up to receive background-check results."
                  : "Unauthorized",
            },
            auth.reason === "no_secret" ? 503 : 401,
          );
        }

        let body: unknown;
        try {
          body = JSON.parse(rawBody);
        } catch {
          return json({ ok: false, error: "The body must be valid JSON." }, 400);
        }
        const parsed = parsePayload(body);
        if (!parsed.ok) return json({ ok: false, error: parsed.detail }, 400);
        const payload: WebhookPayload = parsed.payload;

        const outcome = readOutcome(payload.status);
        if (outcome.kind === "unknown") {
          // Never guess. A word read optimistically is somebody working with
          // children who should not be.
          return json(
            {
              ok: false,
              error: `Unrecognised status ${JSON.stringify(payload.status ?? null)}.`,
              accepted: acceptedOutcomeWords(),
            },
            400,
          );
        }

        // Find the request this is about.
        let query = supabaseAdmin
          .from("background_check_requests")
          .select("id, contact_id, status")
          .limit(1);
        query = payload.request_id
          ? query.eq("id", payload.request_id)
          : query.eq("provider_reference", payload.reference as string);
        const { data: found } = await query.maybeSingle();
        if (!found) {
          return json({ ok: false, error: "No background-check request matches that." }, 404);
        }

        const key = deliveryKey(payload);
        if (await alreadyRecorded(key)) {
          // Providers retry. Saying "received" to a duplicate is what stops
          // them retrying forever.
          return json({ ok: true, duplicate: true });
        }

        if (outcome.kind === "in_progress") {
          if (found.status === "completed" || found.status === "cancelled") {
            return json({ ok: true, ignored: "already closed" });
          }
          await supabaseAdmin
            .from("background_check_requests")
            .update({
              status: "submitted",
              submitted_at: new Date().toISOString(),
              ...(payload.provider ? { provider: payload.provider } : {}),
              ...(payload.reference ? { provider_reference: payload.reference } : {}),
            })
            .eq("id", found.id);
          await supabaseAdmin.from("background_check_request_events").insert({
            request_id: found.id,
            to_status: "submitted",
            source: "webhook",
            external_id: key,
            note: `Provider says it is in progress${payload.provider ? ` (${payload.provider})` : ""}`,
          });
          return json({ ok: true, status: "submitted" });
        }

        if (outcome.kind === "cancelled") {
          if (found.status === "completed") {
            return json({ ok: true, ignored: "a result was already recorded" });
          }
          await supabaseAdmin
            .from("background_check_requests")
            .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
            .eq("id", found.id);
          await supabaseAdmin.from("background_check_request_events").insert({
            request_id: found.id,
            to_status: "cancelled",
            source: "webhook",
            external_id: key,
            note: "Provider cancelled the check",
          });
          return json({ ok: true, status: "cancelled" });
        }

        if (found.status === "completed") {
          return json({ ok: true, ignored: "a result was already recorded" });
        }

        const applied = await applyBackgroundCheckResult({
          requestId: found.id,
          contactId: found.contact_id,
          result: outcome.result,
          provider: payload.provider ?? null,
          reference: payload.reference ?? null,
          completedOn: payload.completed_on ?? null,
          expiresOn: payload.expires_on ?? null,
          notes: payload.notes ?? null,
          source: "webhook",
          externalId: key,
        });

        // A held result is still a successful delivery — the provider did its
        // job. Retrying would not change the answer; a human has to look.
        return json({
          ok: true,
          status: "completed",
          result: outcome.result,
          applied: applied.applied,
          ...(applied.heldReason ? { held: applied.heldReason } : {}),
        });
      },
    },
  },
});
