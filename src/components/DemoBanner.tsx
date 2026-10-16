import { useAuth } from "@/hooks/useAuth";
import { demoRoleFor, useDemoSignIn } from "@/hooks/useDemoSignIn";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_ACCOUNTS, DEMO_REPO_URL, type DemoRole } from "@/lib/demo";

/**
 * Shown on every page of a showcase install (see `ResolvedFeatures.demo`) so nobody
 * mistakes the fictional church for a real one, and so anyone who likes what
 * they see knows where to get it. While signed in as a demo account it also
 * offers a one-click switch to the other view (admin <-> member).
 */
export function DemoBanner() {
  const { demo } = useFeatures();
  const { user } = useAuth();
  const { busy, signInAs } = useDemoSignIn();
  if (!demo) return null;

  const current = demoRoleFor(user?.email);
  const other: DemoRole | null = current === "admin" ? "member" : current ? "admin" : null;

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
      {current && other && (
        <div className="mt-1">
          You're viewing it as a {DEMO_ACCOUNTS[current].name}.{" "}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void signInAs(other)}
            className="whitespace-nowrap font-semibold underline underline-offset-2 disabled:opacity-70"
          >
            {busy ? "Switching…" : `Switch to the ${DEMO_ACCOUNTS[other].name} view →`}
          </button>
        </div>
      )}
    </div>
  );
}
