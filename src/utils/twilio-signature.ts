import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Validate a Twilio webhook request signature.
 * See: https://www.twilio.com/docs/usage/webhooks/webhooks-security
 *
 * Algorithm:
 *   data = fullUrl + each key+value (sorted alphabetically by key, no separators)
 *   signature = base64(HMAC-SHA1(authToken, data))
 *   compare to X-Twilio-Signature header
 */
export function validateTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null | undefined,
): boolean {
  if (!authToken || !signature) return false;
  const keys = Object.keys(params).sort();
  let data = url;
  for (const k of keys) data += k + params[k];
  const expected = createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  try {
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
