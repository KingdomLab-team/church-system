import { DemoBanner } from "@/components/DemoBanner";
import { Outlet, Link, createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/hooks/useAuth";
import { ChurchSettingsProvider } from "@/hooks/useChurchSettings";
import { FeaturesProvider } from "@/hooks/useFeatures";
import { CampusProvider } from "@/hooks/useCampus";
import { ImpersonationBanner } from "@/components/admin/ImpersonationBanner";
import { churchConfig, buildThemeCss } from "@/config/church.config";
import { buildThemeCssFromParts } from "@/config/church.config.types";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveChurchSettings, DEFAULT_CHURCH, type ResolvedChurch } from "@/lib/church-settings";
import { resolveFeatures, DEFAULT_FEATURES, type ResolvedFeatures } from "@/lib/features";
import { churchJsonLd, websiteJsonLd } from "@/lib/seo";
import appCss from "../styles.css?url";

/** Root loader payload: the resolved church identity + product-area flags. */
type RootData = { church: ResolvedChurch; features: ResolvedFeatures };

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl text-primary">404</h1>
        <h2 className="mt-4 font-display text-xl text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  // Load the white-label church identity + product-area flags from app_settings
  // (server-side, via the service-role client) so <head> + first paint reflect
  // the church's configured values and enabled areas during SSR — without a code
  // change or rebuild. Both come from the same single allowlisted read.
  loader: async (): Promise<RootData> => {
    try {
      const raw = await getPublicChurchSettings();
      return { church: resolveChurchSettings(raw), features: resolveFeatures(raw) };
    } catch {
      // Never block rendering on settings — fall back to build-time defaults.
      return { church: DEFAULT_CHURCH, features: DEFAULT_FEATURES };
    }
  },
  head: (ctx: { loaderData?: RootData }) => {
    const church = ctx.loaderData?.church ?? DEFAULT_CHURCH;
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: church.meta.title },
        { name: "description", content: church.meta.description },
        { property: "og:title", content: church.meta.ogTitle },
        { property: "og:description", content: church.meta.ogDescription },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: church.name },
        { name: "twitter:title", content: church.meta.ogTitle },
        { name: "twitter:description", content: church.meta.ogDescription },
        { property: "og:image", content: church.meta.ogImage },
        { name: "twitter:image", content: church.meta.ogImage },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        { rel: "stylesheet", href: church.theme.fontsHref },
      ],
      scripts: [
        { type: "application/ld+json", children: JSON.stringify(churchJsonLd(church)) },
        { type: "application/ld+json", children: JSON.stringify(websiteJsonLd(church)) },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        {/* Per-church brand tokens, layered over the base palette in styles.css */}
        <style dangerouslySetInnerHTML={{ __html: buildThemeCss(churchConfig) }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const [queryClient] = useState(() => new QueryClient());
  // Seeded from the root loader → SSR-correct and available synchronously to the
  // whole tree via useChurchSettings() / useFeatures(), with build-time defaults
  // as the fallback.
  const data = Route.useLoaderData();
  const church = data?.church ?? DEFAULT_CHURCH;
  const features = data?.features ?? DEFAULT_FEATURES;
  return (
    <QueryClientProvider client={queryClient}>
      {/* Runtime brand overrides (colors + fonts) from app_settings, layered
          over the build-time defaults emitted in the shell. */}
      <style dangerouslySetInnerHTML={{ __html: buildThemeCssFromParts(church.theme) }} />
      <ChurchSettingsProvider value={church}>
        <FeaturesProvider value={features}>
          <AuthProvider>
            {/* Needs both the feature flag and the signed-in user, so it sits
                inside both. Collapses to a no-op when multi-site is off. */}
            <CampusProvider>
              <DemoBanner />
              <ImpersonationBanner />
              <Outlet />
              <Toaster />
            </CampusProvider>
          </AuthProvider>
        </FeaturesProvider>
      </ChurchSettingsProvider>
    </QueryClientProvider>
  );
}
