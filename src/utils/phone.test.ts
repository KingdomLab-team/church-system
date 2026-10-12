import { describe, expect, it } from "vitest";
import { normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it("normalizes 10-digit US numbers to E.164", () => {
    expect(normalizePhone("6155550100")).toBe("+16155550100");
    expect(normalizePhone("(615) 555-0100")).toBe("+16155550100");
    expect(normalizePhone("615.555.0100")).toBe("+16155550100");
  });

  it("handles 11-digit numbers with a leading 1", () => {
    expect(normalizePhone("16155550100")).toBe("+16155550100");
    expect(normalizePhone("1-615-555-0100")).toBe("+16155550100");
  });

  it("preserves explicit international prefixes", () => {
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhone("+16155550100")).toBe("+16155550100");
  });

  it("returns empty string for empty or non-numeric input", () => {
    expect(normalizePhone("")).toBe("");
    expect(normalizePhone(null)).toBe("");
    expect(normalizePhone(undefined)).toBe("");
    expect(normalizePhone("no digits here")).toBe("");
    expect(normalizePhone("+")).toBe("");
  });
});
