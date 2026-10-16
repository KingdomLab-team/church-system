// Runtime product-area feature flags.
//
// One codebase runs three ways: website-only, CRM-only (the church keeps its
// existing website), or both. The two booleans below decide which AREAS exist;
// flipping them unlocks/hides whole sections with NO redeploy.
//
// Two layers feed the resolved value (mirrors `church-settings.ts`):
//   1. Build-time default in `church.config.ts` (the tier preset — `website` or
//      `full`). Guarantees a sane value during SSR before settings have loaded.
//   2. Runtime override in `app_settings` (keys `features.crm` /
//      `features.website`). Lets an owner flip a clone live via the
//      Admin → Settings → Modules panel.
//
// `resolveFeatures` merges (2) over (1) into a serializable object used by both
// the server (root loader) and the client (via `useFeatures`). These flags are
// PRODUCT gating — RLS still independently restricts CRM tables by staff role.

import { churchConfig } from "@/config/church.config";
import { DEMO_MODE } from "@/lib/demo";

export interface ResolvedFeatures {
  /** The operational back office: /admin CRM sections, the app, /checkin. */
  crm: boolean;
  /** The public marketing website (/, /about, /sermons, …). */
  website: boolean;
  /**
   * The member-facing church app (the installable PWA at /app). Included with
   * the CRM; a church can switch it off. Defaults to on in the `full` preset
   * and off in the `website` preset. Older generated configs that predate the
   * flag fall back to the CRM flag (see `resolveFeatures`).
   */
  app: boolean;
  /**
   * Worship service planning (/admin/services and the app's My Schedule). On in
   * the `full` preset, off in `website`. Older generated configs that predate
   * the flag fall back to the CRM flag, like `app` does.
   */
  services: boolean;
  /**
   * Multi-site campuses. Off by default in EVERY preset — it is a priced tier,
   * and when off the campus switcher, the campus pickers and every campus
   * column are completely invisible.
   */
  multiSite: boolean;
  /**
   * Per-page website flags. These control which pages appear in the public
   * nav/footer (the routes stay reachable by URL). Runtime-overridable via
   * `features.<page>` keys so a church can trim its nav without a redeploy.
   */
  /**
   * Public showcase mode: the demo banner and one-click demo logins
   * (docs/DEMO.md). On when the build sets VITE_DEMO_MODE=true OR the database
   * carries the `demo.instance` marker that only a demo install sets, so a
   * demo works without a hosting setting and a real church never sees it.
   */
  demo: boolean;
  pages: {
    sermons: boolean;
    giving: boolean;
    missions: boolean;
    retreats: boolean;
    facilities: boolean;
  };
}

type Raw = Record<string, string | null | undefined>;

/**
 * Parse an `app_settings` string value as a boolean, falling back to the
 * build-time tier default when the row is absent/blank. Stored values are the
 * strings "true"/"false" (see the Modules panel + seed).
 */
function pickBool(raw: Raw, key: string, fallback: boolean): boolean {
  const v = raw[key];
  if (v == null) return fallback;
  const t = v.trim().toLowerCase();
  if (t === "true") return true;
  if (t === "false") return false;
  return fallback;
}

/** Merge runtime app_settings flags over the build-time tier defaults. */
export function resolveFeatures(raw: Raw = {}): ResolvedFeatures {
  const f = churchConfig.features;
  return {
    crm: pickBool(raw, "features.crm", f.crm),
    website: pickBool(raw, "features.website", f.website),
    app: pickBool(raw, "features.app", f.app ?? f.crm),
    services: pickBool(raw, "features.services", f.services ?? f.crm),
    // Never falls back to `crm`: a church that has not bought the tier does not
    // get it by owning the CRM.
    multiSite: pickBool(raw, "features.multiSite", f.multiSite ?? false),
    demo: DEMO_MODE || pickBool(raw, "demo.instance", false),
    pages: {
      sermons: pickBool(raw, "features.sermons", f.sermons),
      giving: pickBool(raw, "features.giving", f.giving),
      missions: pickBool(raw, "features.missions", f.missions),
      retreats: pickBool(raw, "features.retreats", f.retreats),
      facilities: pickBool(raw, "features.facilities", f.facilities),
    },
  };
}

/** The default resolved features (build-time tier preset only). */
export const DEFAULT_FEATURES: ResolvedFeatures = resolveFeatures();
