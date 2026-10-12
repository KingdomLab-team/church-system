import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { MyChildren } from "@/components/app/MyChildren";
import { ChildLinkRequests } from "@/components/app/ChildLinkRequests";

export const Route = createFileRoute("/app/children")({
  head: () => ({ meta: [{ title: "My children" }] }),
  component: ChildrenPage,
});

function ChildrenPage() {
  const { user } = useAuth();
  return (
    <AppPage title="My children" back="/app/more">
      <SignInGate message="Sign in to manage your children and authorized pickups.">
        {user && (
          <div className="space-y-6">
            <ChildLinkRequests />
            <MyChildren userId={user.id} />
          </div>
        )}
      </SignInGate>
    </AppPage>
  );
}
