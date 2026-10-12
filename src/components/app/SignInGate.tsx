import { Link, useLocation } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { Skeleton } from "@/components/ui/skeleton";

/** The current in-app path, safe to hand to /login as a return target. */
export function useSignInHref(): string {
  const location = useLocation();
  const path =
    location.pathname + (location.searchStr || "") + (location.hash ? `#${location.hash}` : "");
  return path.startsWith("/app") ? path : "/app";
}

/**
 * Public browse, login to act. Wrap any gated screen or action in this: signed
 * in users see `children`; everyone else gets a clean "Sign in to continue"
 * card that returns them to exactly this screen after login. It never bounces
 * people to /login and loses their place.
 */
export function SignInGate({
  children,
  title = "Sign in to continue",
  message = "This part of the app is just for people with an account.",
  compact = false,
}: {
  children: React.ReactNode;
  title?: string;
  message?: string;
  compact?: boolean;
}) {
  const { user, loading } = useAuth();
  const redirect = useSignInHref();

  if (loading) {
    return compact ? (
      <Skeleton className="h-12 w-full rounded-xl" />
    ) : (
      <div className="space-y-3">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }
  if (user) return <>{children}</>;

  return (
    <div className={`rounded-2xl border border-border bg-card ${compact ? "p-4" : "p-6"}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LogIn className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-display text-lg text-primary">{title}</div>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button asChild className="h-12 flex-1 text-base" variant="hero">
              <Link to="/login" search={{ redirect }}>
                Sign in
              </Link>
            </Button>
            <Button asChild className="h-12 flex-1 text-base" variant="outline">
              <Link to="/login" search={{ redirect, mode: "signup" }}>
                Create account
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
