import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyStandardWebhook } from "./standard-webhooks.server";

// Reference signer for the Standard Webhooks spec (what Supabase's Send Email
// Hook uses): base64(HMAC-SHA256(key, `${id}.${timestamp}.${body}`)).
const KEY_B64 = Buffer.from("super-secret-signing-key-32bytes").toString("base64");

function sign(body: string, id: string, timestamp: number, keyB64 = KEY_B64): string {
  const key = Buffer.from(keyB64, "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
}

function headersFor(body: string, id = "msg_1", ts = Math.floor(Date.now() / 1000)): Headers {
  return new Headers({
    "webhook-id": id,
    "webhook-timestamp": String(ts),
    "webhook-signature": `v1,${sign(body, id, ts)}`,
  });
}

const BODY = JSON.stringify({ user: { email: "member@example.org" } });

describe("verifyStandardWebhook", () => {
  it("accepts a valid signature with a raw base64 secret", async () => {
    expect(await verifyStandardWebhook(BODY, headersFor(BODY), KEY_B64)).toBe(true);
  });

  it("accepts the whsec_-prefixed secret format from the Supabase dashboard", async () => {
    expect(await verifyStandardWebhook(BODY, headersFor(BODY), `v1,whsec_${KEY_B64}`)).toBe(true);
    expect(await verifyStandardWebhook(BODY, headersFor(BODY), `whsec_${KEY_B64}`)).toBe(true);
  });

  it("accepts a multi-signature header when one matches", async () => {
    const ts = Math.floor(Date.now() / 1000);
    const headers = new Headers({
      "webhook-id": "msg_1",
      "webhook-timestamp": String(ts),
      "webhook-signature": `v1,${Buffer.from("bogus").toString("base64")} v1,${sign(BODY, "msg_1", ts)}`,
    });
    expect(await verifyStandardWebhook(BODY, headers, KEY_B64)).toBe(true);
  });

  it("rejects a tampered body", async () => {
    expect(await verifyStandardWebhook(BODY + " ", headersFor(BODY), KEY_B64)).toBe(false);
  });

  it("rejects a signature from the wrong key", async () => {
    const otherKey = Buffer.from("a-completely-different-key-value").toString("base64");
    const ts = Math.floor(Date.now() / 1000);
    const headers = new Headers({
      "webhook-id": "msg_1",
      "webhook-timestamp": String(ts),
      "webhook-signature": `v1,${sign(BODY, "msg_1", ts, otherKey)}`,
    });
    expect(await verifyStandardWebhook(BODY, headers, KEY_B64)).toBe(false);
  });

  it("rejects stale timestamps (replay protection)", async () => {
    const stale = Math.floor(Date.now() / 1000) - 6 * 60; // beyond the 5-minute tolerance
    expect(await verifyStandardWebhook(BODY, headersFor(BODY, "msg_1", stale), KEY_B64)).toBe(
      false,
    );
  });

  it("rejects missing headers or empty secret", async () => {
    expect(await verifyStandardWebhook(BODY, new Headers(), KEY_B64)).toBe(false);
    expect(await verifyStandardWebhook(BODY, headersFor(BODY), "")).toBe(false);
  });
});
