import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validateTwilioSignature } from "./twilio-signature";

// Reference implementation of Twilio's documented signing scheme, used to
// generate known-good signatures for the assertions below.
function sign(authToken: string, url: string, params: Record<string, string>): string {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("");
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

const TOKEN = "test-auth-token";
const URL = "https://church.example.org/api/public/twilio-sms/secret123";
const PARAMS = { From: "+16155550100", Body: "Hello", MessageSid: "SM123" };

describe("validateTwilioSignature", () => {
  it("accepts a correctly signed request", () => {
    const sig = sign(TOKEN, URL, PARAMS);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, sig)).toBe(true);
  });

  it("sorts params alphabetically regardless of arrival order", () => {
    const sig = sign(TOKEN, URL, PARAMS);
    const shuffled = { MessageSid: "SM123", Body: "Hello", From: "+16155550100" };
    expect(validateTwilioSignature(TOKEN, URL, shuffled, sig)).toBe(true);
  });

  it("rejects a tampered body", () => {
    const sig = sign(TOKEN, URL, PARAMS);
    expect(validateTwilioSignature(TOKEN, URL, { ...PARAMS, Body: "Evil" }, sig)).toBe(false);
  });

  it("rejects a signature made with the wrong auth token", () => {
    const sig = sign("other-token", URL, PARAMS);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, sig)).toBe(false);
  });

  it("rejects a request for a different URL", () => {
    const sig = sign(TOKEN, "https://evil.example.com/hook", PARAMS);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, sig)).toBe(false);
  });

  it("rejects missing signature or missing auth token", () => {
    const sig = sign(TOKEN, URL, PARAMS);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, null)).toBe(false);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, undefined)).toBe(false);
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, "")).toBe(false);
    expect(validateTwilioSignature("", URL, PARAMS, sig)).toBe(false);
  });

  it("rejects garbage signatures without throwing", () => {
    expect(validateTwilioSignature(TOKEN, URL, PARAMS, "not-base64-at-all")).toBe(false);
  });
});
