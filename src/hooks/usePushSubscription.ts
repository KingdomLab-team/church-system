import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
} from "@/utils/push.functions";

export type PushSupport = "unsupported" | "needs_install" | "denied" | "ready";

export interface PushState {
  support: PushSupport;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  /** VAPID keys exist on the server; without them nothing can subscribe. */
  configured: boolean | null;
  busy: boolean;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Browser-side Web Push state and the subscribe/unsubscribe actions.
 *
 * iOS caveat, handled explicitly: Safari only delivers web push to apps that
 * have been added to the home screen, and `Notification` is undefined in the
 * regular tab. So on iOS outside standalone mode we report `needs_install`
 * and the UI shows install instructions instead of a permission prompt.
 */
export function usePushSubscription() {
  const fetchKey = useServerFn(getVapidPublicKey);
  const save = useServerFn(savePushSubscription);
  const remove = useServerFn(removePushSubscription);
  const [state, setState] = useState<PushState>({
    support: "unsupported",
    permission: "unsupported",
    subscribed: false,
    configured: null,
    busy: false,
  });

  const refresh = useCallback(async () => {
    if (typeof window === "undefined") return;
    const hasApis =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!hasApis) {
      setState((s) => ({
        ...s,
        support: isIos() && !isStandalone() ? "needs_install" : "unsupported",
        permission: "unsupported",
      }));
      return;
    }
    if (isIos() && !isStandalone()) {
      setState((s) => ({ ...s, support: "needs_install", permission: Notification.permission }));
      return;
    }
    const permission = Notification.permission;
    let subscribed = false;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/app");
      const sub = await reg?.pushManager.getSubscription();
      subscribed = Boolean(sub);
    } catch {
      subscribed = false;
    }
    setState((s) => ({
      ...s,
      support: permission === "denied" ? "denied" : "ready",
      permission,
      subscribed,
    }));
  }, []);

  useEffect(() => {
    void refresh();
    void fetchKey()
      .then((r) => setState((s) => ({ ...s, configured: Boolean(r.publicKey) })))
      .catch(() => setState((s) => ({ ...s, configured: false })));
  }, [refresh, fetchKey]);

  /** Ask for permission (only ever called from a user gesture) and subscribe. */
  const subscribe = useCallback(async (): Promise<{ ok: boolean; reason?: string }> => {
    setState((s) => ({ ...s, busy: true }));
    try {
      const { publicKey } = await fetchKey();
      if (!publicKey)
        return { ok: false, reason: "The church hasn't turned on notifications yet." };
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        await refresh();
        return {
          ok: false,
          reason:
            permission === "denied"
              ? "Notifications are blocked for this site."
              : "No permission given.",
        };
      }
      const reg =
        (await navigator.serviceWorker.getRegistration("/app")) ??
        (await navigator.serviceWorker.ready);
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        return { ok: false, reason: "The browser didn't return a usable subscription." };
      }
      const r = await save({
        data: {
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          user_agent: navigator.userAgent.slice(0, 400),
        },
      });
      await refresh();
      return r.ok ? { ok: true } : { ok: false, reason: String(r.reason) };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : "Could not subscribe" };
    } finally {
      setState((s) => ({ ...s, busy: false }));
    }
  }, [fetchKey, save, refresh]);

  const unsubscribe = useCallback(async () => {
    setState((s) => ({ ...s, busy: true }));
    try {
      const reg = await navigator.serviceWorker.getRegistration("/app");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await remove({ data: { endpoint: sub.endpoint } });
        await sub.unsubscribe();
      }
      await refresh();
    } finally {
      setState((s) => ({ ...s, busy: false }));
    }
  }, [remove, refresh]);

  return { state, subscribe, unsubscribe, refresh };
}
