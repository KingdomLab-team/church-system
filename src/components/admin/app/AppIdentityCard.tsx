import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Upload, Trash2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpTip } from "@/components/admin/HelpTip";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isHexColor, readableOn } from "@/lib/theme";
import { FALLBACK_ICON_PATHS, SHORT_NAME_MAX } from "@/lib/app-settings";
import {
  buildIconVariants,
  loadImageFromFile,
  validateIconFile,
  validateIconImage,
} from "@/lib/app-icons";

const KEYS = [
  "app.name",
  "app.short_name",
  "app.description",
  "app.theme_color",
  "app.icon_192",
  "app.icon_512",
  "app.icon_maskable_512",
  "app.icon_apple_180",
] as const;

/**
 * Admin → App → Identity & icon. Name, short name, description, theme color
 * and the icon upload (resized in the browser into the four sizes the
 * platforms need), with a live home-screen + install-screen preview.
 */
export function AppIdentityCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const church = useChurchSettings();
  const [values, setValues] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", KEYS as unknown as string[]);
      const map: Record<string, string> = {};
      for (const r of data ?? []) map[r.key] = (r.value ?? "").trim();
      setValues(map);
      setLoaded(true);
    })();
  }, []);

  const save = async (rows: { key: string; value: string }[]) => {
    const { error } = await supabase.from("app_settings").upsert(
      rows.map((r) => ({ ...r, updated_by: user?.id })),
      { onConflict: "key" },
    );
    if (error) {
      toast.error("Could not save", { description: error.message });
      return false;
    }
    return true;
  };

  const set = (k: string, v: string) => setValues((p) => ({ ...p, [k]: v }));

  async function saveIdentity() {
    setSaving(true);
    const ok = await save([
      { key: "app.name", value: values["app.name"] ?? "" },
      { key: "app.short_name", value: (values["app.short_name"] ?? "").slice(0, SHORT_NAME_MAX) },
      { key: "app.description", value: values["app.description"] ?? "" },
      {
        key: "app.theme_color",
        value: isHexColor(values["app.theme_color"] ?? "") ? values["app.theme_color"] : "",
      },
    ]);
    setSaving(false);
    if (ok)
      toast.success("App identity saved", {
        description: "Installed apps pick it up on next launch.",
      });
  }

  // Effective values (setting → resolved default) for the preview.
  const name = values["app.name"] || church.app.name;
  const shortName = values["app.short_name"] || church.app.shortName;
  const description = values["app.description"] || church.app.description;
  const themeColor = isHexColor(values["app.theme_color"] ?? "")
    ? values["app.theme_color"]
    : church.app.themeColor;
  const icon = values["app.icon_192"] || FALLBACK_ICON_PATHS.icon192;
  const hasCustomIcon = Boolean(values["app.icon_192"] && values["app.icon_512"]);
  const themeFg = useMemo(() => readableOn(themeColor), [themeColor]);

  async function onIcon(file: File) {
    const fileProblem = validateIconFile(file);
    if (fileProblem) return toast.error(fileProblem);
    setUploading(true);
    try {
      const img = await loadImageFromFile(file);
      const imgProblem = validateIconImage(img);
      if (imgProblem) {
        toast.error(imgProblem);
        return;
      }
      const variants = await buildIconVariants(img, { padColor: themeColor });
      const stamp = Date.now();
      const uploads: Array<[string, Blob, string]> = [
        ["app.icon_192", variants.icon192, `app-icons/icon-192-${stamp}.png`],
        ["app.icon_512", variants.icon512, `app-icons/icon-512-${stamp}.png`],
        ["app.icon_maskable_512", variants.maskable512, `app-icons/icon-maskable-512-${stamp}.png`],
        ["app.icon_apple_180", variants.apple180, `app-icons/icon-apple-180-${stamp}.png`],
      ];
      const rows: { key: string; value: string }[] = [];
      for (const [key, blob, path] of uploads) {
        const { error } = await supabase.storage
          .from("site-assets")
          .upload(path, blob, { upsert: true, contentType: "image/png" });
        if (error) {
          toast.error("Upload failed", { description: error.message });
          return;
        }
        const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
        rows.push({ key, value: pub.publicUrl });
      }
      if (await save(rows)) {
        for (const r of rows) set(r.key, r.value);
        toast.success("App icon saved");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not process the image");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function removeIcon() {
    const rows = [
      "app.icon_192",
      "app.icon_512",
      "app.icon_maskable_512",
      "app.icon_apple_180",
    ].map((key) => ({ key, value: "" }));
    if (await save(rows)) {
      for (const r of rows) set(r.key, "");
      toast.success("Icon removed", { description: "The built-in initials icon is back." });
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary">
        <Smartphone className="h-5 w-5 text-gold" /> App identity &amp; icon
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        What people see on their home screen and on the install screen. Leave a field blank to use
        your church name, tagline, and brand color.
      </p>

      {!loaded ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_280px]">
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="app-name">App name</Label>
                <Input
                  id="app-name"
                  value={values["app.name"] ?? ""}
                  placeholder={church.app.name}
                  maxLength={60}
                  disabled={readOnly}
                  onChange={(e) => set("app.name", e.target.value)}
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="app-short-name">Home-screen label</Label>
                  <HelpTip label="About the home-screen label">
                    The short name printed under the icon once someone adds the app to their phone.
                    Phones only show about 12 characters before cutting it off, so &ldquo;Grace
                    Church&rdquo; fits where &ldquo;Grace Community Church&rdquo; would not.
                  </HelpTip>
                </div>
                <Input
                  id="app-short-name"
                  value={values["app.short_name"] ?? ""}
                  placeholder={church.app.shortName}
                  maxLength={SHORT_NAME_MAX}
                  disabled={readOnly}
                  onChange={(e) => set("app.short_name", e.target.value)}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Up to {SHORT_NAME_MAX} characters so it doesn&apos;t get cut off under the icon.
                </p>
              </div>
            </div>
            <div>
              <Label htmlFor="app-description">One-line description</Label>
              <Textarea
                id="app-description"
                rows={2}
                value={values["app.description"] ?? ""}
                placeholder={church.app.description}
                maxLength={160}
                disabled={readOnly}
                onChange={(e) => set("app.description", e.target.value)}
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="app-theme-color">Theme color</Label>
                <HelpTip label="About the theme color">
                  Tints the phone&apos;s own interface while the app is open: the status bar at the
                  top and the task switcher card. It does not change any colors inside the app
                  itself, which come from Settings &rarr; Branding. Usually your primary brand
                  color.
                </HelpTip>
              </div>
              <div className="mt-1 flex items-center gap-3">
                <input
                  id="app-theme-color"
                  type="color"
                  value={themeColor}
                  disabled={readOnly}
                  onChange={(e) => set("app.theme_color", e.target.value)}
                  className="h-10 w-16 cursor-pointer rounded border border-border bg-transparent"
                />
                <span className="font-mono text-sm text-muted-foreground">{themeColor}</span>
                {values["app.theme_color"] && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={readOnly}
                    onClick={() => set("app.theme_color", "")}
                  >
                    Use brand color
                  </Button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Colors the phone&apos;s status bar and the splash screen while the app opens.
              </p>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <Label>Icon</Label>
                <HelpTip label="About the app icon">
                  The picture on someone&apos;s home screen. Upload a square image at least
                  512&times;512; anything smaller looks blurry on modern phones. Keep the important
                  part near the middle, because Android crops icons into circles and squircles.
                  Plain logos work far better than photos at this size.
                </HelpTip>
              </div>
              <div className="mt-2 flex items-center gap-4">
                <img
                  src={icon}
                  alt="App icon preview"
                  className="h-16 w-16 rounded-2xl border border-border bg-background object-cover"
                />
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onIcon(f);
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={readOnly || uploading}
                  onClick={() => inputRef.current?.click()}
                >
                  {uploading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" />
                  )}
                  {hasCustomIcon ? "Replace icon" : "Upload icon"}
                </Button>
                {hasCustomIcon && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove icon"
                    disabled={readOnly}
                    onClick={() => void removeIcon()}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                One square PNG or JPG, at least 512×512, with the artwork filling the image. We make
                the 192, 512, maskable, and Apple sizes for you. Until you upload one, the icon is
                your initials on your theme color.
              </p>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => void saveIdentity()} disabled={readOnly || saving}>
                {saving ? "Saving…" : "Save identity"}
              </Button>
            </div>
          </div>

          {/* Live preview */}
          <div>
            <div className="text-xs font-medium text-muted-foreground">Preview</div>
            <div className="mt-2 space-y-4">
              <div className="rounded-3xl border border-border bg-muted/40 p-4">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Home screen
                </div>
                <div className="mt-3 grid grid-cols-4 gap-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex flex-col items-center gap-1">
                      <div className="h-12 w-12 rounded-2xl bg-border/70" />
                      <div className="h-2 w-8 rounded bg-border/70" />
                    </div>
                  ))}
                  <div className="flex flex-col items-center gap-1">
                    <img
                      src={icon}
                      alt=""
                      className="h-12 w-12 rounded-2xl border border-border object-cover"
                    />
                    <div className="max-w-full truncate text-[10px] text-foreground">
                      {shortName}
                    </div>
                  </div>
                </div>
              </div>
              <div
                className="overflow-hidden rounded-3xl border border-border"
                style={{ background: themeColor, color: themeFg }}
              >
                <div className="px-4 pt-3 text-[10px] uppercase tracking-wider opacity-80">
                  Install screen
                </div>
                <div className="flex items-center gap-3 p-4">
                  <img
                    src={icon}
                    alt=""
                    className="h-14 w-14 rounded-2xl border border-white/20 object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-base">{name}</div>
                    <div className="line-clamp-2 text-xs opacity-85">{description}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
