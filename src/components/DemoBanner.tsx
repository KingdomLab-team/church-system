import { useAuth } from "@/hooks/useAuth";
import { demoRoleFor, useDemoSignIn } from "@/hooks/useDemoSignIn";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_ACCOUNTS, DEMO_REPO_URL, type DemoRole } from "@/lib/demo";

const ROLES = Object.keys(DEMO_ACCOUNTS) as DemoRole[];

/**
 * Shown on every page of a showcase install (see `ResolvedFeatures.demo`) so nobody
 * mistakes the fictional church for a real one, and so anyone who likes what
 * they see knows where to get it.
 *
 * Under it sits the "explore" strip: one-click entry to the admin and member
 * views, so a first-time visitor does not have to guess that Sign In is the
 * way in. Once signed in as a demo account it offers a way back to that view
 * and a switch to the other one. It uses fixed colors rather than the church's
 * theme so it never reads as part of the church's own site.
 */
export function DemoBanner() {
  const { demo } = useFeatures();
  const { user } = useAuth();
  const { busy, signInAs } = useDemoSignIn();
  if (!demo) return null;

  const current = demoRoleFor(user?.email);
  const other: DemoRole | null = current === "admin" ? "member" : current ? "admin" : null;
  const buttonClass =
    "whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-700 disabled:opacity-70 sm:text-sm";

  return (
    <div className="relative z-50">
      <div className="bg-primary px-4 py-2 text-center text-xs text-primary-foreground sm:text-sm">
        <strong className="font-semibold">Demo site.</strong> Every name and number here is
        fictional, and any changes you make reset every night.{" "}
        <a
          href={DEMO_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap font-semibold underline underline-offset-2"
        >
          Get it free for your church →
        </a>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-amber-500 bg-amber-300 px-4 py-2 text-center text-sm text-slate-900">
        {current && other ? (
          <>
            <span>
              You're exploring as a <strong>{DEMO_ACCOUNTS[current].name}</strong>.
            </span>
            <a href={DEMO_ACCOUNTS[current].landing} className={buttonClass}>
              Open the {DEMO_ACCOUNTS[current].name} view
            </a>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void signInAs(other)}
              className={buttonClass}
            >
              {busy ? "Switching…" : `Switch to the ${DEMO_ACCOUNTS[other].name} view →`}
            </button>
          </>
        ) : (
          <>
            <span className="font-semibold">
              This is the public website. Step inside, no sign-up needed:
            </span>
            {ROLES.map((role) => (
              <button
                key={role}
                type="button"
                disabled={busy !== null}
                onClick={() => void signInAs(role)}
                title={DEMO_ACCOUNTS[role].description}
                className={buttonClass}
              >
                {busy === role ? "Opening…" : `${DEMO_ACCOUNTS[role].label} →`}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
