import { describe, expect, it } from "vitest";
import { demoRoleFor } from "./useDemoSignIn";

describe("demoRoleFor", () => {
  it("recognises the demo accounts", () => {
    expect(demoRoleFor("demo-admin@example.org")).toBe("admin");
    expect(demoRoleFor("Demo-Member@Example.org")).toBe("member");
  });

  it("ignores everyone else", () => {
    expect(demoRoleFor("pastor@church.org")).toBeNull();
    expect(demoRoleFor(null)).toBeNull();
  });
});
