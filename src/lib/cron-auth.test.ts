import { describe, expect, it } from "vitest";
import { authorizeCronRequest, bearerToken } from "./cron-auth";

const base = {
  bearer: "",
  hasVercelCronHeader: false,
  serviceKey: "svc",
  cronSecret: "",
  isProduction: true,
};
const dev = { ...base, isProduction: false };

describe("authorizeCronRequest", () => {
  it("accepts the service-role key (self-hosted cron, and the path that already shipped)", () => {
    expect(authorizeCronRequest({ ...base, bearer: "svc" })).toEqual({
      ok: true,
      via: "service-role",
    });
    // …and keeps accepting it once a CRON_SECRET exists.
    expect(authorizeCronRequest({ ...base, bearer: "svc", cronSecret: "cs" })).toEqual({
      ok: true,
      via: "service-role",
    });
  });

  it("accepts Vercel's CRON_SECRET bearer", () => {
    expect(authorizeCronRequest({ ...base, bearer: "cs", cronSecret: "cs" })).toEqual({
      ok: true,
      via: "cron-secret",
    });
  });

  it("accepts a bare Vercel cron header in development while no CRON_SECRET is configured", () => {
    expect(authorizeCronRequest({ ...dev, hasVercelCronHeader: true })).toEqual({
      ok: true,
      via: "vercel-header",
    });
    expect(authorizeCronRequest({ ...dev, hasVercelCronHeader: true, cronSecret: "cs" })).toEqual({
      ok: false,
    });
  });

  // The header is spoofable by anyone who can reach the endpoint. Vercel strips
  // it from inbound public traffic, but a self-hosted clone has no such edge,
  // so in production it must never be sufficient on its own.
  it("rejects a spoofed x-vercel-cron header in production", () => {
    expect(authorizeCronRequest({ ...base, hasVercelCronHeader: true })).toEqual({ ok: false });
    expect(
      authorizeCronRequest({ ...base, hasVercelCronHeader: true, serviceKey: "", cronSecret: "" }),
    ).toEqual({ ok: false });
    expect(authorizeCronRequest({ ...base, hasVercelCronHeader: true, cronSecret: "cs" })).toEqual({
      ok: false,
    });
    // Spoofing the header *and* guessing wrong is still a rejection.
    expect(
      authorizeCronRequest({
        ...base,
        hasVercelCronHeader: true,
        bearer: "guess",
        cronSecret: "cs",
      }),
    ).toEqual({ ok: false });
  });

  it("fails closed in production when no secret is configured at all", () => {
    const unconfigured = { ...base, serviceKey: "", cronSecret: "" };
    expect(authorizeCronRequest({ ...unconfigured, hasVercelCronHeader: true })).toEqual({
      ok: false,
    });
    expect(authorizeCronRequest({ ...unconfigured, bearer: "anything" })).toEqual({ ok: false });
  });

  it("still authorizes production cron once CRON_SECRET is set", () => {
    expect(
      authorizeCronRequest({ ...base, hasVercelCronHeader: true, bearer: "cs", cronSecret: "cs" }),
    ).toEqual({ ok: true, via: "cron-secret" });
  });

  it("rejects everything else", () => {
    expect(authorizeCronRequest(base)).toEqual({ ok: false });
    expect(authorizeCronRequest({ ...base, bearer: "guess" })).toEqual({ ok: false });
    expect(authorizeCronRequest({ ...base, bearer: "cs", cronSecret: "other" })).toEqual({
      ok: false,
    });
  });

  it("never lets a blank secret authorize a blank bearer", () => {
    expect(
      authorizeCronRequest({
        bearer: "",
        hasVercelCronHeader: false,
        serviceKey: "",
        cronSecret: "",
        isProduction: true,
      }),
    ).toEqual({
      ok: false,
    });
    expect(
      authorizeCronRequest({
        bearer: "  ",
        hasVercelCronHeader: false,
        serviceKey: "  ",
        cronSecret: "",
        isProduction: true,
      }),
    ).toEqual({
      ok: false,
    });
  });
});

describe("bearerToken", () => {
  it("pulls the token out of an Authorization header", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("Bearer   abc  ")).toBe("abc");
    expect(bearerToken("Basic abc")).toBe("");
    expect(bearerToken(null)).toBe("");
  });
});
