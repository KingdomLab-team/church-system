// Runtime, white-label church identity.
//
// Two layers feed the displayed church identity:
//   1. Build-time defaults in `church.config.ts` (generic placeholders in the
//      template repo — never church-specific). These guarantee a sane first
//      paint during SSR before any settings have loaded.
//   2. Runtime values in the `app_settings` table, edited in-app via the
//      onboarding wizard / Admin → Settings. These let a church fill a form and
//      have it propagate across the whole site WITHOUT a code change or rebuild.
//
// `resolveChurchSettings` merges (2) over (1) into a single serializable
// `ResolvedChurch` object used by both the server (loaders, emails, SMS) and the
// client (via `useChurchSettings`). `resolveTemplate` substitutes `{{tokens}}`
// embedded in otherwise-generic copy so editors can keep the marketing copy and
// only the church-specific bits change.

import { churchConfig } from "@/config/church.config";
import { deriveTheme, isHexColor, type ThemeRoles } from "@/lib/theme";
import { HERO_KEYS } from "@/lib/hero-images";
import { resolveSiteContent, SITE_CONTENT_KEYS, type SiteContent } from "@/lib/site-content";
import { APP_SETTING_KEYS, resolveAppSettings, type ResolvedApp } from "@/lib/app-settings";
import { resolveTimeZone } from "@/lib/timezone";

/** Generic fallback used by server utilities when no church.name is configured. */
export const DEFAULT_CHURCH_NAME = churchConfig.name;

/**
 * The `app_settings` keys that are safe to expose publicly (footer, contact
 * page, SEO, SMS/email signatures). Read server-side with the service-role
 * client and handed to the client — so only this allowlist ever leaves the DB.
 * All keys live under `church.*` / `site.*` so the existing editor RLS allowlist
 * (`is_editable_setting_key`) already permits content editors to manage them.
 */
export const PUBLIC_SETTING_KEYS = [
  "church.name",
  "church.short_name",
  "church.initials",
  "church.portal_name",
  "church.location",
  "church.tagline",
  "church.phone",
  "church.email",
  "church.website_url",
  "church.address",
  "church.mailing_address",
  "church.service_times",
  "church.timezone",
  "church.facebook_url",
  "church.instagram_url",
  "church.youtube_url",
  "church.youtube_channel",
  "site.seo_title",
  "site.seo_description",
  "site.seo_og_image",
  "site.domain",
  "church.logo_url",
  "church.logo_shape",
  // YouTube identifiers (channel + pinned video) are public — they power the
  // homepage/sermons embeds. Only the ids, never credentials.
  "youtube.channel_id",
  "youtube.featured_video_id",
  // Editable public-site copy + homepage hero rotation (see `site-content.ts`).
  // Read here (server-side) so public pages never need an anon `app_settings`
  // query — there is deliberately no anon RLS policy on that table.
  ...Object.values(SITE_CONTENT_KEYS),
  ...Object.values(HERO_KEYS),
  // Product-area flags — non-secret (they only reveal which areas exist). Writes
  // are owner-only (RLS), but reads are public so SSR + client agree on which
  // areas to render. Resolved in `src/lib/features.ts`.
  "features.crm",
  "features.website",
  "features.app",
  "features.services",
  "features.multiSite",
  // Marks a public showcase install (docs/DEMO.md). Non-secret: it only turns
  // on the "this is a demo" banner. Set by hand on a demo database, never by
  // the app.
  "demo.instance",
  // Per-page website flags (nav visibility) — runtime-overridable like the
  // area flags above; defaults come from the build-time tier preset.
  "features.sermons",
  "features.giving",
  "features.missions",
  "features.retreats",
  "features.facilities",
  // Brand roles (5 colors); the full CSS-variable set is derived from these.
  "theme.primary",
  "theme.secondary",
  "theme.accent",
  "theme.background",
  "theme.header",
  // Back-compat: older installs stored the CTA color under `theme.gold`.
  "theme.gold",
  "theme.display_font",
  "theme.body_font",
  "theme.fonts_href",
  // Church-app identity + icons + the (public by design) VAPID public key.
  // Resolved in `src/lib/app-settings.ts`; served to the manifest route.
  ...APP_SETTING_KEYS,
] as const;

export interface ResolvedChurch {
  name: string;
  shortName: string;
  initials: string;
  portalName: string;
  location: string;
  tagline: string;
  domain: string;
  phone: string;
  email: string;
  websiteUrl: string;
  /** Single-line street address for display / maps (falls back to visitAddress). */
  address: string;
  mailingAddress: string;
  serviceTimes: string[];
  /**
   * IANA timezone for everything scheduled: reminders, scheduled announcements,
   * the check-in service day. Always a valid zone (see `resolveTimeZone`).
   */
  timezone: string;
  meta: {
    title: string;
    description: string;
    ogTitle: string;
    ogDescription: string;
    ogImage: string;
  };
  social: {
    facebook: string;
    instagram: string;
    youtube: string;
  };
  /** YouTube channel id/@handle used for sermon embeds. */
  youtubeChannel: string;
  /** Optional logo image URL; when set, shown instead of the initials badge. */
  logoUrl: string;
  /** How the logo renders: cropped circle (default), rounded square, or original aspect. */
  logoShape: "circle" | "square" | "original";
  /** Pinned video id/URL for the homepage embed (admin "featured video"). */
  youtubeFeaturedVideoId: string;
  /** Editable public-site copy (homepage, About, Visit, page headings, hero). */
  content: SiteContent;
  /** Brand theme — CSS custom-property overrides + fonts, applied at runtime. */
  theme: {
    tokens: Record<string, string>;
    displayFont: string;
    bodyFont: string;
    fontsHref: string;
  };
  /** Church-app (PWA) identity: name, icons, theme color, hidden sections. */
  app: ResolvedApp;
}

type Raw = Record<string, string | null | undefined>;

function pick(raw: Raw, key: string, fallback: string): string {
  const v = raw[key];
  return v != null && v.trim().length > 0 ? v.trim() : fallback;
}

/** Merge runtime app_settings over the build-time defaults. */
export function resolveChurchSettings(raw: Raw = {}): ResolvedChurch {
  const name = pick(raw, "church.name", churchConfig.name);
  const location = pick(raw, "church.location", churchConfig.location);

  const serviceTimesRaw = raw["church.service_times"];
  const serviceTimes =
    serviceTimesRaw && serviceTimesRaw.trim().length > 0
      ? serviceTimesRaw
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      : churchConfig.serviceTimes;

  const themeRoles = resolveThemeRoles(raw);
  const address = pick(raw, "church.address", churchConfig.visitAddress.lines.join(", "));
  const mailingAddress = pick(
    raw,
    "church.mailing_address",
    (churchConfig.mailingAddress?.lines ?? []).join(", "),
  );

  // SEO falls back smartly: once a church sets its name, the title/description
  // reflect it even before they fill the dedicated SEO fields.
  const nameWasSet = (raw["church.name"] ?? "").trim().length > 0;
  const defaultTitle = nameWasSet ? `${name} · ${location}` : churchConfig.meta.title;
  const title = pick(raw, "site.seo_title", defaultTitle);
  const description = pick(raw, "site.seo_description", churchConfig.meta.description);
  const ogImage = pick(raw, "site.seo_og_image", churchConfig.meta.ogImage);

  const shortName = pick(raw, "church.short_name", churchConfig.shortName);
  const initials = pick(raw, "church.initials", churchConfig.initials);
  const portalName = pick(raw, "church.portal_name", churchConfig.portalName);
  const tagline = pick(raw, "church.tagline", churchConfig.tagline);

  return {
    name,
    shortName,
    initials,
    portalName,
    location,
    tagline,
    domain: pick(raw, "site.domain", churchConfig.domain),
    phone: pick(raw, "church.phone", churchConfig.contact.phone),
    email: pick(raw, "church.email", churchConfig.contact.email),
    websiteUrl: pick(raw, "church.website_url", churchConfig.contact.websiteUrl),
    address,
    mailingAddress,
    serviceTimes,
    timezone: resolveTimeZone(raw["church.timezone"]),
    meta: {
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogImage,
    },
    social: {
      facebook: pick(raw, "church.facebook_url", churchConfig.social.facebook ?? ""),
      instagram: pick(raw, "church.instagram_url", churchConfig.social.instagram ?? ""),
      youtube: pick(raw, "church.youtube_url", churchConfig.social.youtube ?? ""),
    },
    // The Integrations key wins (owner-set), falling back to the onboarding key.
    youtubeChannel: pick(raw, "youtube.channel_id", pick(raw, "church.youtube_channel", "")),
    youtubeFeaturedVideoId: pick(raw, "youtube.featured_video_id", ""),
    logoUrl: pick(raw, "church.logo_url", churchConfig.logoUrl ?? ""),
    logoShape: resolveLogoShape(raw["church.logo_shape"]),
    content: resolveSiteContent(raw),
    theme: {
      // Resolve the 5 brand roles (church-set value over build-time default),
      // then DERIVE the full CSS-variable set so a single picked color cascades
      // across the whole site — no token can be left stranded on a default.
      tokens: {
        ...deriveTheme(themeRoles),
        ...(churchConfig.theme.tokens ?? {}),
      },
      displayFont: pick(raw, "theme.display_font", churchConfig.theme.displayFont),
      bodyFont: pick(raw, "theme.body_font", churchConfig.theme.bodyFont),
      fontsHref: pick(raw, "theme.fonts_href", churchConfig.theme.fontsHref),
    },
    app: resolveAppSettings(raw, {
      name,
      shortName,
      initials,
      portalName,
      tagline,
      primary: themeRoles.primary,
      background: themeRoles.background,
    }),
  };
}

function resolveLogoShape(v: string | null | undefined): "circle" | "square" | "original" {
  return v === "square" || v === "original" ? v : "circle";
}

/**
 * Resolve the 5 brand roles from settings, falling back to the build-time
 * defaults. Only valid hex values are honored (a blank/garbage setting falls
 * back). `theme.gold` is read as a back-compat source for the accent role.
 */
export function resolveThemeRoles(raw: Raw): ThemeRoles {
  const base = churchConfig.theme.roles;
  const fromKey = (key: string, fallback: string): string => {
    const v = (raw[key] ?? "").trim();
    return isHexColor(v) ? v : fallback;
  };
  return {
    primary: fromKey("theme.primary", base.primary),
    secondary: fromKey("theme.secondary", base.secondary),
    accent: fromKey("theme.accent", fromKey("theme.gold", base.accent)),
    background: fromKey("theme.background", base.background),
    header: fromKey("theme.header", fromKey("theme.primary", base.header)),
  };
}

/** The default resolved identity (build-time placeholders only). */
export const DEFAULT_CHURCH = resolveChurchSettings();

/** Flat map of `{{token}}` → value used by `resolveTemplate`. */
export function templateVars(c: ResolvedChurch): Record<string, string> {
  return {
    "church.name": c.name,
    "church.shortName": c.shortName,
    "church.initials": c.initials,
    "church.portalName": c.portalName,
    "church.location": c.location,
    "church.tagline": c.tagline,
    "church.phone": c.phone,
    "church.email": c.email,
    "church.websiteUrl": c.websiteUrl,
    "church.address": c.address,
    "church.domain": c.domain,
  };
}

/**
 * Replace `{{church.name}}`-style tokens in a copy string with resolved values.
 * Unknown tokens are left untouched (so a stray brace never silently vanishes).
 */
export function resolveTemplate(input: string, c: ResolvedChurch): string {
  const vars = templateVars(c);
  return input.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, token: string) =>
    Object.prototype.hasOwnProperty.call(vars, token) ? vars[token] : whole,
  );
}
