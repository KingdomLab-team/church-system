import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Upload, Trash2, AlertTriangle } from "lucide-react";
import {
  ROLE_META,
  deriveTheme,
  themeWarnings,
  isLight,
  isHexColor,
  type RoleKey,
  type ThemeRoles,
} from "@/lib/theme";
import { DEFAULT_THEME_ROLES } from "@/config/church.config.types";

// Curated Google-Fonts pairings. Each option stores the three font settings.
const FONT_PRESETS = [
  {
    id: "playfair-source",
    label: "Classic Serif — Playfair Display + Source Sans",
    display: '"Playfair Display", Georgia, serif',
    body: '"Source Sans 3", system-ui, sans-serif',
    href: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&family=Source+Sans+3:wght@400;500;600;700&display=swap",
  },
  {
    id: "fraunces-inter",
    label: "Modern — Fraunces + Inter",
    display: '"Fraunces", Georgia, serif',
    body: '"Inter", system-ui, sans-serif',
    href: "https://fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap",
  },
  {
    id: "merriweather-opensans",
    label: "Traditional — Merriweather + Open Sans",
    display: '"Merriweather", Georgia, serif',
    body: '"Open Sans", system-ui, sans-serif',
    href: "https://fonts.googleapis.com/css2?family=Merriweather:wght@400;700&family=Open+Sans:wght@400;500;600;700&display=swap",
  },
  {
    id: "poppins-inter",
    label: "Clean Sans — Poppins + Inter",
    display: '"Poppins", system-ui, sans-serif',
    body: '"Inter", system-ui, sans-serif',
    href: "https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap",
  },
] as const;

// The order roles appear in the editor.
const ROLE_ORDER: RoleKey[] = ["primary", "secondary", "accent", "background", "header"];

// Which settings key each role persists to.
const ROLE_KEY: Record<RoleKey, string> = {
  primary: "theme.primary",
  secondary: "theme.secondary",
  accent: "theme.accent",
  background: "theme.background",
  header: "theme.header",
};

const pickHex = (v: string | undefined, fallback: string) => (v && isHexColor(v) ? v : fallback);

type LogoShape = "circle" | "square" | "original";

const LOGO_SHAPES: Array<{ id: LogoShape; label: string }> = [
  { id: "circle", label: "Circle (cropped)" },
  { id: "square", label: "Rounded square (cropped)" },
  { id: "original", label: "Original shape (no crop)" },
];

/**
 * Apply the derived theme tokens + fonts to the live document, so branding
 * changes show up everywhere immediately — no reload. Inline custom properties
 * on <html> override the SSR-injected `:root` style block.
 */
function applyThemeToDocument(tokens: Record<string, string>) {
  if (typeof document === "undefined") return;
  for (const [key, value] of Object.entries(tokens)) {
    document.documentElement.style.setProperty(`--${key}`, value);
  }
}

function applyFontsToDocument(display: string, body: string, href: string) {
  if (typeof document === "undefined") return;
  const id = "brand-fonts-live";
  let link = document.getElementById(id) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }
  link.href = href;
  document.documentElement.style.setProperty("--font-display", display);
  document.documentElement.style.setProperty("--font-body", body);
}

const toneLabel = (tone: "light" | "dark" | "mid") =>
  tone === "light"
    ? "Recommended: a light color"
    : tone === "dark"
      ? "Recommended: a deeper/dark color"
      : "Recommended: a saturated mid-tone";

export function BrandingCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [logoUrl, setLogoUrl] = useState("");
  const [logoShape, setLogoShape] = useState<LogoShape>("circle");
  const [roles, setRoles] = useState<ThemeRoles>(DEFAULT_THEME_ROLES);
  const [fontId, setFontId] = useState<string>("playfair-source");
  const [uploading, setUploading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Per-role debounce timers + latest pending value, so dragging the color
  // picker updates the UI instantly but only writes to the DB once you settle.
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingValues = useRef<Record<string, string>>({});

  useEffect(
    () => () => {
      Object.values(saveTimers.current).forEach(clearTimeout);
    },
    [],
  );

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", [
          "church.logo_url",
          "church.logo_shape",
          "theme.primary",
          "theme.secondary",
          "theme.accent",
          "theme.background",
          "theme.header",
          "theme.gold",
          "theme.fonts_href",
        ]);
      const map = new Map((data ?? []).map((r) => [r.key, (r.value ?? "").trim()]));
      setLogoUrl(map.get("church.logo_url") ?? "");
      const shape = map.get("church.logo_shape");
      if (shape === "square" || shape === "original") setLogoShape(shape);
      setRoles((prev) => ({
        primary: pickHex(map.get("theme.primary"), prev.primary),
        secondary: pickHex(map.get("theme.secondary"), prev.secondary),
        // Back-compat: older installs stored the CTA color under theme.gold.
        accent: pickHex(map.get("theme.accent") ?? map.get("theme.gold"), prev.accent),
        background: pickHex(map.get("theme.background"), prev.background),
        header: pickHex(map.get("theme.header"), prev.header),
      }));
      const href = map.get("theme.fonts_href") ?? "";
      const match = FONT_PRESETS.find((f) => f.href === href);
      if (match) setFontId(match.id);
      setLoaded(true);
    })();
  }, []);

  const save = async (rows: { key: string; value: string }[]) => {
    const { error } = await supabase.from("app_settings").upsert(
      rows.map((r) => ({ ...r, updated_by: user?.id })),
      { onConflict: "key" },
    );
    if (error) {
      toast.error("Could not save branding", { description: error.message });
      return false;
    }
    return true;
  };

  const persistRole = async (role: RoleKey, value: string) => {
    // Keep the legacy `theme.gold` key in sync so any old reader still works.
    const rows = [{ key: ROLE_KEY[role], value }];
    if (role === "accent") rows.push({ key: "theme.gold", value });
    if (await save(rows)) toast.success("Brand color saved");
  };

  // Fires on every drag of the color picker: update state (live preview) now,
  // but debounce the DB write so a drag doesn't trigger hundreds of saves.
  const onRole = (role: RoleKey, value: string) => {
    setRoles((prev) => ({ ...prev, [role]: value }));
    pendingValues.current[role] = value;
    if (saveTimers.current[role]) clearTimeout(saveTimers.current[role]);
    saveTimers.current[role] = setTimeout(() => {
      delete saveTimers.current[role];
      void persistRole(role, pendingValues.current[role]);
    }, 500);
  };

  // When the user closes/leaves the picker, persist the final value immediately
  // rather than waiting out the debounce.
  const flushRole = (role: RoleKey) => {
    const timer = saveTimers.current[role];
    if (!timer) return;
    clearTimeout(timer);
    delete saveTimers.current[role];
    void persistRole(role, pendingValues.current[role]);
  };

  const onFont = async (id: string) => {
    setFontId(id);
    const preset = FONT_PRESETS.find((f) => f.id === id);
    if (!preset) return;
    applyFontsToDocument(preset.display, preset.body, preset.href);
    if (
      await save([
        { key: "theme.display_font", value: preset.display },
        { key: "theme.body_font", value: preset.body },
        { key: "theme.fonts_href", value: preset.href },
      ])
    ) {
      toast.success("Fonts saved");
    }
  };

  const onLogoShape = async (shape: LogoShape) => {
    setLogoShape(shape);
    if (await save([{ key: "church.logo_shape", value: shape }])) toast.success("Logo style saved");
  };

  const onLogo = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    if (file.size > 5 * 1024 * 1024) return toast.error("Logo must be under 5MB");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const path = `logo/logo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("site-assets")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) {
        toast.error("Upload failed", { description: upErr.message });
        return;
      }
      const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
      setLogoUrl(pub.publicUrl);
      if (await save([{ key: "church.logo_url", value: pub.publicUrl }]))
        toast.success("Logo saved");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeLogo = async () => {
    setLogoUrl("");
    if (await save([{ key: "church.logo_url", value: "" }])) toast.success("Logo removed");
  };

  const t = useMemo(() => deriveTheme(roles), [roles]);
  const warnings = useMemo(() => themeWarnings(roles), [roles]);

  // Apply the derived tokens live — the admin UI (and any open public tab in
  // this window) re-themes as you drag, no reload needed.
  useEffect(() => {
    if (loaded) applyThemeToDocument(t);
  }, [loaded, t]);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Branding</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Your logo, brand colors, and fonts. Pick five colors and the rest of the palette (text,
        hover, borders, gradients) is generated for you with safe contrast. Changes apply live
        across the whole site and member portal.
      </p>

      {!loaded ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {/* Logo */}
          <div>
            <Label>Logo</Label>
            <div className="mt-2 flex items-center gap-4">
              <div
                className={`flex h-16 items-center justify-center overflow-hidden border border-border bg-background ${
                  logoShape === "circle"
                    ? "w-16 rounded-full"
                    : logoShape === "square"
                      ? "w-16 rounded-lg"
                      : "min-w-16 max-w-40 rounded-md px-1"
                }`}
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Logo preview"
                    className={
                      logoShape === "original"
                        ? "h-full w-auto object-contain"
                        : "h-full w-full object-cover"
                    }
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">None</span>
                )}
              </div>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onLogo(f);
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => inputRef.current?.click()}
                disabled={readOnly || uploading}
              >
                {uploading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                {logoUrl ? "Replace" : "Upload logo"}
              </Button>
              {logoUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void removeLogo()}
                  disabled={readOnly}
                  aria-label="Remove logo"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Leave empty to show your initials in a colored circle.
            </p>
            {logoUrl && (
              <div className="mt-3">
                <Label htmlFor="logo-shape">Logo style</Label>
                <Select
                  value={logoShape}
                  onValueChange={(v) => void onLogoShape(v as LogoShape)}
                  disabled={readOnly}
                >
                  <SelectTrigger id="logo-shape" className="mt-2 max-w-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOGO_SHAPES.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  “Original shape” keeps wide or rectangular logos uncropped in the site header.
                </p>
              </div>
            )}
          </div>

          {/* Brand colors */}
          <div>
            <Label className="text-base">Brand colors</Label>
            <div className="mt-3 grid gap-5 sm:grid-cols-2">
              {ROLE_ORDER.map((role) => {
                const meta = ROLE_META[role];
                const value = roles[role];
                return (
                  <div key={role}>
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`role-${role}`}>{meta.label}</Label>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {isHexColor(value) ? (isLight(value) ? "light" : "dark") : ""}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <input
                        id={`role-${role}`}
                        type="color"
                        value={value}
                        onChange={(e) => onRole(role, e.target.value)}
                        onBlur={() => flushRole(role)}
                        disabled={readOnly}
                        className="h-10 w-16 cursor-pointer rounded border border-border bg-transparent"
                      />
                      <span className="font-mono text-sm text-muted-foreground">{value}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {meta.help} <span className="opacity-70">{toneLabel(meta.tone)}.</span>
                    </p>
                  </div>
                );
              })}
            </div>

            {warnings.length > 0 && (
              <div className="mt-4 flex gap-2 rounded-lg border border-gold/40 bg-gold/10 p-3 text-xs text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <ul className="space-y-1">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Live preview — uses the derived tokens directly so it matches the site. */}
            <div className="mt-5">
              <div className="text-xs font-medium text-muted-foreground">Preview</div>
              <div
                className="mt-2 overflow-hidden rounded-xl border"
                style={{ borderColor: t.border, background: t.background, color: t.foreground }}
              >
                <div
                  className="flex items-center justify-between px-4 py-3"
                  style={{ background: t.sidebar, color: t["sidebar-foreground"] }}
                >
                  <span className="text-sm font-semibold">Header &amp; footer</span>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-semibold"
                    style={{ background: t.gold, color: t["gold-foreground"] }}
                  >
                    Call to action
                  </span>
                </div>
                <div className="space-y-3 p-4">
                  <div
                    className="rounded-lg p-4"
                    style={{ background: t.secondary, color: t["secondary-foreground"] }}
                  >
                    <div className="text-sm font-semibold">Section surface</div>
                    <p className="text-xs opacity-80">
                      Body text on a secondary surface stays readable automatically.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-md px-3 py-1.5 text-sm font-medium"
                      style={{ background: t.primary, color: t["primary-foreground"] }}
                    >
                      Primary button
                    </span>
                    <span
                      className="rounded-md px-3 py-1.5 text-sm font-medium"
                      style={{ background: t.gold, color: t["gold-foreground"] }}
                    >
                      Accent button
                    </span>
                    <span
                      className="rounded-md border px-3 py-1.5 text-sm"
                      style={{ borderColor: t.border, color: t.foreground }}
                    >
                      Outline
                    </span>
                    <a className="text-sm underline" style={{ color: t.primary }}>
                      A themed link
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Fonts */}
          <div>
            <Label htmlFor="brand-fonts">Font pairing</Label>
            <Select value={fontId} onValueChange={(v) => void onFont(v)} disabled={readOnly}>
              <SelectTrigger id="brand-fonts" className="mt-2 max-w-md">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FONT_PRESETS.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}
