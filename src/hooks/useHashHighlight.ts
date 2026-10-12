import { useEffect } from "react";

/**
 * On mount and on hashchange, find the element matching `location.hash`,
 * scroll it into view, and apply a brief highlight ring.
 * Pass a `ready` flag so we can wait until items have rendered.
 */
export function useHashHighlight(ready: boolean) {
  useEffect(() => {
    if (!ready || typeof window === "undefined") return;

    const apply = () => {
      const hash = window.location.hash?.slice(1);
      if (!hash) return;
      const el = document.getElementById(hash);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add(
        "ring-2",
        "ring-gold",
        "ring-offset-2",
        "ring-offset-background",
        "transition-shadow",
      );
      window.setTimeout(() => {
        el.classList.remove("ring-2", "ring-gold", "ring-offset-2", "ring-offset-background");
      }, 2500);
    };

    // Defer one frame so layout is settled.
    const t = window.setTimeout(apply, 50);
    window.addEventListener("hashchange", apply);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", apply);
    };
  }, [ready]);
}
