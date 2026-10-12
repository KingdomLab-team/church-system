// Types and theming logic for the white-label church config.
//
// The actual per-church DATA lives in `church.config.ts`, which is generated
// from a JSON definition by `scripts/provision-church.mjs`. Keeping the shape
// and logic here (separate from the data) lets provisioning regenerate the data
// file deterministically without touching this logic.

import { deriveTheme, type ThemeRoles } from "@/lib/theme";

export type { ThemeRoles } from "@/lib/theme";

/**
 * Default brand roles for the template. Navy + cream + gold — deliberately NOT
 * green; the per-church values layer on top via config / Admin → Branding.
 */
export const DEFAULT_THEME_ROLES: ThemeRoles = {
  primary: "#1e3a5f",
  secondary: "#eef1f5",
  accent: "#b8860b",
  background: "#fbfaf7",
  header: "#1e3a5f",
};

export interface ChurchAddress {
  /** Display lines, e.g. ["123 Main Street", "Your City, ST 00000"]. */
  lines: string[];
}

export interface ChurchTheme {
  /**
   * The 5 brand roles the church picks. The full set of CSS custom properties
   * (`--primary`, `--secondary`, `--card`, the sidebar family, gradients, and
   * every contrast-safe foreground) is DERIVED from these via `deriveTheme`, so
   * a single color choice cascades across the whole site with nothing left on a
   * stale default.
   */
  roles: ThemeRoles;
  /**
   * Optional raw CSS custom-property overrides, layered on top of the derived
   * tokens for advanced/manual tweaks. Keys are the variable name without the
   * leading `--` (e.g. `border`, `gradient-hero`). Rarely needed.
   */
  tokens?: Record<string, string>;
  /** Font-family stacks; injected as `--font-display` / `--font-body`. */
  displayFont: string;
  bodyFont: string;
  /** Google Fonts (or other) stylesheet href to load the chosen fonts. */
  fontsHref: string;
}

export interface ChurchFeatures {
  /**
   * Product-area flags. `crm` exposes the whole operational back office
   * (/admin CRM sections, the church app, /checkin); `website` exposes the public
   * marketing site. These are the two flags that can be overridden at RUNTIME
   * via `app_settings` (keys `features.crm` / `features.website`) so a clone can
   * be flipped between website-only, CRM-only, and both with NO redeploy. The
   * value here is the build-time default (the tier preset); the runtime override
   * is resolved in `src/lib/features.ts`. See `resolveFeatures`.
   */
  crm: boolean;
  website: boolean;
  /**
   * The member-facing church app (installable PWA at /app). Ships free with
   * the CRM; optional in the type so generated configs that predate the flag
   * keep compiling (they fall back to `crm` at runtime).
   */
  app?: boolean;
  giving: boolean;
  sms: boolean;
  email: boolean;
  checkin: boolean;
  /**
   * Worship service planning: song library, service plans, team scheduling with
   * accept/decline, CCLI reporting. Part of the CRM, and the feature most often
   * decisive against Planning Center. Optional in the type so generated configs
   * that predate it keep compiling (they fall back to `crm` at runtime).
   */
  services?: boolean;
  /**
   * Multi-site campuses — a priced tier. OFF in every preset by design: a
   * single-campus church must not be able to tell the feature exists, and it
   * costs them nothing. Campuses live inside ONE church's database; this is not
   * multi-tenancy (see supabase/migrations/…_campuses.sql).
   */
  multiSite?: boolean;
  facilities: boolean;
  sermons: boolean;
  /** Sermon Content: turn a sermon transcript into a blog post, social captions, and a discussion guide. */
  sermonContent: boolean;
  retreats: boolean;
  missions: boolean;
}

/**
 * Feature presets. "website" is the public site only (the CRM is hidden);
 * "full" turns the whole CRM on. Moving a church from website to full is just
 * swapping the preset (flip flags) and adding their integration keys.
 */
export type ChurchTier = "website" | "full";

export const FEATURE_PRESETS: Record<ChurchTier, ChurchFeatures> = {
  website: {
    // Product areas: public site on, CRM off.
    website: true,
    crm: false,
    app: false,
    // Public-facing content only.
    sermons: true,
    retreats: true,
    missions: true,
    // CRM / operational features off.
    giving: false,
    sms: false,
    email: false,
    checkin: false,
    services: false,
    multiSite: false,
    facilities: false,
    sermonContent: false,
  },
  full: {
    // Product areas: everything on.
    website: true,
    crm: true,
    app: true,
    giving: true,
    sms: true,
    email: true,
    checkin: true,
    services: true,
    // Off even on `full`: only a church with more than one campus needs it.
    multiSite: false,
    facilities: true,
    sermons: true,
    sermonContent: true,
    retreats: true,
    missions: true,
  },
};

export interface ChurchConfig {
  /** Full legal/display name, e.g. "our church". */
  name: string;
  /** Shorter wordmark for the header, e.g. "our church". */
  shortName: string;
  /** Letter(s) shown in the round logo badge when no logo image is set. */
  initials: string;
  /** Optional logo image URL; when present, used instead of `initials`. */
  logoUrl?: string;
  /** Label for the member portal button, e.g. "Member Portal". */
  portalName: string;
  /** Location line under the wordmark, e.g. "Your City, State". */
  location: string;
  /** Footer tagline. */
  tagline: string;

  /** Primary domain (no protocol), e.g. "example.org". */
  domain: string;

  /** SEO + social metadata. */
  meta: {
    title: string;
    description: string;
    ogTitle: string;
    ogDescription: string;
    ogImage: string;
  };

  contact: {
    phone: string;
    email: string;
    websiteUrl: string;
  };

  visitAddress: ChurchAddress;
  mailingAddress?: ChurchAddress;

  /** Service-time lines for the footer, e.g. "Worship Service · 10:00 AM". */
  serviceTimes: string[];

  social: {
    facebook?: string;
    instagram?: string;
    youtube?: string;
  };

  theme: ChurchTheme;
  features: ChurchFeatures;
}

/**
 * Build the CSS that applies a theme on top of the base palette. Emitted into a
 * <style> tag so every brand override comes from config/settings rather than
 * editing `styles.css`. Takes the raw parts so it works for both build-time
 * config and runtime-resolved settings.
 */
export function buildThemeCssFromParts(parts: {
  tokens: Record<string, string>;
  displayFont: string;
  bodyFont: string;
}): string {
  const { tokens, displayFont, bodyFont } = parts;
  const lines = [
    `--font-display: ${displayFont};`,
    `--font-body: ${bodyFont};`,
    ...Object.entries(tokens).map(([key, value]) => `--${key}: ${value};`),
  ];
  return `:root {\n  ${lines.join("\n  ")}\n}`;
}

export function buildThemeCss(config: ChurchConfig): string {
  // `roles` is the source of truth; guard against legacy/partial configs so a
  // missing role set never throws.
  const roles = { ...DEFAULT_THEME_ROLES, ...(config.theme.roles ?? {}) };
  return buildThemeCssFromParts({
    tokens: { ...deriveTheme(roles), ...(config.theme.tokens ?? {}) },
    displayFont: config.theme.displayFont,
    bodyFont: config.theme.bodyFont,
  });
}
