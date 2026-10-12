import { createFileRoute } from "@tanstack/react-router";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { CommunicationPreferences } from "@/components/app/CommunicationPreferences";
import { NotificationSettings } from "@/components/app/NotificationSettings";

export const Route = createFileRoute("/app/preferences")({
  head: () => ({ meta: [{ title: "Notifications & preferences" }] }),
  component: () => (
    <AppPage title="Notifications" back="/app/more">
      <SignInGate message="Sign in to choose which messages you receive.">
        <div className="space-y-6">
          <NotificationSettings />
          <CommunicationPreferences />
        </div>
      </SignInGate>
    </AppPage>
  ),
});
