import { useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Upload, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ALL_SEO_KEYS, SEO_OG_IMAGE_KEY, SEO_SECTION } from "@/lib/church-fields";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";

interface Props {
  values: Record<string, string>;
  onSaved: (next: Record<string, string>) => void;
  readOnly?: boolean;
}

/**
 * Admin → Settings: search-result + social-share appearance. The share image
 * is a proper upload (to the public `site-assets` bucket) rather than a
 * paste-a-URL field.
 */
export function SeoCard({ values, onSaved, readOnly }: Props) {
  const { user } = useAuth();
  const [local, setLocal] = useState<Record<string, string>>(() =>
    Object.fromEntries(ALL_SEO_KEYS.map((k) => [k, values[k] ?? ""])),
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const dirty = useMemo(
    () => ALL_SEO_KEYS.some((k) => (local[k] ?? "") !== (values[k] ?? "")),
    [local, values],
  );
  useUnsavedChangesWarning(dirty);

  const set = (k: string, v: string) => setLocal((p) => ({ ...p, [k]: v }));
  const ogImage = local[SEO_OG_IMAGE_KEY] ?? "";

  async function persist(next: Record<string, string>) {
    if (!user) return false;
    const rows = ALL_SEO_KEYS.map((k) => ({
      key: k,
      value: next[k] ?? "",
      updated_by: user.id,
    }));
    const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
    if (error) {
      toast.error("Could not save SEO settings", { description: error.message });
      return false;
    }
    const merged = { ...values };
    for (const k of ALL_SEO_KEYS) merged[k] = next[k] ?? "";
    onSaved(merged);
    return true;
  }

  async function save() {
    if (readOnly) return;
    setSaving(true);
    if (await persist(local)) toast.success("SEO settings saved");
    setSaving(false);
  }

  async function onUpload(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    if (file.size > 5 * 1024 * 1024) return toast.error("Image must be under 5MB");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const path = `og/og-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("site-assets")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) {
        toast.error("Upload failed", { description: upErr.message });
        return;
      }
      const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
      const next = { ...local, [SEO_OG_IMAGE_KEY]: pub.publicUrl };
      setLocal(next);
      if (await persist(next)) toast.success("Share image saved");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function removeImage() {
    const next = { ...local, [SEO_OG_IMAGE_KEY]: "" };
    setLocal(next);
    if (await persist(next)) toast.success("Share image removed");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">{SEO_SECTION.title}</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">{SEO_SECTION.description}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {SEO_SECTION.fields.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={f.key}>{f.label}</Label>
            {f.type === "textarea" ? (
              <Textarea
                id={f.key}
                rows={3}
                value={local[f.key] ?? ""}
                onChange={(e) => set(f.key, e.target.value)}
                disabled={readOnly}
                placeholder={f.placeholder}
              />
            ) : (
              <Input
                id={f.key}
                value={local[f.key] ?? ""}
                onChange={(e) => set(f.key, e.target.value)}
                disabled={readOnly}
                placeholder={f.placeholder}
                autoComplete="off"
              />
            )}
          </div>
        ))}

        <div className="space-y-1.5">
          <Label>Social share image (1200×630 works best)</Label>
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-28 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
              {ogImage ? (
                <img src={ogImage} alt="Share preview" className="h-full w-full object-cover" />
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
                if (f) void onUpload(f);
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
              {ogImage ? "Replace" : "Upload image"}
            </Button>
            {ogImage && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void removeImage()}
                disabled={readOnly}
                aria-label="Remove share image"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Shown when your site is shared on Facebook, Messenger, iMessage, and elsewhere.
          </p>
        </div>

        {!readOnly && (
          <div className="flex items-center justify-end gap-3 pt-2">
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
