import { describe, it, expect } from "vitest";
import { deviceTypeFromUserAgent, osFromUserAgent } from "./user-agent";

// Real strings. The ordering traps in this file are all cases where one token
// contains another, which is exactly what a hand-rolled parser gets wrong.
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const CHROMEBOOK =
  "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const LINUX =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

describe("deviceTypeFromUserAgent", () => {
  it("reads a phone as mobile", () => {
    expect(deviceTypeFromUserAgent(IPHONE)).toBe("mobile");
    expect(deviceTypeFromUserAgent(ANDROID_PHONE)).toBe("mobile");
  });

  // An iPad string also contains "Mobile", so tablets must be tested first.
  it("reads an iPad as a tablet, not a phone", () => {
    expect(deviceTypeFromUserAgent(IPAD)).toBe("tablet");
  });

  // Android marks a tablet by the ABSENCE of "Mobile", which is easy to invert.
  it("reads an Android tablet as a tablet", () => {
    expect(deviceTypeFromUserAgent(ANDROID_TABLET)).toBe("tablet");
  });

  it("reads laptops and desktops as desktop", () => {
    expect(deviceTypeFromUserAgent(WINDOWS)).toBe("desktop");
    expect(deviceTypeFromUserAgent(MAC)).toBe("desktop");
    expect(deviceTypeFromUserAgent(LINUX)).toBe("desktop");
  });

  it("falls back to desktop for an empty or junk agent rather than throwing", () => {
    expect(deviceTypeFromUserAgent("")).toBe("desktop");
    expect(deviceTypeFromUserAgent("curl/8.4.0")).toBe("desktop");
  });
});

describe("osFromUserAgent", () => {
  // The iPhone string contains "like Mac OS X", so iOS must win over macOS.
  it("reads an iPhone as iOS, not macOS", () => {
    expect(osFromUserAgent(IPHONE)).toBe("iOS");
    expect(osFromUserAgent(IPAD)).toBe("iOS");
  });

  // Android strings contain "Linux".
  it("reads Android as Android, not Linux", () => {
    expect(osFromUserAgent(ANDROID_PHONE)).toBe("Android");
    expect(osFromUserAgent(ANDROID_TABLET)).toBe("Android");
  });

  // A Chromebook string contains "X11" and is Linux-adjacent.
  it("reads a Chromebook as Chrome OS, not Linux", () => {
    expect(osFromUserAgent(CHROMEBOOK)).toBe("Chrome OS");
  });

  it("reads the desktop platforms", () => {
    expect(osFromUserAgent(WINDOWS)).toBe("Windows");
    expect(osFromUserAgent(MAC)).toBe("macOS");
    expect(osFromUserAgent(LINUX)).toBe("Linux");
  });

  // An unknown agent is recorded as unknown rather than bucketed into whichever
  // name matched first.
  it("returns null when the agent says nothing useful", () => {
    expect(osFromUserAgent("")).toBeNull();
    expect(osFromUserAgent("curl/8.4.0")).toBeNull();
  });
});
