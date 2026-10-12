import { describe, expect, it } from "vitest";
import { audienceLabel, inAudience, isLive } from "./announcements";

const base = {
  audience_group_ids: [] as string[],
  audience_roles: [] as string[],
  publish_at: "2026-09-01T00:00:00Z",
  expires_at: null,
};

describe("isLive", () => {
  const now = Date.parse("2026-09-12T12:00:00Z");
  it("is live after publish_at and before expires_at", () => {
    expect(isLive({ publish_at: "2026-09-10T00:00:00Z", expires_at: null }, now)).toBe(true);
    expect(
      isLive({ publish_at: "2026-09-10T00:00:00Z", expires_at: "2026-09-20T00:00:00Z" }, now),
    ).toBe(true);
  });
  it("is not live when scheduled for later or already expired", () => {
    expect(isLive({ publish_at: "2026-09-13T00:00:00Z", expires_at: null }, now)).toBe(false);
    expect(
      isLive({ publish_at: "2026-09-01T00:00:00Z", expires_at: "2026-09-12T11:59:00Z" }, now),
    ).toBe(false);
  });
});

describe("inAudience", () => {
  it("everyone includes logged-out visitors", () => {
    expect(inAudience({ ...base, audience_type: "everyone" }, null)).toBe(true);
  });
  it("groups requires an active membership in one of the groups", () => {
    const a = { ...base, audience_type: "groups" as const, audience_group_ids: ["g1", "g2"] };
    expect(inAudience(a, null)).toBe(false);
    expect(inAudience(a, { groupIds: ["g3"], roles: [] })).toBe(false);
    expect(inAudience(a, { groupIds: ["g2"], roles: [] })).toBe(true);
  });
  it("roles requires one of the listed roles", () => {
    const a = { ...base, audience_type: "roles" as const, audience_roles: ["leader", "admin"] };
    expect(inAudience(a, { groupIds: [], roles: ["member"] })).toBe(false);
    expect(inAudience(a, { groupIds: [], roles: ["admin"] })).toBe(true);
  });
});

describe("audienceLabel", () => {
  it("names the audience for the admin list", () => {
    expect(
      audienceLabel({ audience_type: "everyone", audience_group_ids: [], audience_roles: [] }),
    ).toBe("Everyone");
    expect(
      audienceLabel(
        { audience_type: "groups", audience_group_ids: ["g1"], audience_roles: [] },
        { g1: "Choir" },
      ),
    ).toBe("Choir");
    expect(
      audienceLabel({ audience_type: "roles", audience_group_ids: [], audience_roles: ["leader"] }),
    ).toBe("Leaders");
  });
});
