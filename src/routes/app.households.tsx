import { createFileRoute } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { HouseholdsDirectory } from "@/components/app/HouseholdsDirectory";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/app/households")({
  head: () => ({ meta: [{ title: "Households" }] }),
  component: () => (
    <AppPage title="Households" back="/app/more">
      <SignInGate message="The households directory is for members and staff.">
        <Button asChild variant="outline" className="mb-4 h-12 w-full">
          <a href="/directory">
            <Users className="mr-2 h-4 w-4" /> Open the full member directory
          </a>
        </Button>
        <HouseholdsDirectory />
      </SignInGate>
    </AppPage>
  ),
});
