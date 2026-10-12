import { Link } from "@tanstack/react-router";
import { Bell, UserCircle2 } from "lucide-react";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { useAuth } from "@/hooks/useAuth";
import { TabBar } from "./TabBar";
import { useSignInHref } from "./SignInGate";

/**
 * The app frame: compact top bar (church logo, name, inbox bell, account), the
 * scrolling content area, and the fixed bottom tab bar. Everything under /app
 * renders inside this so it feels like one app rather than a set of pages.
 */
export function AppShell({
  children,
  unreadCount = 0,
}: {
  children: React.ReactNode;
  unreadCount?: number;
}) {
  const church = useChurchSettings();
  const { user } = useAuth();
  const signInHref = useSignInHref();
  const inboxVisible = !church.app.hiddenSections.includes("inbox");

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <header
        className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-3">
          <Link to="/app" className="flex min-w-0 items-center gap-2.5">
            {church.logoUrl ? (
              <img
                src={church.logoUrl}
                alt=""
                className={`h-9 w-9 object-cover ${
                  church.logoShape === "square"
                    ? "rounded-lg"
                    : church.logoShape === "original"
                      ? "w-auto max-w-24 object-contain"
                      : "rounded-full"
                }`}
              />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-display text-primary-foreground">
                {church.initials}
              </span>
            )}
            <span className="truncate font-display text-base text-primary">{church.app.name}</span>
          </Link>
          <div className="flex items-center gap-0.5">
            {inboxVisible && (
              <Link
                to="/app/inbox"
                search={{}}
                aria-label={unreadCount > 0 ? `Inbox, ${unreadCount} unread` : "Inbox"}
                className="relative flex h-11 w-11 items-center justify-center rounded-full text-foreground/80 hover:bg-accent"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-background" />
                )}
              </Link>
            )}
            {user ? (
              <Link
                to="/app/profile"
                aria-label="My account"
                className="flex h-11 w-11 items-center justify-center rounded-full text-foreground/80 hover:bg-accent"
              >
                <UserCircle2 className="h-6 w-6" />
              </Link>
            ) : (
              <Link
                to="/login"
                search={{ redirect: signInHref }}
                className="flex h-11 items-center rounded-full px-3 text-sm font-medium text-primary hover:bg-accent"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4"
        style={{ paddingBottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}
      >
        {children}
      </main>

      <TabBar badges={{ home: unreadCount }} />
    </div>
  );
}
