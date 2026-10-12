import { createFileRoute } from "@tanstack/react-router";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { MemberReservations } from "@/components/app/MemberReservations";

export const Route = createFileRoute("/app/reservations")({
  head: () => ({ meta: [{ title: "Facility reservations" }] }),
  component: () => (
    <AppPage title="Facility reservations" back="/app/more">
      <p className="mb-3 text-sm text-muted-foreground">
        Upcoming reservations of church rooms and spaces. Internal notes stay private.
      </p>
      <SignInGate message="Sign in to see upcoming facility reservations.">
        <MemberReservations />
      </SignInGate>
    </AppPage>
  ),
});
