import { describe, expect, it } from "vitest";
import { buildManifest } from "./app-manifest";
import { deriveShortName, FALLBACK_ICON_PATHS, resolveAppSettings } from "./app-settings";
import { resolveChurchSettings } from "./church-settings";
import { resolveFeatures } from "./features";

const church = {
  name: "Grace Community Church",
  shortName: "Grace Community",
  initials: "GC",
  portalName: "Grace Portal",
  tagline: "Come as you are.",
  primary: "#1e3a5f",
  background: "#fbfaf7",
};

describe("resolveAppSettings", () => {
  it("falls back to the church identity and built-in icons when nothing is set", () => {
    const app = resolveAppSettings({}, church);
    expect(app.name).toBe("Grace Portal");
    // "Grace Community" is 15 chars, so the initials win.
    expect(app.shortName).toBe("GC");
    expect(app.description).toBe("Come as you are.");
    expect(app.themeColor).toBe("#1e3a5f");
    expect(app.backgroundColor).toBe("#fbfaf7");
    expect(app.hasCustomIcons).toBe(false);
    expect(app.icons.icon192).toBe(FALLBACK_ICON_PATHS.icon192);
    expect(app.icons.maskable512).toBe(FALLBACK_ICON_PATHS.maskable512);
    expect(app.icons.apple180).toBe(FALLBACK_ICON_PATHS.apple180);
    expect(app.vapidPublicKey).toBe("");
    expect(app.hiddenSections).toEqual([]);
  });

  it("uses uploaded icons, with the 512 standing in for a missing maskable", () => {
    const app = resolveAppSettings(
      {
        "app.icon_192": "https://cdn/icons/192.png",
        "app.icon_512": "https://cdn/icons/512.png",
        "app.icon_apple_180": "https://cdn/icons/180.png",
      },
      church,
    );
    expect(app.hasCustomIcons).toBe(true);
    expect(app.icons.maskable512).toBe("https://cdn/icons/512.png");
    expect(app.icons.apple180).toBe("https://cdn/icons/180.png");
  });

  it("ignores an invalid theme color and unknown hidden sections", () => {
    const app = resolveAppSettings(
      { "app.theme_color": "blue", "app.hidden_sections": "give, bogus ,groups" },
      church,
    );
    expect(app.themeColor).toBe("#1e3a5f");
    expect(app.hiddenSections).toEqual(["give", "groups"]);
  });
});

describe("deriveShortName", () => {
  it("prefers an explicit short name that fits", () => {
    expect(deriveShortName("Grace App", church)).toBe("Grace App");
  });
  it("truncates when nothing fits", () => {
    const long = { ...church, shortName: "", initials: "" };
    expect(deriveShortName("A very long explicit name", long)).toBe("A very long");
    expect(deriveShortName("A very long explicit name", long).length).toBeLessThanOrEqual(12);
  });
  it("prefers a truncated name over a single-letter initial", () => {
    const one = { ...church, shortName: "Grace Community", initials: "G" };
    expect(deriveShortName("", one)).toBe("Grace Commun");
  });
});

describe("buildManifest", () => {
  it("returns null when features.app is off", () => {
    const app = resolveAppSettings({}, church);
    expect(buildManifest({ app, appEnabled: false })).toBeNull();
  });

  it("emits a valid, installable manifest from church settings", () => {
    const raw = {
      "church.name": "First Church",
      "church.short_name": "First",
      "app.description": "Our church, in your pocket.",
      "app.icon_192": "https://cdn/192.png",
      "app.icon_512": "https://cdn/512.png",
      "app.icon_maskable_512": "https://cdn/m512.png",
      "theme.primary": "#123456",
      "theme.background": "#fafafa",
      "features.app": "true",
    };
    const resolved = resolveChurchSettings(raw);
    const m = buildManifest({ app: resolved.app, appEnabled: resolveFeatures(raw).app });
    expect(m).not.toBeNull();
    expect(m!.name).toBe(resolved.app.name);
    expect(m!.short_name).toBe("First");
    expect(m!.description).toBe("Our church, in your pocket.");
    expect(m!.start_url).toBe("/app");
    expect(m!.scope).toBe("/app");
    expect(m!.id).toBe("/app");
    expect(m!.display).toBe("standalone");
    expect(m!.orientation).toBe("portrait");
    expect(m!.theme_color).toBe("#123456");
    expect(m!.background_color).toBe("#fafafa");
    expect(m!.icons).toEqual([
      { src: "https://cdn/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "https://cdn/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "https://cdn/m512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
    expect(m!.shortcuts.map((s) => s.name)).toEqual(["Give", "Sermons", "Events"]);
  });

  it("uses the built-in fallback icons when none are uploaded", () => {
    const app = resolveAppSettings({}, church);
    const m = buildManifest({ app, appEnabled: true })!;
    expect(m.icons.map((i) => i.src)).toEqual([
      FALLBACK_ICON_PATHS.icon192,
      FALLBACK_ICON_PATHS.icon512,
      FALLBACK_ICON_PATHS.maskable512,
    ]);
  });

  it("drops shortcuts for hidden sections", () => {
    const app = resolveAppSettings({ "app.hidden_sections": "give,events" }, church);
    const m = buildManifest({ app, appEnabled: true })!;
    expect(m.shortcuts.map((s) => s.name)).toEqual(["Sermons"]);
  });
});
