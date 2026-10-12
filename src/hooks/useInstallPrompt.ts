import { useCallback, useEffect, useState } from "react";
import {
  detectInstallState,
  isInstallDismissed,
  INSTALL_DISMISS_KEY,
  type InstallState,
} from "@/lib/install-state";

/** Chromium's non-standard `beforeinstallprompt` event. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Captured at module level so the event survives route changes: Chromium only
// fires it once per page load, usually before any component has mounted.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    listeners.forEach((l) => l());
  });
}

export interface UseInstallPrompt {
  /** null until mounted on the client (SSR renders nothing install-related). */
  state: InstallState | null;
  /** True when Chromium has offered its native prompt and we can call it. */
  nativeReady: boolean;
  /** Trigger the native prompt; resolves true when the person accepted. */
  promptInstall: () => Promise<boolean>;
  dismissed: boolean;
  dismiss: () => void;
}

export function useInstallPrompt(): UseInstallPrompt {
  const [state, setState] = useState<InstallState | null>(null);
  const [nativeReady, setNativeReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const compute = () =>
      setState(
        detectInstallState({
          userAgent: navigator.userAgent,
          standaloneMedia: window.matchMedia("(display-mode: standalone)").matches,
          navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
          maxTouchPoints: navigator.maxTouchPoints,
        }),
      );
    compute();
    try {
      setDismissed(isInstallDismissed(localStorage.getItem(INSTALL_DISMISS_KEY)));
    } catch {
      setDismissed(false);
    }
    const sync = () => {
      setNativeReady(Boolean(deferredPrompt));
      compute();
    };
    sync();
    listeners.add(sync);
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", compute);
    return () => {
      listeners.delete(sync);
      mq.removeEventListener?.("change", compute);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const evt = deferredPrompt;
    if (!evt) return false;
    await evt.prompt();
    const choice = await evt.userChoice;
    if (choice.outcome === "accepted") deferredPrompt = null;
    setNativeReady(Boolean(deferredPrompt));
    return choice.outcome === "accepted";
  }, []);

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    setDismissed(true);
  }, []);

  return { state, nativeReady, promptInstall, dismissed, dismiss };
}
