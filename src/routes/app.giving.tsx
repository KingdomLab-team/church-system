import { createFileRoute } from "@tanstack/react-router";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { GivingHistory } from "@/components/app/GivingHistory";

export const Route = createFileRoute("/app/giving")({
  head: () => ({ meta: [{ title: "My giving" }] }),
  component: () => (
    <AppPage title="My giving" back="/app/give">
      <SignInGate message="Sign in to see your giving history, receipts, and statements.">
        <GivingHistory />
      </SignInGate>
    </AppPage>
  ),
});
