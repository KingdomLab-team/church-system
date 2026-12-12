import { describe, expect, it } from "vitest";
import { trustedOrigin } from "./trusted-origin";

const base = {
  siteUrl: "https://gracechurch.org",
  siteUrlIsPlaceholder: false,
};

describe("trustedOrigin (SEC-08)", () => {
  it("uses the request origin when it is the site itself", () => {
    expect(trustedOrigin({ ...base, origin: "https://gracechurch.org" })).toBe(
      "https://gracechurch.org",
    );
  });

  it("accepts the www. variant of the site", () => {
    expect(trustedOrigin({ ...base, origin: "https://www.gracechurch.org" })).toBe(
      "https://www.gracechurch.org",
    );
  });

  it("refuses a foreign origin and falls back to the site", () => {
    expect(trustedOrigin({ ...base, origin: "https://evil.example" })).toBe(
      "https://gracechurch.org",
    );
  });

  it("refuses a foreign Host header too", () => {
    expect(trustedOrigin({ ...base, host: "evil.example" })).toBe("https://gracechurch.org");
  });

  it("refuses a lookalike that only ends with the site's name", () => {
    expect(trustedOrigin({ ...base, origin: "https://notgracechurch.org" })).toBe(
      "https://gracechurch.org",
    );
  });

  it("refuses a non-http scheme", () => {
    expect(trustedOrigin({ ...base, origin: "javascript:alert(1)" })).toBe(
      "https://gracechurch.org",
    );
  });

  it("accepts this deployment's own Vercel address", () => {
    expect(
      trustedOrigin({
        ...base,
        origin: "https://church-git-main-team.vercel.app",
        deploymentHosts: ["church-git-main-team.vercel.app", undefined],
      }),
    ).toBe("https://church-git-main-team.vercel.app");
  });

  it("refuses somebody else's Vercel address", () => {
    expect(
      trustedOrigin({
        ...base,
        origin: "https://attacker.vercel.app",
        deploymentHosts: ["church-abc.vercel.app"],
      }),
    ).toBe("https://gracechurch.org");
  });

  it("accepts localhost for development", () => {
    expect(trustedOrigin({ ...base, origin: "http://localhost:3000" })).toBe(
      "http://localhost:3000",
    );
  });

  it("falls back to the referer when Origin is missing", () => {
    expect(trustedOrigin({ ...base, referer: "https://gracechurch.org/give?x=1" })).toBe(
      "https://gracechurch.org",
    );
  });

  it("keeps the old behaviour while the site address is still the placeholder", () => {
    expect(
      trustedOrigin({
        siteUrl: "https://grace.example.org",
        siteUrlIsPlaceholder: true,
        origin: "https://realchurch.org",
      }),
    ).toBe("https://realchurch.org");
  });

  it("returns the site when the request names no origin at all", () => {
    expect(trustedOrigin({ ...base })).toBe("https://gracechurch.org");
  });
});
