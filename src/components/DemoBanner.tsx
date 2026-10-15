import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_REPO_URL } from "@/lib/demo";

/**
 * Shown on every page of a showcase install (see `ResolvedFeatures.demo`) so nobody
 * mistakes the fictional church for a real one, and so anyone who likes what
 * they see knows where to get it.
 */
export function DemoBanner() {
  const { demo } = useFeatures();
  if (!demo) return null;
  return (
    <div className="relative z-50 bg-primary px-4 py-2 text-center text-xs text-primary-foreground sm:text-sm">
      <strong className="font-semibold">Demo site.</strong> Every name and number here is fictional,
      and any changes you make reset every night.{" "}
      <a
        href={DEMO_REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="whitespace-nowrap font-semibold underline underline-offset-2"
      >
        Get it free for your church →
      </a>
    </div>
  );
}
