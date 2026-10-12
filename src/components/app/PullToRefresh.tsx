import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Touch pull-to-refresh for the main list screens. Only engages when the page
 * is scrolled to the top and the pull is mostly vertical; calls `onRefresh`
 * once the pull passes the threshold and shows a small spinner-free indicator.
 */
export function PullToRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => Promise<unknown> | unknown;
  children: React.ReactNode;
}) {
  const startY = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const THRESHOLD = 72;

  function onTouchStart(e: React.TouchEvent) {
    if (window.scrollY > 0 || refreshing) return;
    startY.current = e.touches[0].clientY;
  }
  function onTouchMove(e: React.TouchEvent) {
    if (startY.current == null) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy <= 0 || window.scrollY > 0) {
      setPull(0);
      return;
    }
    setPull(Math.min(dy * 0.5, THRESHOLD + 24));
  }
  async function onTouchEnd() {
    if (startY.current == null) return;
    startY.current = null;
    if (pull >= THRESHOLD) {
      setRefreshing(true);
      setPull(THRESHOLD * 0.6);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPull(0);
      }
    } else {
      setPull(0);
    }
  }

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <div
        aria-hidden
        className="flex items-center justify-center overflow-hidden text-muted-foreground transition-[height]"
        style={{ height: pull }}
      >
        <RefreshCw
          className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`}
          style={{
            transform: `rotate(${Math.min(pull, THRESHOLD) * 3}deg)`,
            opacity: pull / THRESHOLD,
          }}
        />
      </div>
      {children}
    </div>
  );
}
