// What the inbound background-check webhook accepts, and how it decides a
// delivery is genuine. Pure, so it can be reasoned about and tested without a
// network or a database.
//
// Two ways in, for the same reason the cron worker has three: churches use
// whatever their provider or their connector can actually send.
//   1. A Standard Webhooks signature (webhook-id / webhook-timestamp /
//      webhook-signature). This is the real one, and what the docs recommend.
//   2. `Authorization: Bearer <secret>`, for a Zapier-style connector that
//      cannot compute an HMAC. Still a shared secret over TLS, and refused
//      outright if no secret has been generated.

export type WebhookAuth =
  | { ok: true; via: "signature" | "bearer" }
  | { ok: false; reason: "no_secret" | "unsigned" | "bad_signature" };

export interface WebhookAuthInput {
  /** The configured shared secret, empty when the church has not made one. */
  secret: string;
  /** Whether the Standard Webhooks headers were present AND verified. */
  signaturePresent: boolean;
  signatureValid: boolean;
  /** The raw Authorization header, if any. */
  bearer: string;
}

export function authorizeWebhook(input: WebhookAuthInput): WebhookAuth {
  const secret = input.secret.trim();
  // No secret means the church has not set this up. An open endpoint that
  // writes screening results is not a feature that ships "off by default"; it
  // is a hole, so it is closed until somebody deliberately opens it.
  if (!secret) return { ok: false, reason: "no_secret" };

  if (input.signaturePresent) {
    return input.signatureValid
      ? { ok: true, via: "signature" }
      : { ok: false, reason: "bad_signature" };
  }

  const bearer = input.bearer.trim().replace(/^Bearer\s+/i, "");
  if (bearer && timingSafeEqual(bearer, secret)) return { ok: true, via: "bearer" };
  return { ok: false, reason: bearer ? "bad_signature" : "unsigned" };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------------------
// The payload
// ---------------------------------------------------------------------------
export interface WebhookPayload {
  /** This platform's request id, if the provider was given it. */
  request_id?: string | null;
  /** The provider's own reference, matched against provider_reference. */
  reference?: string | null;
  status?: string | null;
  provider?: string | null;
  completed_on?: string | null;
  expires_on?: string | null;
  notes?: string | null;
  /** The provider's id for this delivery, so a retry is recorded once. */
  event_id?: string | null;
}

export type PayloadProblem = "not_an_object" | "no_identifier" | "bad_date" | "too_long";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

/**
 * Read a delivery into something this platform understands, or say precisely
 * what is wrong with it. Providers get this wrong; a 400 that names the problem
 * is what lets a church's tech person fix it without ringing anybody.
 */
export function parsePayload(
  body: unknown,
): { ok: true; payload: WebhookPayload } | { ok: false; problem: PayloadProblem; detail: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, problem: "not_an_object", detail: "The body must be a JSON object." };
  }
  const b = body as Record<string, unknown>;
  const requestId = str(b.request_id, 64);
  const reference = str(b.reference, 200);
  if (!requestId && !reference) {
    return {
      ok: false,
      problem: "no_identifier",
      detail: "Include either request_id (from this site) or reference (your own).",
    };
  }
  if (requestId && !UUID.test(requestId)) {
    return { ok: false, problem: "no_identifier", detail: "request_id must be a UUID." };
  }
  for (const key of ["completed_on", "expires_on"] as const) {
    const v = b[key];
    if (v != null && (typeof v !== "string" || !DATE.test(v))) {
      return { ok: false, problem: "bad_date", detail: `${key} must look like 2026-09-12.` };
    }
  }
  const notes = str(b.notes, 4000);
  if (typeof b.notes === "string" && b.notes.length > 4000) {
    return { ok: false, problem: "too_long", detail: "notes is limited to 4000 characters." };
  }
  return {
    ok: true,
    payload: {
      request_id: requestId,
      reference,
      status: str(b.status, 80),
      provider: str(b.provider, 120),
      completed_on: str(b.completed_on, 10),
      expires_on: str(b.expires_on, 10),
      notes,
      event_id: str(b.event_id, 200),
    },
  };
}

/**
 * The key that makes a redelivery a no-op.
 *
 * Providers retry. The provider's own `event_id` is used when it sends one;
 * otherwise a key is built from what the delivery actually says, so the same
 * result posted twice is recorded once and a genuinely different result later
 * is still recorded.
 */
export function deliveryKey(p: WebhookPayload): string {
  if (p.event_id) return `bc:event:${p.event_id}`;
  return `bc:derived:${p.request_id ?? ""}:${p.reference ?? ""}:${p.status ?? ""}:${p.completed_on ?? ""}`;
}
