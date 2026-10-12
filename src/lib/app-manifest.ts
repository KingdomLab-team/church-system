// Web app manifest builder for the church app.
//
// Pure: church settings in, manifest object out. The route at
// `src/routes/manifest[.]webmanifest.ts` reads settings server-side and calls
// this; the tests in `app-manifest.test.ts` cover the fallback-icon path and
// the `features.app` off case without a server.

import type { ResolvedApp } from "@/lib/app-settings";

export interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: "any" | "maskable";
}

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "portrait";
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
  shortcuts: Array<{ name: string; url: string; icons?: ManifestIcon[] }>;
}

export const APP_SCOPE = "/app";

export interface ManifestInput {
  app: ResolvedApp;
  /** `features.app` — when off, the manifest is not served at all. */
  appEnabled: boolean;
  /** Which shortcuts to include (hidden sections drop their shortcut). */
  hiddenSections?: readonly string[];
}

/**
 * Build the manifest, or `null` when the app is switched off (the route turns
 * that into a 404 so browsers never offer to install a disabled app).
 */
export function buildManifest(input: ManifestInput): WebAppManifest | null {
  if (!input.appEnabled) return null;
  const { app } = input;
  const hidden = new Set(input.hiddenSections ?? app.hiddenSections);

  const icons: ManifestIcon[] = [
    { src: app.icons.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: app.icons.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
    { src: app.icons.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
  ];

  const shortcuts: WebAppManifest["shortcuts"] = [];
  if (!hidden.has("give")) shortcuts.push({ name: "Give", url: `${APP_SCOPE}/give` });
  if (!hidden.has("sermons")) shortcuts.push({ name: "Sermons", url: `${APP_SCOPE}/sermons` });
  if (!hidden.has("events")) shortcuts.push({ name: "Events", url: `${APP_SCOPE}/events` });

  return {
    id: APP_SCOPE,
    name: app.name,
    short_name: app.shortName,
    description: app.description,
    start_url: APP_SCOPE,
    scope: APP_SCOPE,
    display: "standalone",
    orientation: "portrait",
    theme_color: app.themeColor,
    background_color: app.backgroundColor,
    icons,
    shortcuts,
  };
}
