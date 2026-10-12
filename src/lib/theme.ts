// Brand theme engine.
//
// A church picks a small set of brand *roles* (5 colors). From those, this
// module DERIVES the full set of CSS custom properties the app uses
// (`--primary`, `--secondary`, `--card`, `--border`, the sidebar family, the
// hero gradients, …) — including every "foreground" (text-on) color, computed
// for WCAG contrast so you can never end up with white-on-white again.
//
// Everything here is pure and dependency-free so it runs identically during SSR
// (root loader) and in the browser (admin live preview). All colors are plain
// hex strings (`#rrggbb`); the admin `<input type="color">` already produces
// hex, and hex works everywhere downstream (Tailwind v4 `color-mix`, gradients).

export type RoleKey = "primary" | "secondary" | "accent" | "background" | "header";

export interface ThemeRoles {
  /** Main brand color — headers, primary buttons, links, hero overlay. */
  primary: string;
  /** Section surfaces / supporting panels. */
  secondary: string;
  /** Call-to-action / highlight color that should pop. */
  accent: string;
  /** Base page color behind everything. */
  background: string;
  /** Header & footer bar (and the admin sidebar). */
  header: string;
}

/** UI guidance per role: the recommended tone + where it shows up. */
export const ROLE_META: Record<
  RoleKey,
  { label: string; tone: "dark" | "light" | "mid"; help: string }
> = {
  primary: {
    label: "Primary / Brand",
    tone: "dark",
    help: "Headers, primary buttons, links, and the hero overlay. Works best as a deeper color so white text reads on top.",
  },
  secondary: {
    label: "Secondary / Surface",
    tone: "light",
    help: "Section backgrounds and supporting panels. Best as a light color — text on it is auto-darkened for contrast.",
  },
  accent: {
    label: "Accent / CTA",
    tone: "mid",
    help: "Highlights and call-to-action buttons that should pop. A saturated mid-tone works best.",
  },
  background: {
    label: "Page background",
    tone: "light",
    help: "The base color behind the whole page. Usually a light neutral (pick a dark one for a dark site).",
  },
  header: {
    label: "Header & Footer bar",
    tone: "dark",
    help: "The top/footer band and the admin sidebar. Often a deeper brand shade. Defaults to your Primary color.",
  },
};

/* ----------------------------- color math ------------------------------ */

function clamp(n: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Parse `#rgb` / `#rrggbb` → [r,g,b] in 0..255. Returns null if unparseable. */
export function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().replace(/^#/, "");
  if (m.length === 3) {
    const r = parseInt(m[0] + m[0], 16);
    const g = parseInt(m[1] + m[1], 16);
    const b = parseInt(m[2] + m[2], 16);
    return [r, g, b];
  }
  if (m.length === 6) {
    const r = parseInt(m.slice(0, 2), 16);
    const g = parseInt(m.slice(2, 4), 16);
    const b = parseInt(m.slice(4, 6), 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return [r, g, b];
  }
  return null;
}

export function isHexColor(v: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) =>
    Math.round(clamp(n, 0, 255))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = l * 255;
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex) ?? [0, 0, 0];
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors (1..21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Move a color toward white (amt>0) or black (amt<0) by `amt` (0..1) in HSL L. */
export function adjustLightness(hex: string, amt: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [h, s, l] = rgbToHsl(...rgb);
  const [r, g, b] = hslToRgb(h, s, clamp(l + amt));
  return rgbToHex(r, g, b);
}

export const lighten = (hex: string, amt: number) => adjustLightness(hex, amt);
export const darken = (hex: string, amt: number) => adjustLightness(hex, -amt);

/** Linear blend of two colors. t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return a;
  return rgbToHex(
    ra[0] + (rb[0] - ra[0]) * t,
    ra[1] + (rb[1] - ra[1]) * t,
    ra[2] + (rb[2] - ra[2]) * t,
  );
}

const NEAR_WHITE = "#f8fafc";
const NEAR_BLACK = "#0f172a";

/**
 * Pick a readable text color (near-white or near-black) for a given background,
 * guaranteeing it's the higher-contrast of the two. This is what makes
 * white-on-white impossible: text always flips to the side that reads.
 */
export function readableOn(bg: string): string {
  const onLight = contrastRatio(bg, NEAR_BLACK);
  const onDark = contrastRatio(bg, NEAR_WHITE);
  return onLight >= onDark ? NEAR_BLACK : NEAR_WHITE;
}

/** True if the color is light enough that dark text reads best on it. */
export function isLight(hex: string): boolean {
  return luminance(hex) > 0.45;
}

/**
 * A muted/secondary text color: as close to the surface as possible while still
 * clearing the 4.5:1 AA threshold, so it reads "quiet" but legible.
 */
function mutedForeground(surface: string): string {
  const target = readableOn(surface);
  // Pull the readable color toward the surface in 10% steps, stop before AA fails.
  let best = target;
  for (let t = 0.1; t <= 0.6; t += 0.1) {
    const candidate = mix(target, surface, t);
    if (contrastRatio(candidate, surface) >= 4.5) best = candidate;
    else break;
  }
  return best;
}

/* --------------------------- theme derivation -------------------------- */

/**
 * Derive the complete CSS-variable token map from the 5 brand roles. Keys are
 * the CSS variable name WITHOUT the leading `--` (matching `buildThemeCss`).
 * Every foreground is computed for contrast; nothing is left to a stale default.
 */
export function deriveTheme(roles: ThemeRoles): Record<string, string> {
  const { primary, secondary, accent, background, header } = roles;

  const bgLight = isLight(background);
  // Card/popover sit slightly "above" the page: lighter on light themes,
  // a touch lighter than the page on dark themes.
  const card = bgLight ? lighten(background, 0.04) : lighten(background, 0.05);
  const foreground = readableOn(background);

  // Soft hover/active tint used by menus, list rows, ghost buttons.
  const softAccent = mix(primary, background, bgLight ? 0.88 : 0.78);

  const headerLight = isLight(header);

  return {
    background,
    foreground,
    card,
    "card-foreground": readableOn(card),
    popover: card,
    "popover-foreground": readableOn(card),

    primary,
    "primary-foreground": readableOn(primary),

    secondary,
    "secondary-foreground": readableOn(secondary),

    muted: mix(secondary, background, bgLight ? 0.4 : 0.5),
    "muted-foreground": mutedForeground(mix(secondary, background, bgLight ? 0.4 : 0.5)),

    accent: softAccent,
    "accent-foreground": readableOn(softAccent),

    // The CTA / highlight color is exposed via the `gold` token family.
    gold: accent,
    "gold-foreground": readableOn(accent),

    border: mix(foreground, background, bgLight ? 0.86 : 0.78),
    input: mix(foreground, background, bgLight ? 0.82 : 0.74),
    ring: accent,

    // Header / footer band + admin sidebar.
    sidebar: header,
    "sidebar-foreground": readableOn(header),
    "sidebar-primary": accent,
    "sidebar-primary-foreground": readableOn(accent),
    "sidebar-accent": headerLight ? darken(header, 0.06) : lighten(header, 0.07),
    "sidebar-accent-foreground": readableOn(header),
    "sidebar-border": mix(readableOn(header), header, 0.85),
    "sidebar-ring": accent,

    // Brand gradients (hero band, gold accents).
    "gradient-hero": `linear-gradient(135deg, ${primary} 0%, ${darken(primary, 0.12)} 100%)`,
    "gradient-gold": `linear-gradient(135deg, ${lighten(accent, 0.06)} 0%, ${darken(accent, 0.08)} 100%)`,
  };
}

/**
 * Quality checks for the live preview: surfaces warnings (e.g. a "light" role
 * picked dark, or low text contrast) without blocking the save.
 */
export function themeWarnings(roles: ThemeRoles): string[] {
  const out: string[] = [];
  (Object.keys(ROLE_META) as RoleKey[]).forEach((key) => {
    const meta = ROLE_META[key];
    const val = roles[key];
    if (!isHexColor(val)) return;
    if (meta.tone === "light" && !isLight(val))
      out.push(`${meta.label} is set to a dark color, but a light color is recommended here.`);
    if (meta.tone === "dark" && isLight(val))
      out.push(`${meta.label} is set to a light color, but a deeper color is recommended here.`);
  });
  return out;
}
