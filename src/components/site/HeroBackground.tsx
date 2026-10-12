import { useEffect, useRef, useState } from "react";

type Props = {
  images: string[]; // resolved URLs in display order, all enabled
  intervalMs: number;
  alt: string;
};

// Cross-fade rotating background. For long intervals (>= 1 hour), we also pick
// the starting frame deterministically from the wall clock so visitors who land
// at the same time see the same image and the rotation "advances" without a
// tab being open.
export function HeroBackground({ images, intervalMs, alt }: Props) {
  const safeImages = images.length > 0 ? images : [];
  const [idx, setIdx] = useState(() => {
    if (safeImages.length <= 1) return 0;
    if (intervalMs >= 3_600_000) {
      return Math.floor(Date.now() / intervalMs) % safeImages.length;
    }
    return 0;
  });
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  }, []);

  useEffect(() => {
    if (safeImages.length <= 1) return;
    const tick = () => {
      if (intervalMs >= 3_600_000) {
        setIdx(Math.floor(Date.now() / intervalMs) % safeImages.length);
      } else {
        setIdx((i) => (i + 1) % safeImages.length);
      }
    };
    // Cap polling at 1 minute so very long intervals don't sleep through tab focus changes.
    const tickMs = Math.min(intervalMs, 60_000);
    const id = window.setInterval(tick, Math.max(500, tickMs));
    return () => window.clearInterval(id);
  }, [safeImages.length, intervalMs]);

  if (safeImages.length === 0) return null;
  if (safeImages.length === 1) {
    return (
      <img
        src={safeImages[0]}
        alt={alt}
        width={1920}
        height={1280}
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <div className="relative h-full w-full">
      {safeImages.map((src, i) => (
        <img
          key={src + i}
          src={src}
          alt={i === idx ? alt : ""}
          aria-hidden={i === idx ? undefined : true}
          width={1920}
          height={1280}
          className={`absolute inset-0 h-full w-full object-cover ${reduced.current ? "" : "transition-opacity duration-1000 ease-in-out"} ${i === idx ? "opacity-100" : "opacity-0"}`}
        />
      ))}
    </div>
  );
}
