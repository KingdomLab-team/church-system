import { createFileRoute } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { InstallInstructions } from "@/components/app/InstallPrompt";
import { AppPage, ListSkeleton } from "@/components/app/AppPage";

// The QR poster points here. It has to work for a non-technical person on the
// exact phone they are holding, so the instructions come from the detected
// platform and browser (see src/lib/install-state.ts).
export const Route = createFileRoute("/app/install")({
  head: () => ({ meta: [{ title: "Add to your phone" }] }),
  component: InstallPage,
});

function InstallPage() {
  const church = useChurchSettings();
  const { state, nativeReady, promptInstall } = useInstallPrompt();
  const app = church.app;

  return (
    <AppPage title="Add to your phone" back="/app">
      <div className="mb-5 flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
        <img
          src={app.icons.icon192}
          alt=""
          className="h-16 w-16 rounded-2xl border border-border bg-background object-cover"
        />
        <div className="min-w-0">
          <div className="font-display text-xl text-primary">{app.name}</div>
          <p className="text-sm text-muted-foreground">{app.description}</p>
        </div>
      </div>

      <p className="mb-4 text-sm text-muted-foreground">
        {state?.installed
          ? "Thanks for installing."
          : "Nothing to download from an app store. Add it to your home screen in a few taps and it opens like any other app."}
      </p>

      {state ? (
        <InstallInstructions
          state={state}
          nativeReady={nativeReady}
          onNativeInstall={() => void promptInstall()}
        />
      ) : (
        <ListSkeleton rows={3} />
      )}

      {state && !state.installed && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Once it&apos;s on your home screen you can turn on notifications for announcements, your
            groups, and check-in from <strong>More → Notifications</strong>.
          </p>
        </div>
      )}
    </AppPage>
  );
}
