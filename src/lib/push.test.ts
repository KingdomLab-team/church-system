import { describe, expect, it } from "vitest";
import {
  buildPushPayload,
  canSendPush,
  htmlToPreview,
  shouldPruneSubscription,
  type PushPrefsRow,
} from "./push";

const allOn: PushPrefsRow = {
  push_all: true,
  push_announcements: true,
  push_group_updates: true,
  push_serve: true,
  push_checkin: true,
  push_staff: true,
};

describe("buildPushPayload", () => {
  it("builds the shape the service worker expects, with defaults", () => {
    expect(buildPushPayload({ title: "Hello", body: "World" })).toEqual({
      title: "Hello",
      body: "World",
      url: "/app",
      icon: "/app-icon/192",
      badge: "/app-icon/192",
    });
  });

  it("keeps in-app urls, tags, and custom icons; rejects off-app urls", () => {
    const p = buildPushPayload({
      title: "Group",
      body: "You're in",
      url: "/app/groups/abc",
      tag: "group-abc",
      icon: "https://cdn/icon.png",
    });
    expect(p.url).toBe("/app/groups/abc");
    expect(p.tag).toBe("group-abc");
    expect(p.icon).toBe("https://cdn/icon.png");
    expect(buildPushPayload({ title: "x", body: "y", url: "https://evil.example" }).url).toBe(
      "/app",
    );
  });

  it("clips long titles and bodies and collapses whitespace", () => {
    const p = buildPushPayload({ title: "T".repeat(100), body: "a  b\n\nc " + "d".repeat(300) });
    expect(p.title.length).toBeLessThanOrEqual(80);
    expect(p.title.endsWith("…")).toBe(true);
    expect(p.body.length).toBeLessThanOrEqual(200);
    expect(p.body.startsWith("a b c d")).toBe(true);
    expect(buildPushPayload({ title: "   ", body: "" }).title).toBe("New message");
  });
});

describe("htmlToPreview", () => {
  it("turns announcement HTML into plain preview text", () => {
    expect(htmlToPreview("<h2>Potluck</h2><p>Bring a dish &amp; a friend.<br>See you!</p>")).toBe(
      "Potluck Bring a dish & a friend. See you!",
    );
  });
});

describe("canSendPush", () => {
  it("defaults to on when the person has no preferences row", () => {
    expect(canSendPush(null, "announcements")).toBe(true);
    expect(canSendPush(undefined, "checkin")).toBe(true);
  });
  it("push_all off silences every category", () => {
    expect(canSendPush({ ...allOn, push_all: false }, "announcements")).toBe(false);
    expect(canSendPush({ ...allOn, push_all: false }, "staff")).toBe(false);
  });
  it("respects the per-category switch", () => {
    expect(canSendPush({ ...allOn, push_group_updates: false }, "group_updates")).toBe(false);
    expect(canSendPush({ ...allOn, push_group_updates: false }, "announcements")).toBe(true);
    expect(canSendPush({ ...allOn, push_serve: false }, "serve")).toBe(false);
    expect(canSendPush({ ...allOn, push_checkin: false }, "checkin")).toBe(false);
    expect(canSendPush({ ...allOn, push_staff: false }, "staff")).toBe(false);
  });
});

describe("shouldPruneSubscription", () => {
  it("prunes only on 404 and 410", () => {
    expect(shouldPruneSubscription(404)).toBe(true);
    expect(shouldPruneSubscription(410)).toBe(true);
    expect(shouldPruneSubscription(401)).toBe(false);
    expect(shouldPruneSubscription(403)).toBe(false);
    expect(shouldPruneSubscription(429)).toBe(false);
    expect(shouldPruneSubscription(500)).toBe(false);
    expect(shouldPruneSubscription(undefined)).toBe(false);
  });
});
