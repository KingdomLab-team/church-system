import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { prefetchAppTabs } from "@/lib/app-queries";
import { useUnreadAnnouncements } from "@/hooks/useUnreadAnnouncements";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { useFeatures } from "@/hooks/useFeatures";
import { AppShell } from "@/components/app/AppShell";
import { ServiceWorkerManager } from "@/components/app/ServiceWorkerManager";
import { Button } from "@/components/ui/button";
import { DEFAULT_CHURCH, type ResolvedChurch } from "@/lib/church-settings";
import { NOINDEX } from "@/lib/seo";
import { splashLinks } from "@/lib/ios-splash";

// The church app: a separate, mobile-first route tree with its own manifest,
// service worker, and install flow. Public browse, sign in to act.
export const Route = createFileRoute("/app")({
  head: (ctx) => {
    // Root loader data (the first match) carries the resolved church identity.
    const rootData = ctx.matches[0]?.loaderData as { church?: ResolvedChurch } | undefined;
    const church: ResolvedChurch = rootData?.church ?? DEFAULT_CHURCH;
    const app = church.app;
    return {
      meta: [
        { title: app.name },
        NOINDEX,
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "theme-color", content: app.themeColor },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "default" },
        { name: "apple-mobile-web-app-title", content: app.shortName },
      ],
      links: [
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "apple-touch-icon", href: app.icons.apple180 },
        // iOS shows a white flash on launch for any screen size it has no
        // image for, so every size gets one. They are drawn on request from
        // the church's own colours — there is no folder of PNGs to go stale.
        ...splashLinks(),
      ],
    };
  },
  component: AppLayout,
});

function AppLayout() {
  const { app: appEnabled } = useFeatures();
  const church = useChurchSettings();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const unread = useUnreadAnnouncements(appEnabled && !church.app.hiddenSections.includes("inbox"));
  const hidden = church.app.hiddenSections;

  // Instant tab switching: warm the adjacent tabs' data once the shell mounts.
  useEffect(() => {
    if (!appEnabled) return;
    const t = setTimeout(() => void prefetchAppTabs(queryClient, hidden, user?.id ?? null), 800);
    return () => clearTimeout(t);
  }, [appEnabled, queryClient, hidden, user?.id]);

  if (!appEnabled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-2xl border border-border bg-card p-8 text-center">
          <h1 className="font-display text-2xl text-primary">The church app isn&apos;t on yet</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {church.name} hasn&apos;t turned on its app. Check back soon, or visit the website.
          </p>
          <Button asChild className="mt-6">
            <Link to="/">Go to the website</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <ServiceWorkerManager />
      <AppShell unreadCount={unread}>
        <Outlet />
      </AppShell>
    </>
  );
}
