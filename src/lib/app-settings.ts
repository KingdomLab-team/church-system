// Church-app (PWA) identity, resolved from `app_settings` over sane defaults.
//
// Mirrors the two-layer pattern in `church-settings.ts`: the church never has
// to touch a clone to launch its app — the name, icons, theme color and hidden
// sections are all admin-uploaded (Admin → App) and read at runtime by the
// manifest route, the app shell, and the install screen. Everything here is
// pure so it runs identically during SSR and in the browser.

import { isHexColor, readableOn } from "@/lib/theme";

/** `app_settings` keys that are public by design (icons, names, VAPID public key). */
export const APP_SETTING_KEYS = [
  "app.name",
  "app.short_name",
  "app.description",
  "app.theme_color",
  "app.icon_192",
  "app.icon_512",
  "app.icon_maskable_512",
  "app.icon_apple_180",
  "app.vapid_public_key",
  "app.hidden_sections",
] as const;

export type AppSettingKey = (typeof APP_SETTING_KEYS)[number];

/**
 * App sections an admin may hide (Admin → App → Sections). Home and More are
 * always present: Home is the start URL and More holds sign-in and settings.
 */
export const HIDEABLE_APP_SECTIONS = [
  "groups",
  "serve",
  "give",
  "checkin",
  "sermons",
  "events",
  "inbox",
  "directory",
] as const;

export type AppSection = (typeof HIDEABLE_APP_SECTIONS)[number];

export const APP_SECTION_LABELS: Record<AppSection, { label: string; help: string }> = {
  groups: { label: "Groups", help: "The Groups tab: browse, join, and leader tools." },
  serve: { label: "Serve", help: "The Serve tab: volunteer sign-ups and mission trips." },
  give: { label: "Give", help: "The Give tab: in-app giving and giving history." },
  checkin: { label: "Check-in", help: "Mobile pre-check-in for parents on service days." },
  sermons: { label: "Sermons", help: "Latest sermon on Home and the sermon library." },
  events: { label: "Events", help: "Upcoming events on Home and the events list." },
  inbox: { label: "Inbox", help: "Announcements inbox and the unread badge." },
  directory: { label: "Households directory", help: "Member-only households directory." },
};

/** Built-in fallback icon routes (dynamic PNGs drawn from the brand colors). */
export const FALLBACK_ICON_PATHS = {
  icon192: "/app-icon/192",
  icon512: "/app-icon/512",
  maskable512: "/app-icon/512?maskable=1",
  apple180: "/app-icon/180",
} as const;

export interface ResolvedApp {
  /** Full app name shown on the install screen and in the manifest. */
  name: string;
  /** Home-screen label (12 characters or fewer keeps it from truncating). */
  shortName: string;
  description: string;
  /** Hex color for the manifest `theme_color` and the status bar. */
  themeColor: string;
  /** Hex color for the manifest `background_color` (splash background). */
  backgroundColor: string;
  /** Readable text color on `themeColor`, for the fallback icon glyph. */
  themeForeground: string;
  icons: {
    icon192: string;
    icon512: string;
    maskable512: string;
    apple180: string;
  };
  /** True when the church has uploaded its own icon set. */
  hasCustomIcons: boolean;
  /** Web Push VAPID public key (public by design); empty until generated. */
  vapidPublicKey: string;
  hiddenSections: AppSection[];
}

type Raw = Record<string, string | null | undefined>;

interface ChurchIdentity {
  name: string;
  shortName: string;
  initials: string;
  portalName: string;
  tagline: string;
  primary: string;
  background: string;
}

function pick(raw: Raw, key: string, fallback: string): string {
  const v = raw[key];
  return v != null && v.trim().length > 0 ? v.trim() : fallback;
}

/** Short names longer than 12 characters get truncated on most home screens. */
export const SHORT_NAME_MAX = 12;

/**
 * Manifest `short_name`: an explicit value that fits, then the church's short
 * name, then initials (when they are more than a single letter), then the
 * short/full name truncated. Always non-empty so the manifest stays installable.
 */
export function deriveShortName(explicit: string, church: ChurchIdentity): string {
  const fits = (v: string) => v.length > 0 && v.length <= SHORT_NAME_MAX;
  const e = (explicit ?? "").trim();
  if (fits(e)) return e;
  const short = (church.shortName ?? "").trim();
  if (fits(short)) return short;
  const initials = (church.initials ?? "").trim();
  if (fits(initials) && initials.length >= 2) return initials;
  const base =
    [e, short, (church.name ?? "").trim(), initials].find((c) => c.length > 0) ?? "Church";
  return base.slice(0, SHORT_NAME_MAX).trim();
}

export function parseHiddenSections(v: string | null | undefined): AppSection[] {
  if (!v) return [];
  const allowed = new Set<string>(HIDEABLE_APP_SECTIONS);
  return v
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is AppSection => allowed.has(s));
}

export function resolveAppSettings(raw: Raw, church: ChurchIdentity): ResolvedApp {
  const themeColorRaw = pick(raw, "app.theme_color", church.primary);
  const themeColor = isHexColor(themeColorRaw) ? themeColorRaw : church.primary;
  const backgroundColor = isHexColor(church.background) ? church.background : "#ffffff";

  const icon192 = pick(raw, "app.icon_192", "");
  const icon512 = pick(raw, "app.icon_512", "");
  const maskable512 = pick(raw, "app.icon_maskable_512", "");
  const apple180 = pick(raw, "app.icon_apple_180", "");
  const hasCustomIcons = Boolean(icon192 && icon512);

  return {
    name: pick(raw, "app.name", church.portalName || church.name),
    shortName: deriveShortName(pick(raw, "app.short_name", ""), church),
    description: pick(raw, "app.description", church.tagline),
    themeColor,
    backgroundColor,
    themeForeground: readableOn(themeColor),
    icons: {
      icon192: icon192 || FALLBACK_ICON_PATHS.icon192,
      icon512: icon512 || FALLBACK_ICON_PATHS.icon512,
      maskable512: maskable512 || (icon512 ? icon512 : FALLBACK_ICON_PATHS.maskable512),
      apple180: apple180 || icon192 || FALLBACK_ICON_PATHS.apple180,
    },
    hasCustomIcons,
    vapidPublicKey: pick(raw, "app.vapid_public_key", ""),
    hiddenSections: parseHiddenSections(raw["app.hidden_sections"]),
  };
}
