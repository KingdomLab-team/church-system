// Verify Supabase "Send Email Hook" requests, which are signed using the
// Standard Webhooks spec (https://www.standardwebhooks.com/). Implemented with
// Web Crypto so it runs on both Node (Vercel) and edge runtimes with no extra
// dependency.
//
// Headers: webhook-id, webhook-timestamp, webhook-signature (space-separated
// list of `v1,<base64sig>`). The secret is the value from the Supabase dashboard
// (Authentication → Hooks → Send Email Hook), typically `v1,whsec_<base64>`.

const TOLERANCE_SECONDS = 5 * 60;

function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function utf8(s: string): ArrayBuffer {
  return new TextEncoder().encode(s).buffer as ArrayBuffer;
}

function bytesToBase64(buf: ArrayBuffer): string {
  const arr = new Uint8Array(buf);
  let bin = "";
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Returns true if the request body + headers carry a valid signature for the
 * given secret and the timestamp is within tolerance.
 */
export async function verifyStandardWebhook(
  rawBody: string,
  headers: Headers,
  secret: string,
): Promise<boolean> {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatureHeader = headers.get("webhook-signature");
  if (!id || !timestamp || !signatureHeader || !secret) return false;

  const ts = parseInt(timestamp, 10);
  if (isNaN(ts)) return false;
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > TOLERANCE_SECONDS) return false;

  // Secret may be `v1,whsec_<b64>`, `whsec_<b64>`, or raw base64.
  const keyB64 = secret.includes("whsec_") ? secret.split("whsec_")[1] : secret;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "raw",
      base64ToBytes(keyB64),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  } catch {
    return false;
  }

  const signed = `${id}.${timestamp}.${rawBody}`;
  const sigBuf = await crypto.subtle.sign("HMAC", key, utf8(signed));
  const expected = bytesToBase64(sigBuf);

  // Header is space-separated `v<version>,<sig>` pairs; compare the sig portion.
  const provided = signatureHeader
    .split(" ")
    .map((part) => (part.includes(",") ? part.split(",")[1] : part));
  return provided.some((sig) => timingSafeEqual(sig, expected));
}
