import { describe, expect, it } from "vitest";
import { authorizeWebhook, deliveryKey, parsePayload } from "./background-check-webhook";

const SECRET = "whsec_abcdefghijklmnop";

describe("authorizeWebhook", () => {
  it("REFUSES EVERYTHING until a church generates a secret", () => {
    // An open endpoint that writes screening results is a hole, not a default.
    expect(
      authorizeWebhook({
        secret: "",
        signaturePresent: true,
        signatureValid: true,
        bearer: `Bearer ${SECRET}`,
      }),
    ).toEqual({ ok: false, reason: "no_secret" });
  });

  it("accepts a valid Standard Webhooks signature", () => {
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: true,
        signatureValid: true,
        bearer: "",
      }),
    ).toEqual({ ok: true, via: "signature" });
  });

  it("refuses a signature that does not verify, even with a good bearer", () => {
    // A caller that signs must sign correctly; falling back to the weaker check
    // would make the signature decorative.
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: true,
        signatureValid: false,
        bearer: `Bearer ${SECRET}`,
      }),
    ).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("accepts a bearer token for a connector that cannot sign", () => {
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: false,
        signatureValid: false,
        bearer: `Bearer ${SECRET}`,
      }),
    ).toEqual({ ok: true, via: "bearer" });
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: false,
        signatureValid: false,
        bearer: SECRET,
      }),
    ).toEqual({ ok: true, via: "bearer" });
  });

  it("refuses a wrong bearer and an absent one", () => {
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: false,
        signatureValid: false,
        bearer: "Bearer nope",
      }),
    ).toEqual({ ok: false, reason: "bad_signature" });
    expect(
      authorizeWebhook({
        secret: SECRET,
        signaturePresent: false,
        signatureValid: false,
        bearer: "",
      }),
    ).toEqual({ ok: false, reason: "unsigned" });
  });
});

describe("parsePayload", () => {
  it("accepts a minimal delivery keyed by the provider's own reference", () => {
    const r = parsePayload({ reference: "ABC-1", status: "clear" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.reference).toBe("ABC-1");
  });

  it("insists on something to match the request by", () => {
    const r = parsePayload({ status: "clear" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem).toBe("no_identifier");
  });

  it("rejects a request_id that is not a UUID", () => {
    const r = parsePayload({ request_id: "12345", status: "clear" });
    expect(r.ok).toBe(false);
  });

  it("rejects a date it cannot trust", () => {
    const r = parsePayload({ reference: "A", status: "clear", completed_on: "12/09/2026" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.detail).toMatch(/2026-09-12/);
  });

  it("rejects a body that is not an object", () => {
    expect(parsePayload("clear").ok).toBe(false);
    expect(parsePayload([{ reference: "A" }]).ok).toBe(false);
    expect(parsePayload(null).ok).toBe(false);
  });

  it("ignores extra fields a provider sends, rather than failing", () => {
    // Every provider sends its own extras. Refusing them would make the
    // endpoint unusable with the very connectors it exists for.
    const r = parsePayload({ reference: "A", status: "clear", candidate: { ssn: "x" } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload).not.toHaveProperty("candidate");
  });

  it("trims and caps free text rather than storing whatever arrives", () => {
    const r = parsePayload({ reference: "  A  ", status: " clear ", provider: " Acme " });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.payload.reference).toBe("A");
      expect(r.payload.provider).toBe("Acme");
    }
  });
});

describe("deliveryKey", () => {
  it("uses the provider's own event id when it sends one", () => {
    expect(deliveryKey({ event_id: "evt_1", reference: "A", status: "clear" })).toBe(
      "bc:event:evt_1",
    );
  });

  it("derives a stable key when it does not, so a RETRY IS RECORDED ONCE", () => {
    const a = { reference: "A", status: "clear", completed_on: "2026-09-12" };
    expect(deliveryKey(a)).toBe(deliveryKey({ ...a }));
  });

  it("still tells a genuinely different later result apart", () => {
    expect(deliveryKey({ reference: "A", status: "clear", completed_on: "2026-09-12" })).not.toBe(
      deliveryKey({ reference: "A", status: "consider", completed_on: "2026-09-12" }),
    );
  });
});
