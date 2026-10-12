import { Link } from "@tanstack/react-router";
import { Download, Share, SquarePlus, X, Compass, MoreVertical, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import type { InstallState } from "@/lib/install-state";

/**
 * Step-by-step install instructions for the phone the person is holding.
 * iOS Safari has no install event, so the copy has to be exact: what to tap,
 * where it is, and what the icon looks like. Shown on /app/install and inside
 * the push-permission pre-prompt on iPhones that are not installed yet.
 */
export function InstallInstructions({
  state,
  nativeReady,
  onNativeInstall,
}: {
  state: InstallState;
  nativeReady: boolean;
  onNativeInstall?: () => void;
}) {
  const church = useChurchSettings();
  const appName = church.app.name;

  if (state.installed) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5">
        <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
        <div>
          <div className="font-medium text-foreground">You&apos;re all set</div>
          <p className="mt-1 text-sm text-muted-foreground">
            {appName} is installed on this device. Open it from your home screen any time.
          </p>
        </div>
      </div>
    );
  }

  if (state.platform === "ios") {
    if (state.iosNeedsSafari) {
      return (
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Compass className="h-5 w-5 text-primary" /> First, open this page in Safari
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            iPhones can only add apps to the home screen from Safari. Tap the three dots or the
            share icon in this browser, choose <strong>Open in Safari</strong>, then come back to
            this page.
          </p>
        </div>
      );
    }
    return (
      <ol className="space-y-3">
        <Step n={1} icon={<Share className="h-5 w-5" />}>
          Tap the <strong>Share</strong> button. It&apos;s the square with an arrow pointing up, in
          the bar at the bottom of Safari (on iPad it&apos;s at the top).
        </Step>
        <Step n={2} icon={<SquarePlus className="h-5 w-5" />}>
          Scroll down the list and tap <strong>Add to Home Screen</strong>.
        </Step>
        <Step n={3} icon={<Download className="h-5 w-5" />}>
          Tap <strong>Add</strong> in the top right corner. {appName} now has its own icon on your
          home screen.
        </Step>
      </ol>
    );
  }

  if (state.canUseNativePrompt) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5">
        {nativeReady ? (
          <>
            <p className="text-sm text-muted-foreground">
              Add {appName} to your {state.platform === "android" ? "home screen" : "desktop"} for
              one-tap access and notifications.
            </p>
            <Button className="mt-4 h-12 w-full text-base" variant="hero" onClick={onNativeInstall}>
              <Download className="mr-2 h-5 w-5" /> Install {church.app.shortName}
            </Button>
          </>
        ) : (
          <ol className="space-y-3">
            <Step n={1} icon={<MoreVertical className="h-5 w-5" />}>
              Tap the <strong>three dots</strong> menu in the top right of your browser.
            </Step>
            <Step n={2} icon={<Download className="h-5 w-5" />}>
              Tap <strong>Add to Home screen</strong> (or <strong>Install app</strong>), then
              confirm.
            </Step>
          </ol>
        )}
      </div>
    );
  }

  return (
    <ol className="space-y-3">
      <Step n={1} icon={<MoreVertical className="h-5 w-5" />}>
        Open your browser&apos;s menu (usually three dots or three lines).
      </Step>
      <Step n={2} icon={<Download className="h-5 w-5" />}>
        Look for <strong>Add to Home screen</strong>, <strong>Install</strong>, or{" "}
        <strong>Add to Dock</strong>, then confirm.
      </Step>
    </ol>
  );
}

function Step({
  n,
  icon,
  children,
}: {
  n: number;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-primary-foreground">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-foreground">{children}</div>
      <span className="mt-1 shrink-0 text-muted-foreground">{icon}</span>
    </li>
  );
}

/**
 * Compact "Add to your home screen" card for the Home feed. Hidden when the app
 * is already installed, during SSR, and for 30 days after a dismissal.
 */
export function InstallPrompt() {
  const { state, nativeReady, promptInstall, dismissed, dismiss } = useInstallPrompt();
  const church = useChurchSettings();
  if (!state || state.installed || dismissed) return null;

  return (
    <div className="relative rounded-2xl border border-gold/40 bg-gold/10 p-4">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-background/60"
      >
        <X className="h-5 w-5" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <img
          src={church.app.icons.icon192}
          alt=""
          className="h-12 w-12 shrink-0 rounded-xl border border-border bg-background object-cover"
        />
        <div>
          <div className="font-medium text-foreground">
            Add {church.app.shortName} to your phone
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            One tap from your home screen, and get notified about what matters.
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {state.canUseNativePrompt && nativeReady ? (
          <Button className="h-11 flex-1" variant="hero" onClick={() => void promptInstall()}>
            <Download className="mr-2 h-4 w-4" /> Install
          </Button>
        ) : (
          <Button asChild className="h-11 flex-1" variant="hero">
            <Link to="/app/install">Show me how</Link>
          </Button>
        )}
        <Button variant="ghost" className="h-11" onClick={dismiss}>
          Not now
        </Button>
      </div>
    </div>
  );
}
