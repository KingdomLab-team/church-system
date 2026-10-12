import { createFileRoute } from "@tanstack/react-router";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { InviteFriendCard } from "@/components/app/InviteFriendCard";

export const Route = createFileRoute("/app/invite")({
  head: () => ({ meta: [{ title: "Invite a friend" }] }),
  component: () => (
    <AppPage title="Invite a friend" back="/app/more">
      <SignInGate message="Sign in to send an invitation.">
        <InviteFriendCard />
      </SignInGate>
    </AppPage>
  ),
});
