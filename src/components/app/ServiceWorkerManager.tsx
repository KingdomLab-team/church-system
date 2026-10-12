import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Registers the app service worker from a client-only effect inside the /app
 * layout, so it never runs during SSR and never registers on the marketing
 * site. Updates are opt-in: when a new worker is waiting we show a persistent
 * "Update available" toast, and only reload after the person taps it.
 */
export function ServiceWorkerManager() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (!window.location.pathname.startsWith("/app")) return;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const offerUpdate = (worker: ServiceWorker) => {
      toast("Update available", {
        id: "sw-update",
        description: "A new version of the app is ready.",
        duration: Infinity,
        action: {
          label: "Reload",
          onClick: () => {
            navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
            worker.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    };

    let cancelled = false;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/app" })
      .then((reg) => {
        if (cancelled) return;
        // A worker already waiting from a previous visit.
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              offerUpdate(installing);
            }
          });
        });
        // Check for a new deploy when the app comes back to the foreground.
        const onVisible = () => {
          if (document.visibilityState === "visible") void reg.update().catch(() => undefined);
        };
        document.addEventListener("visibilitychange", onVisible);
      })
      .catch(() => {
        /* SW unsupported or blocked (private mode); the app still works online */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
