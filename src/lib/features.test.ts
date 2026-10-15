import { describe, expect, it } from "vitest";
import { PUBLIC_SETTING_KEYS } from "./church-settings";
import { resolveFeatures } from "./features";

describe("demo mode", () => {
  it("is off for a real church", () => {
    expect(resolveFeatures({}).demo).toBe(false);
    expect(resolveFeatures({ "demo.instance": "false" }).demo).toBe(false);
  });

  it("turns on when the database is marked as a demo", () => {
    expect(resolveFeatures({ "demo.instance": "true" }).demo).toBe(true);
  });

  it("reads the marker in the public settings fetch", () => {
    expect(PUBLIC_SETTING_KEYS).toContain("demo.instance");
  });
});
