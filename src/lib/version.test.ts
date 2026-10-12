import { describe, expect, it } from "vitest";
import { compareVersions, isBehind, shortCommit } from "./version";

describe("compareVersions", () => {
  it("orders numerically, not lexically", () => {
    expect(compareVersions("1.2.0", "1.10.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.2.0")).toBeGreaterThan(0);
    expect(compareVersions("2.0.0", "2.0.0")).toBe(0);
    expect(compareVersions("v1.1.0", "1.1")).toBe(0);
  });
  it("treats pre-releases as older than the release", () => {
    expect(compareVersions("1.2.0-beta", "1.2.0")).toBeLessThan(0);
    expect(compareVersions("1.2.0", "1.2.0-beta")).toBeGreaterThan(0);
  });
  it("isBehind and shortCommit", () => {
    expect(isBehind("1.1.0", "1.2.0")).toBe(true);
    expect(isBehind("1.2.0", "1.2.0")).toBe(false);
    expect(shortCommit("abcdef0123456789")).toBe("abcdef0");
    expect(shortCommit("unknown")).toBe("unknown");
  });
});
