import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Loader2, Upload, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import sanctuary from "@/assets/sanctuary-hero.jpg";
import { DEFAULT_HERO_SENTINEL, HERO_KEYS, parseImages, type HeroImage } from "@/lib/hero-images";
import {
  MIN_HERO_INTERVAL_SECONDS,
  SITE_CONTENT_KEYS,
  resolveHeroIntervalMs,
} from "@/lib/site-content";

function resolveSrc(url: string): string {
  return url === DEFAULT_HERO_SENTINEL ? sanctuary : url;
}

export function HeroImageCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [images, setImages] = useState<HeroImage[]>([]);
  const [intervalSeconds, setIntervalSeconds] = useState<number>(60);
  const [uploading, setUploading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load
  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key,value")
        .in("key", [
          HERO_KEYS.images,
          HERO_KEYS.count,
          HERO_KEYS.period,
          HERO_KEYS.legacy,
          SITE_CONTENT_KEYS.heroIntervalSeconds,
        ]);
      const map = new Map((data ?? []).map((r) => [r.key, r.value]));
      let imgs = parseImages(map.get(HERO_KEYS.images));
      if (imgs.length === 0) {
        const legacy = map.get(HERO_KEYS.legacy);
        imgs = [{ url: DEFAULT_HERO_SENTINEL, enabled: true }];
        if (legacy) imgs.push({ url: legacy, enabled: true });
      } else if (!imgs.some((i) => i.url === DEFAULT_HERO_SENTINEL)) {
        // Always surface the default tile so admins can re-enable it.
        imgs = [{ url: DEFAULT_HERO_SENTINEL, enabled: false }, ...imgs];
      }
      setImages(imgs);
      // Seconds-based cadence, falling back to the legacy count/period pair.
      setIntervalSeconds(Math.round(resolveHeroIntervalMs(Object.fromEntries(map)) / 1000));
      setLoaded(true);
    })();
  }, []);

  const enabledCount = useMemo(() => images.filter((i) => i.enabled).length, [images]);

  const persist = async (next: { images?: HeroImage[]; intervalSeconds?: number }) => {
    const rows: Array<{ key: string; value: string; updated_by: string | undefined }> = [];
    if (next.images) {
      rows.push({
        key: HERO_KEYS.images,
        value: JSON.stringify(next.images),
        updated_by: user?.id,
      });
    }
    if (next.intervalSeconds !== undefined) {
      rows.push({
        key: SITE_CONTENT_KEYS.heroIntervalSeconds,
        value: String(next.intervalSeconds),
        updated_by: user?.id,
      });
    }
    if (rows.length === 0) return;
    const { error } = await supabase.from("app_settings").upsert(rows);
    if (error) {
      toast.error("Could not save", { description: error.message });
    }
  };

  const updateImages = (next: HeroImage[]) => {
    setImages(next);
    void persist({ images: next });
  };

  const handleFiles = async (files: FileList) => {
    const valid: File[] = [];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/")) {
        toast.error(`Skipped ${f.name}: not an image`);
        continue;
      }
      if (f.size > 10 * 1024 * 1024) {
        toast.error(`Skipped ${f.name}: over 10MB`);
        continue;
      }
      valid.push(f);
    }
    if (valid.length === 0) return;
    setUploading(true);
    try {
      const newOnes: HeroImage[] = [];
      for (const file of valid) {
        const ext = file.name.split(".").pop() || "jpg";
        const path = `hero/hero-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("site-assets")
          .upload(path, file, { upsert: true, contentType: file.type });
        if (upErr) {
          toast.error(`Upload failed: ${file.name}`, { description: upErr.message });
          continue;
        }
        const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
        newOnes.push({ url: pub.publicUrl, enabled: true });
      }
      if (newOnes.length > 0) {
        updateImages([...images, ...newOnes]);
        toast.success(`Added ${newOnes.length} image${newOnes.length === 1 ? "" : "s"}`);
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const toggleEnabled = (idx: number) => {
    const img = images[idx];
    if (img.enabled && enabledCount <= 1) {
      toast.error("At least one image must stay in rotation");
      return;
    }
    const next = images.map((i, k) => (k === idx ? { ...i, enabled: !i.enabled } : i));
    updateImages(next);
  };

  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= images.length) return;
    const next = images.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    updateImages(next);
  };

  const remove = async (idx: number) => {
    const img = images[idx];
    if (img.url === DEFAULT_HERO_SENTINEL) return;
    if (img.enabled && enabledCount <= 1) {
      toast.error("At least one image must stay in rotation");
      return;
    }
    // Best-effort: remove storage object if it lives in the site-assets bucket.
    try {
      const marker = "/site-assets/";
      const i = img.url.indexOf(marker);
      if (i >= 0) {
        const path = img.url.slice(i + marker.length).split("?")[0];
        await supabase.storage.from("site-assets").remove([path]);
      }
    } catch {
      // ignore
    }
    updateImages(images.filter((_, k) => k !== idx));
  };

  const onIntervalChange = (v: string) => {
    const n = Math.max(MIN_HERO_INTERVAL_SECONDS, Math.floor(Number(v) || 0));
    setIntervalSeconds(n);
    void persist({ intervalSeconds: n });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Homepage hero images</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Upload one or more wide, high-resolution photos (1920×1280 or larger). Images marked “In
        rotation” are shown on the homepage hero in the order below.
      </p>

      {!loaded ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((img, idx) => {
              const isDefault = img.url === DEFAULT_HERO_SENTINEL;
              return (
                <div
                  key={`${img.url}-${idx}`}
                  className="overflow-hidden rounded-lg border border-border bg-background"
                >
                  <div className="relative aspect-[16/9] w-full bg-muted">
                    <img
                      src={resolveSrc(img.url)}
                      alt={isDefault ? "Default hero" : "Hero option"}
                      className={`h-full w-full object-cover transition ${img.enabled ? "" : "opacity-40 grayscale"}`}
                    />
                    {isDefault && (
                      <span className="absolute left-2 top-2 rounded bg-background/90 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                        Default
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 p-3">
                    <label className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={img.enabled}
                        onCheckedChange={() => toggleEnabled(idx)}
                        disabled={readOnly}
                      />
                      <span className="text-muted-foreground">In rotation</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => move(idx, -1)}
                        disabled={readOnly || idx === 0}
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => move(idx, 1)}
                        disabled={readOnly || idx === images.length - 1}
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      {!isDefault && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => void remove(idx)}
                          disabled={readOnly}
                          aria-label="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const fs = e.target.files;
                if (fs && fs.length) void handleFiles(fs);
              }}
            />
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={readOnly || uploading}
            >
              {uploading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Add images
            </Button>
            {enabledCount === 0 && (
              <span className="text-xs text-destructive">
                No images in rotation — homepage will fall back to the default.
              </span>
            )}
          </div>

          <div className="mt-6 rounded-lg border border-border bg-background/50 p-4">
            <div className="text-sm font-medium text-primary">Rotation cadence</div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Show each image for</span>
              <Input
                type="number"
                min={MIN_HERO_INTERVAL_SECONDS}
                value={intervalSeconds}
                onChange={(e) => onIntervalChange(e.target.value)}
                disabled={readOnly}
                className="w-24"
              />
              <span className="text-muted-foreground">seconds</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Minimum {MIN_HERO_INTERVAL_SECONDS} seconds — fast flashing hurts readability (and
              some visitors).
            </p>
          </div>
        </>
      )}
    </div>
  );
}
