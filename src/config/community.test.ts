import { describe, expect, it } from "vitest";
import { COMMUNITY_CARD_HIDDEN_KEY, community, isCommunityCardHidden } from "./community";

describe("isCommunityCardHidden", () => {
  it("is visible by default", () => {
    expect(isCommunityCardHidden({})).toBe(false);
    expect(isCommunityCardHidden({ [COMMUNITY_CARD_HIDDEN_KEY]: "" })).toBe(false);
    expect(isCommunityCardHidden({ [COMMUNITY_CARD_HIDDEN_KEY]: null })).toBe(false);
  });

  it("is hidden only when the flag is exactly 'true'", () => {
    expect(isCommunityCardHidden({ [COMMUNITY_CARD_HIDDEN_KEY]: "true" })).toBe(true);
    expect(isCommunityCardHidden({ [COMMUNITY_CARD_HIDDEN_KEY]: "yes" })).toBe(false);
  });
});

describe("community links", () => {
  it("are all https", () => {
    for (const url of [
      community.docsUrl,
      community.issuesUrl,
      community.setupUrl,
      community.learnUrl,
    ]) {
      expect(url.startsWith("https://")).toBe(true);
    }
  });
});
