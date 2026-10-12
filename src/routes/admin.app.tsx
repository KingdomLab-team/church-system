import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useFeatures } from "@/hooks/useFeatures";
import { AppIdentityCard } from "@/components/admin/app/AppIdentityCard";
import { AppPosterCard } from "@/components/admin/app/AppPosterCard";
import { AppSectionsCard } from "@/components/admin/app/AppSectionsCard";
import { PushSettingsCard } from "@/components/admin/app/PushSettingsCard";
import { ExternalLink } from "lucide-react";

export const Route = createFileRoute("/admin/app")({
  head: () => ({ meta: [{ title: "Church App · Admin" }] }),
  component: AdminAppPage,
});

function AdminAppPage() {
  const { isAdmin, loading } = useAuth();
  const { app } = useFeatures();
  const readOnly = !isAdmin;

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Church App</div>
      <h1 className="mt-2 font-display text-4xl text-primary">App settings</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        The app people add to their phone&apos;s home screen. Brand it, print the QR poster, and
        turn on push notifications. Nothing here needs a developer.{" "}
        <a
          href="/app"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Open the app
        </a>
      </p>

      {!app && (
        <div className="mt-6 rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          The church app is currently switched off. The owner can turn it on under{" "}
          <Link to="/admin/settings" className="underline">
            Settings → Modules &amp; Plan
          </Link>
          . Everything you set up here is kept.
        </div>
      )}

      {!loading && readOnly && (
        <div className="mt-6 rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          You have staff access but only administrators can change app settings.
        </div>
      )}

      {!loading && (
        <div className="mt-8 grid gap-6">
          <AppIdentityCard readOnly={readOnly} />
          <AppPosterCard />
          <PushSettingsCard />
          <AppSectionsCard readOnly={readOnly} />
        </div>
      )}
    </div>
  );
}
