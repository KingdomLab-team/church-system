import { createFileRoute, Link } from "@tanstack/react-router";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

// Precached by the service worker and served for /app navigations that fail
// while offline.
export const Route = createFileRoute("/app/offline")({
  head: () => ({ meta: [{ title: "You're offline" }] }),
  component: OfflinePage,
});

function OfflinePage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <WifiOff className="h-8 w-8" />
      </span>
      <h1 className="mt-5 font-display text-2xl text-primary">You&apos;re offline</h1>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">
        This screen needs a connection. Check your signal or Wi-Fi and try again.
      </p>
      <div className="mt-6 flex gap-2">
        <Button className="h-12" onClick={() => window.location.reload()}>
          Try again
        </Button>
        <Button asChild variant="outline" className="h-12">
          <Link to="/app">Home</Link>
        </Button>
      </div>
    </div>
  );
}
