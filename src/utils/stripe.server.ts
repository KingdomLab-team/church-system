// Phase 5: online giving via each church's OWN Stripe account. Keys live in
// app_settings (stripe.secret_key / stripe.publishable_key / stripe.webhook_secret),
// entered by the church in Admin → Settings → Integrations. We call the Stripe
// REST API directly (no SDK dependency) so it runs on serverless/edge.

import { supabaseAdmin } from "@/integrations/supabase/client.server";

export interface StripeConfig {
  secretKey: string;
  publishableKey: string;
  webhookSecret: string;
}

export async function getStripeConfig(): Promise<StripeConfig | null> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", ["stripe.secret_key", "stripe.publishable_key", "stripe.webhook_secret"]);
  const m: Record<string, string> = {};
  for (const row of data ?? []) m[row.key] = (row.value ?? "").trim();
  if (!m["stripe.secret_key"]) return null;
  return {
    secretKey: m["stripe.secret_key"],
    publishableKey: m["stripe.publishable_key"] ?? "",
    webhookSecret: m["stripe.webhook_secret"] ?? "",
  };
}

/** Flatten nested params into Stripe's bracketed form-encoding. */
function formEncode(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") out.push(...formEncode(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export interface CheckoutParams {
  secretKey: string;
  amountCents: number;
  fund: string;
  recurring: boolean;
  /**
   * Offer bank transfer (ACH) as well as card.
   *
   * Off unless a church turns it on, because a Stripe account that has not
   * enabled `us_bank_account` rejects the whole session rather than quietly
   * offering one fewer option — which would break giving entirely.
   *
   * Only ever offered on ONE-OFF gifts here: an ACH subscription needs a
   * mandate flow this product does not have, and half-supporting it would
   * produce recurring gifts that silently stop.
   */
  allowBankTransfer?: boolean;
  successUrl: string;
  cancelUrl: string;
  /** Existing Stripe customer, so returning givers see their saved cards. */
  customer?: string;
  /** Pre-fill the email for guests (Stripe creates the customer on payment). */
  customerEmail?: string;
  /** Our user id, echoed back on the webhook so the gift links to the account. */
  clientReferenceId?: string;
}

/** Create a Stripe Checkout Session; returns the hosted-payment URL. */
export async function createCheckoutSession(
  p: CheckoutParams,
): Promise<{ url: string } | { error: string }> {
  const body: Record<string, unknown> = {
    mode: p.recurring ? "subscription" : "payment",
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    "line_items[0][quantity]": 1,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": p.amountCents,
    "line_items[0][price_data][product_data][name]": `Gift to ${p.fund}`,
    "metadata[fund]": p.fund,
    "metadata[kind]": p.recurring ? "recurring" : "one_time",
  };
  // Explicit payment methods. Without this, Checkout silently falls back to
  // whatever the church happens to have enabled in their Stripe dashboard, and
  // the product has no idea what it is offering.
  body["payment_method_types[0]"] = "card";
  if (p.allowBankTransfer && !p.recurring) {
    body["payment_method_types[1]"] = "us_bank_account";
  }
  if (p.customer) body.customer = p.customer;
  else if (p.customerEmail) body.customer_email = p.customerEmail;
  if (p.clientReferenceId) {
    body.client_reference_id = p.clientReferenceId;
    body["metadata[user_id]"] = p.clientReferenceId;
  }
  if (p.recurring) {
    body["line_items[0][price_data][recurring][interval]"] = "month";
    // Carry the fund onto the subscription so renewal invoices know it.
    body["subscription_data[metadata][fund]"] = p.fund;
    body["subscription_data[metadata][kind]"] = "recurring";
    if (p.clientReferenceId) body["subscription_data[metadata][user_id]"] = p.clientReferenceId;
    // Save the card on the customer so the billing portal can manage it.
    if (p.customer) body["payment_method_collection"] = "always";
  }

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${p.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formEncode(body).join("&"),
    });
    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      return { error: json.error?.message || `Stripe error (HTTP ${res.status})` };
    }
    return { url: json.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not reach Stripe." };
  }
}

/** Find the Stripe customer for an email, or create one. */
export async function findOrCreateCustomer(p: {
  secretKey: string;
  email: string;
  name?: string;
}): Promise<{ id: string } | { error: string }> {
  const headers = {
    Authorization: `Bearer ${p.secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  try {
    const search = await fetch(
      `https://api.stripe.com/v1/customers?email=${encodeURIComponent(p.email)}&limit=1`,
      { headers },
    );
    const found = (await search.json().catch(() => ({}))) as { data?: Array<{ id: string }> };
    if (search.ok && found.data && found.data[0]?.id) return { id: found.data[0].id };

    const created = await fetch("https://api.stripe.com/v1/customers", {
      method: "POST",
      headers,
      body: formEncode({ email: p.email, ...(p.name ? { name: p.name } : {}) }).join("&"),
    });
    const json = (await created.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!created.ok || !json.id) {
      return { error: json.error?.message || `Stripe error (HTTP ${created.status})` };
    }
    return { id: json.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not reach Stripe." };
  }
}

/**
 * Stripe Billing Portal session: lets a giver update their card or cancel a
 * recurring gift without calling the office. Requires the church to have
 * enabled the portal once in the Stripe dashboard (Settings → Billing →
 * Customer portal), which the returned error explains when it hasn't.
 */
export async function createBillingPortalSession(p: {
  secretKey: string;
  customer: string;
  returnUrl: string;
}): Promise<{ url: string } | { error: string }> {
  try {
    const res = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${p.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formEncode({ customer: p.customer, return_url: p.returnUrl }).join("&"),
    });
    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      return { error: json.error?.message || `Stripe error (HTTP ${res.status})` };
    }
    return { url: json.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not reach Stripe." };
  }
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Verify a Stripe webhook signature (`Stripe-Signature: t=...,v1=...`). Stripe
 * HMAC-SHA256s `${t}.${rawBody}` with the endpoint secret used as a raw UTF-8 key
 * and hex-encodes it. 5-minute timestamp tolerance.
 */
export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): Promise<boolean> {
  if (!signatureHeader || !secret) return false;
  const parts = signatureHeader.split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const v1s = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || v1s.length === 0) return false;

  const ts = parseInt(t, 10);
  if (isNaN(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret).buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${t}.${rawBody}`).buffer as ArrayBuffer,
  );
  const expected = toHex(sig);
  return v1s.some((v) => timingSafeEqualHex(v, expected));
}

// ---------------------------------------------------------------------------
// Event registration
// ---------------------------------------------------------------------------
export interface RegistrationCheckoutParams {
  secretKey: string;
  /** What is collected NOW — a deposit, or the whole amount. Always > 0. */
  amountCents: number;
  eventTitle: string;
  /** "2 x Camper" etc., so the Stripe receipt is legible. */
  description: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
  clientReferenceId?: string;
  /**
   * When the checkout session should stop working, matched to the seat hold so
   * Stripe cannot take money for a place that has already gone back (PAY-02).
   */
  expiresAt?: Date;
  /**
   * Echoed back on the webhook. Kept SMALL on purpose: Stripe caps metadata at
   * 500 characters per value and 50 keys, so the full registration payload
   * lives in `event_registration_holds` and only the hold's id travels here.
   */
  holdId: string;
  settingsId: string;
  eventId: string;
}

/**
 * Checkout for an event registration.
 *
 * Deliberately a separate function from `createCheckoutSession` (giving):
 * registrations are one-time only, carry different metadata, and must never
 * accidentally inherit the subscription branch. Giving and registrations
 * failing together would be worse than a little duplication here.
 */
export async function createRegistrationCheckout(
  p: RegistrationCheckoutParams,
): Promise<{ url: string; sessionId: string } | { error: string }> {
  const body: Record<string, unknown> = {
    mode: "payment",
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    "line_items[0][quantity]": 1,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": p.amountCents,
    "line_items[0][price_data][product_data][name]": p.eventTitle,
    "line_items[0][price_data][product_data][description]": p.description.slice(0, 300),
    "metadata[kind]": "event_registration",
    "metadata[hold_id]": p.holdId,
    "metadata[settings_id]": p.settingsId,
    "metadata[event_id]": p.eventId,
  };
  if (p.customerEmail) body.customer_email = p.customerEmail;
  if (p.clientReferenceId) body.client_reference_id = p.clientReferenceId;
  // PAY-02: the session dies with the hold, so Stripe cannot take money for a
  // seat that went back on the shelf. Stripe requires at least 30 minutes from
  // now, which is also the hold length, so a hold shortened below that would be
  // rejected; clamp rather than fail a registration over a config change.
  if (p.expiresAt) {
    const minimum = Math.floor(Date.now() / 1000) + 30 * 60;
    body.expires_at = Math.max(Math.floor(p.expiresAt.getTime() / 1000), minimum);
  }

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${p.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formEncode(body).join("&"),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url || !json.id) {
      return { error: json.error?.message || `Stripe error (HTTP ${res.status})` };
    }
    return { url: json.url, sessionId: json.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not reach Stripe." };
  }
}

/**
 * Refund a payment, in whole or in part.
 *
 * `idempotencyKey` is what stops a church clicking Refund twice from returning
 * the money twice: Stripe replays the first response instead of issuing a
 * second refund. The caller passes a key derived from the registration and the
 * amount, so a genuine second partial refund still goes through.
 */
export async function createRefund(p: {
  secretKey: string;
  paymentIntentId: string;
  amountCents?: number;
  idempotencyKey: string;
  reason?: string;
}): Promise<{ id: string; amountCents: number } | { error: string }> {
  const body: Record<string, unknown> = { payment_intent: p.paymentIntentId };
  if (p.amountCents != null) body.amount = p.amountCents;
  if (p.reason) body["metadata[reason]"] = p.reason.slice(0, 300);
  try {
    const res = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${p.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": p.idempotencyKey,
      },
      body: formEncode(body).join("&"),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      amount?: number;
      error?: { message?: string };
    };
    if (!res.ok || !json.id) {
      return { error: json.error?.message || `Stripe error (HTTP ${res.status})` };
    }
    return { id: json.id, amountCents: json.amount ?? p.amountCents ?? 0 };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not reach Stripe." };
  }
}
