// The extension contract. Upstream only ever ADDS optional fields here; it
// never removes or renames one, so a church's src/custom/index.ts keeps
// compiling across template updates.
import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";

/** An extra link in the admin sidebar. */
export interface CustomAdminNavItem {
  /** Route path, e.g. "/custom/food-pantry". Custom pages live in src/routes/custom/. */
  to: string;
  label: string;
  icon: LucideIcon;
  /** Show to content editors too (default: staff only). */
  editorOk?: boolean;
  /** Show in website-only installs too (default: CRM installs only). */
  websiteOk?: boolean;
}

/** An extra tab in the church app's bottom bar (keep to one or two). */
export interface CustomAppTab {
  /** Unique id, e.g. "pantry". */
  id: string;
  label: string;
  /** Route path, e.g. "/app/custom/pantry" or "/custom/pantry". */
  to: string;
  icon: LucideIcon;
}

/**
 * A page of your own INSIDE the church app, with the tab bar still there.
 *
 * Register one here and it is served at `/app/p/<slug>` by a route this
 * template already ships — you never add a file to `src/routes/`, so the page
 * survives every template update untouched. Point a `CustomAppTab` or a
 * `CustomMoreItem` at the same path to give people a way to reach it.
 *
 * (A page under `src/routes/custom/` still works and still renders with the
 * public website chrome. Use that for something the whole world should see;
 * use this for something that belongs in the app.)
 */
export interface CustomAppPage {
  /** URL segment, e.g. "pantry" → /app/p/pantry. Lowercase, digits and dashes. */
  slug: string;
  /** Shown in the app's header bar. */
  title: string;
  component: ComponentType;
  /** Send people who are not signed in to the sign-in screen (default: no). */
  requiresAuth?: boolean;
}

/** An extra row in the app's More tab, under Explore. */
export interface CustomMoreItem {
  to: string;
  label: string;
  help?: string;
  icon: LucideIcon;
}

/** An extra tab under Admin > Settings. */
export interface CustomSettingsSection {
  /** Unique id, used as the tab value. */
  id: string;
  label: string;
  component: ComponentType<{ readOnly: boolean }>;
  /** Only admins see it (default: any staff). */
  adminOnly?: boolean;
}

export interface Customizations {
  /** Label for the sidebar group that holds the custom links (default "Custom"). */
  adminNavLabel?: string;
  adminNavItems?: CustomAdminNavItem[];
  appTabs?: CustomAppTab[];
  /** Pages of your own rendered inside the app shell, at /app/p/<slug>. */
  appPages?: CustomAppPage[];
  appMoreItems?: CustomMoreItem[];
  settingsSections?: CustomSettingsSection[];
}
