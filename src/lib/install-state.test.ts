import { describe, expect, it } from "vitest";
import { detectInstallState, isInstallDismissed, INSTALL_DISMISS_DAYS } from "./install-state";

const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0 Mobile/15E148 Safari/604.1";
const IOS_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0";
const IPADOS_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
const ANDROID_SAMSUNG =
  "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const DESKTOP_EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0";
const DESKTOP_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

const base = { standaloneMedia: false, navigatorStandalone: undefined, maxTouchPoints: 0 };

describe("detectInstallState", () => {
  it("iOS Safari: show Share-sheet instructions, no native prompt", () => {
    const s = detectInstallState({ ...base, userAgent: IOS_SAFARI, maxTouchPoints: 5 });
    expect(s.platform).toBe("ios");
    expect(s.browser).toBe("safari");
    expect(s.installed).toBe(false);
    expect(s.canUseNativePrompt).toBe(false);
    expect(s.iosNeedsSafari).toBe(false);
  });

  it("iOS Chrome and in-app browsers must switch to Safari", () => {
    expect(detectInstallState({ ...base, userAgent: IOS_CHROME }).iosNeedsSafari).toBe(true);
    expect(detectInstallState({ ...base, userAgent: IOS_INSTAGRAM }).iosNeedsSafari).toBe(true);
  });

  it("iPadOS reports as a Mac but has touch points", () => {
    const s = detectInstallState({ ...base, userAgent: IPADOS_SAFARI, maxTouchPoints: 5 });
    expect(s.platform).toBe("ios");
    const mac = detectInstallState({ ...base, userAgent: DESKTOP_SAFARI, maxTouchPoints: 0 });
    expect(mac.platform).toBe("desktop");
    expect(mac.canUseNativePrompt).toBe(false);
  });

  it("Android Chrome and Samsung Internet use the native prompt", () => {
    expect(detectInstallState({ ...base, userAgent: ANDROID_CHROME })).toMatchObject({
      platform: "android",
      browser: "chrome",
      canUseNativePrompt: true,
    });
    expect(detectInstallState({ ...base, userAgent: ANDROID_SAMSUNG })).toMatchObject({
      platform: "android",
      browser: "samsung",
      canUseNativePrompt: true,
    });
    expect(detectInstallState({ ...base, userAgent: ANDROID_FIREFOX })).toMatchObject({
      platform: "android",
      browser: "firefox",
      canUseNativePrompt: false,
    });
  });

  it("desktop Chrome/Edge can prompt; desktop Safari cannot", () => {
    expect(detectInstallState({ ...base, userAgent: DESKTOP_CHROME }).canUseNativePrompt).toBe(
      true,
    );
    expect(detectInstallState({ ...base, userAgent: DESKTOP_EDGE })).toMatchObject({
      browser: "edge",
      canUseNativePrompt: true,
    });
    expect(detectInstallState({ ...base, userAgent: DESKTOP_SAFARI }).canUseNativePrompt).toBe(
      false,
    );
  });

  it("already installed (standalone) never prompts, on any platform", () => {
    const ios = detectInstallState({
      ...base,
      userAgent: IOS_SAFARI,
      navigatorStandalone: true,
    });
    expect(ios.installed).toBe(true);
    expect(ios.iosNeedsSafari).toBe(false);
    const android = detectInstallState({
      ...base,
      userAgent: ANDROID_CHROME,
      standaloneMedia: true,
    });
    expect(android.installed).toBe(true);
    expect(android.canUseNativePrompt).toBe(false);
  });
});

describe("isInstallDismissed", () => {
  const now = Date.UTC(2026, 8, 12);
  const day = 24 * 60 * 60 * 1000;
  it("is false with nothing stored or garbage stored", () => {
    expect(isInstallDismissed(null, now)).toBe(false);
    expect(isInstallDismissed("", now)).toBe(false);
    expect(isInstallDismissed("yesterday", now)).toBe(false);
  });
  it("stays dismissed for 30 days, then reappears", () => {
    expect(isInstallDismissed(String(now - 1 * day), now)).toBe(true);
    expect(isInstallDismissed(String(now - (INSTALL_DISMISS_DAYS - 1) * day), now)).toBe(true);
    expect(isInstallDismissed(String(now - (INSTALL_DISMISS_DAYS + 1) * day), now)).toBe(false);
  });
});
