import { describe, expect, it } from "vitest";
import { emailZod, isLikelyEmail } from "./email";

describe("isLikelyEmail", () => {
  it("accepts normal addresses", () => {
    expect(isLikelyEmail("pastor@gracecommunity.org")).toBe(true);
    expect(isLikelyEmail("first.last+tag@sub.domain.co")).toBe(true);
    expect(isLikelyEmail("  padded@example.org  ")).toBe(true);
  });

  it("rejects malformed addresses", () => {
    expect(isLikelyEmail("")).toBe(false);
    expect(isLikelyEmail("no-at-sign")).toBe(false);
    expect(isLikelyEmail("missing@tld")).toBe(false);
    expect(isLikelyEmail("two@@example.org")).toBe(false);
    expect(isLikelyEmail("spaces in@example.org")).toBe(false);
    expect(isLikelyEmail("short-tld@example.x")).toBe(false);
    expect(isLikelyEmail(42)).toBe(false);
    expect(isLikelyEmail(null)).toBe(false);
  });
});

describe("emailZod", () => {
  it("trims and validates", () => {
    expect(emailZod.parse(" admin@example.org ")).toBe("admin@example.org");
    expect(() => emailZod.parse("nope")).toThrow();
  });
});
