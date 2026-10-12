import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Heart, Home, Loader2 } from "lucide-react";
import { PublicLayout } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { resolveMemberCard } from "@/utils/card.functions";

export const Route = createFileRoute("/welcome/$token")({
  head: () => ({ meta: [{ title: "Welcome" }] }),
  component: WelcomePage,
});

type State =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "ok"; householdId: string; householdLabel: string; firstName: string | null };

function WelcomePage() {
  const { token } = Route.useParams();
  const resolve = useServerFn(resolveMemberCard);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    void (async () => {
      try {
        const res = await resolve({ data: { token } });
        if (!res.ok) setState({ status: "not_found" });
        else
          setState({
            status: "ok",
            householdId: res.household_id,
            householdLabel: res.household_label,
            firstName: res.member_first_name,
          });
      } catch {
        setState({ status: "not_found" });
      }
    })();
  }, [token, resolve]);

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
        {state.status === "loading" && (
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        )}

        {state.status === "not_found" && (
          <>
            <h1 className="font-display text-3xl text-primary">Welcome!</h1>
            <p className="mt-3 text-muted-foreground">
              We couldn't find this card. Please see someone at the welcome desk and they'll get you
              set up.
            </p>
          </>
        )}

        {state.status === "ok" && (
          <>
            <Heart className="h-10 w-10 text-gold" />
            <h1 className="mt-4 font-display text-3xl text-primary">
              {state.firstName ? `Welcome, ${state.firstName}!` : "Welcome!"}
            </h1>
            <p className="mt-3 text-muted-foreground">
              So glad you're here. You're connected to the{" "}
              <span className="font-medium">{state.householdLabel}</span> household. Show this
              screen at the welcome desk to pick up your gift.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/admin/households/$householdId" params={{ householdId: state.householdId }}>
                <Home className="mr-2 h-4 w-4" /> Staff: open household
              </Link>
            </Button>
          </>
        )}
      </div>
    </PublicLayout>
  );
}
