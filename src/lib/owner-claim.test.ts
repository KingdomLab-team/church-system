import { describe, expect, it } from "vitest";
import { checkOwnerClaimCode, OWNER_CLAIM_CODE_MIN_LENGTH } from "./owner-claim";

const eq = (a: string, b: string) => a === b;
const CODE = "x".repeat(OWNER_CLAIM_CODE_MIN_LENGTH);

describe("checkOwnerClaimCode", () => {
  it("refuses everyone while no code is configured", () => {
    // The old behaviour was first-come; an unset code must not fall back to it.
    expect(checkOwnerClaimCode(undefined, "", eq)).toEqual({ ok: false, reason: "not_configured" });
    expect(checkOwnerClaimCode("", "", eq)).toEqual({ ok: false, reason: "not_configured" });
    expect(checkOwnerClaimCode("   ", "   ", eq)).toEqual({
      ok: false,
      reason: "not_configured",
    });
  });

  it("refuses a configured code that is too short to be safe, even when it matches", () => {
    expect(checkOwnerClaimCode("short", "short", eq)).toEqual({ ok: false, reason: "too_short" });
  });

  it("refuses a wrong code", () => {
    expect(checkOwnerClaimCode(CODE, "y".repeat(OWNER_CLAIM_CODE_MIN_LENGTH), eq)).toEqual({
      ok: false,
      reason: "wrong_code",
    });
    expect(checkOwnerClaimCode(CODE, "", eq)).toEqual({ ok: false, reason: "wrong_code" });
  });

  it("accepts the right code, ignoring whitespace picked up by copy and paste", () => {
    expect(checkOwnerClaimCode(CODE, CODE, eq)).toEqual({ ok: true });
    expect(checkOwnerClaimCode(`  ${CODE}\n`, ` ${CODE} `, eq)).toEqual({ ok: true });
  });

  it("is case-sensitive", () => {
    const mixed = "AbCdEfGhIjKl";
    expect(checkOwnerClaimCode(mixed, mixed.toLowerCase(), eq).ok).toBe(false);
  });
});
