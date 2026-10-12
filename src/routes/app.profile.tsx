import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { ProfileForm } from "@/components/app/ProfileForm";
import { MailingAddressBanner } from "@/components/app/MailingAddressBanner";
import { MyCustomFields } from "@/components/app/MyCustomFields";
import { DataExportSection } from "@/components/app/DataExportSection";
import { DeleteAccountSection } from "@/components/app/DeleteAccountSection";

export const Route = createFileRoute("/app/profile")({
  head: () => ({ meta: [{ title: "My profile" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = useAuth();
  return (
    <AppPage title="My profile" back="/app/more">
      <SignInGate message="Sign in to see and update your profile.">
        {user && (
          <div className="space-y-6">
            <MailingAddressBanner userId={user.id} />
            <ProfileForm userId={user.id} />
            <MyCustomFields />
            <DataExportSection />
            <DeleteAccountSection />
          </div>
        )}
      </SignInGate>
    </AppPage>
  );
}
