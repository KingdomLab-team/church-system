import { createHash, createHmac, timingSafeEqual } from "node:crypto";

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

/**
 * Constant-time check of the secret path segment on the Twilio webhook URLs.
 * A plain `!==` returns early on the first differing character, which leaks
 * how much of a guess was right. Hashing both sides first also hides length.
 */
export function webhookSecretMatches(provided: string | undefined, expected: string): boolean {
  if (!expected || !provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
