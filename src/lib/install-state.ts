// Install-state detection for the church app (pure; no DOM access here).
//
// Every browser installs a PWA differently, and the install screen is the
// most important screen in the feature: it has to show the right instructions
// for the phone the person is holding, and it must never nag someone who has
// already installed. `detectInstallState` takes the raw signals and returns a
// small, testable description of what to show.

export type InstallPlatform = "ios" | "android" | "desktop";
export type InstallBrowser = "safari" | "chrome" | "firefox" | "edge" | "samsung" | "other";

export interface InstallEnv {
  userAgent: string;
  /** `matchMedia("(display-mode: standalone)").matches` */
  standaloneMedia: boolean;
  /** iOS Safari's `navigator.standalone` (undefined elsewhere). */
  navigatorStandalone?: boolean;
  /** `navigator.maxTouchPoints`, used to tell iPadOS from macOS. */
  maxTouchPoints?: number;
}

export interface InstallState {
  platform: InstallPlatform;
  browser: InstallBrowser;
  /** Already running as an installed app. Never show install UI. */
  installed: boolean;
  /**
   * Chromium fires `beforeinstallprompt`; when this is true we wait for that
   * event and show a real install button instead of instructions.
   */
  canUseNativePrompt: boolean;
  /**
   * On iOS only Safari can add to the home screen. In-app browsers (Instagram,
   * Facebook, Chrome-for-iOS) cannot, so we tell people to open Safari first.
   */
  iosNeedsSafari: boolean;
}

export function detectInstallState(env: InstallEnv): InstallState {
  const ua = env.userAgent || "";
  const isIpadOs = /Macintosh/i.test(ua) && (env.maxTouchPoints ?? 0) > 1;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || isIpadOs;
  const isAndroid = !isIos && /Android/i.test(ua);
  const platform: InstallPlatform = isIos ? "ios" : isAndroid ? "android" : "desktop";

  let browser: InstallBrowser = "other";
  if (/EdgiOS|EdgA|Edg\//i.test(ua)) browser = "edge";
  else if (/SamsungBrowser/i.test(ua)) browser = "samsung";
  else if (/CriOS|Chrome\//i.test(ua)) browser = "chrome";
  else if (/FxiOS|Firefox\//i.test(ua)) browser = "firefox";
  else if (/Safari\//i.test(ua)) browser = "safari";

  const inAppBrowser = /FBAN|FBAV|Instagram|Line\/|Twitter|Snapchat|GSA\//i.test(ua);
  const installed = env.standaloneMedia || env.navigatorStandalone === true;

  const canUseNativePrompt =
    !installed &&
    ((platform === "android" &&
      (browser === "chrome" || browser === "samsung" || browser === "edge")) ||
      (platform === "desktop" && (browser === "chrome" || browser === "edge")));

  const iosNeedsSafari = platform === "ios" && !installed && (browser !== "safari" || inAppBrowser);

  return { platform, browser, installed, canUseNativePrompt, iosNeedsSafari };
}

export const INSTALL_DISMISS_KEY = "church-app.install-dismissed-at";
export const INSTALL_DISMISS_DAYS = 30;

/** True while a stored dismissal timestamp is younger than 30 days. */
export function isInstallDismissed(stored: string | null | undefined, now = Date.now()): boolean {
  if (!stored) return false;
  const t = Number(stored);
  if (!Number.isFinite(t)) return false;
  return now - t < INSTALL_DISMISS_DAYS * 24 * 60 * 60 * 1000;
}
