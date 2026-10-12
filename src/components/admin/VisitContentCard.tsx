import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, ArrowUp, ArrowDown, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import {
  DEFAULT_VISIT_FAQ,
  SITE_CONTENT_KEYS,
  resolveSiteContent,
  type FaqItem,
  type VisitParking,
} from "@/lib/site-content";

/**
 * Admin → Settings → Pages: the Plan Your Visit page's editable content — the
 * first-visit FAQ (which also feeds the page's search-engine FAQ markup) and
 * the optional Parking & Entrances block with your own map and directions.
 * The parking block stays hidden on the public page until you add something.
 */
export function VisitContentCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [faq, setFaq] = useState<FaqItem[]>(DEFAULT_VISIT_FAQ);
  const [parking, setParking] = useState<VisitParking>({ imageUrl: "", items: [] });
  const [snapshot, setSnapshot] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const state = useMemo(() => JSON.stringify({ faq, parking }), [faq, parking]);
  const dirty = loaded && state !== snapshot;
  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", [SITE_CONTENT_KEYS.visitFaq, SITE_CONTENT_KEYS.visitParking]);
      const raw = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
      const content = resolveSiteContent(raw);
      setFaq(content.visitFaq);
      setParking(content.visitParking);
      setSnapshot(JSON.stringify({ faq: content.visitFaq, parking: content.visitParking }));
      setLoaded(true);
    })();
  }, []);

  const setQa = (i: number, patch: Partial<FaqItem>) =>
    setFaq((p) => p.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const moveQa = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= faq.length) return;
    const next = faq.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setFaq(next);
  };
  const setParkingItem = (i: number, patch: Partial<{ title: string; body: string }>) =>
    setParking((p) => ({
      ...p,
      items: p.items.map((item, k) => (k === i ? { ...item, ...patch } : item)),
    }));

  async function persist(next: { faq: FaqItem[]; parking: VisitParking }) {
    const { error } = await supabase.from("app_settings").upsert(
      [
        {
          key: SITE_CONTENT_KEYS.visitFaq,
          value: JSON.stringify(next.faq),
          updated_by: user?.id,
        },
        {
          key: SITE_CONTENT_KEYS.visitParking,
          value: JSON.stringify(next.parking),
          updated_by: user?.id,
        },
      ],
      { onConflict: "key" },
    );
    if (error) {
      toast.error("Could not save", { description: error.message });
      return false;
    }
    setSnapshot(JSON.stringify(next));
    return true;
  }

  async function save() {
    if (readOnly) return;
    setSaving(true);
    const keptFaq = faq.filter((q) => q.question.trim() && q.answer.trim());
    const keptParking = {
      ...parking,
      items: parking.items.filter((i) => i.title.trim() || i.body.trim()),
    };
    if (await persist({ faq: keptFaq, parking: keptParking })) {
      setFaq(keptFaq);
      setParking(keptParking);
      toast.success("Visit page saved");
    }
    setSaving(false);
  }

  async function onUploadMap(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    if (file.size > 10 * 1024 * 1024) return toast.error("Image must be under 10MB");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `visit/map-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("site-assets")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) {
        toast.error("Upload failed", { description: upErr.message });
        return;
      }
      const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
      setParking((p) => ({ ...p, imageUrl: pub.publicUrl }));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  if (!loaded) {
    return (
      <div className="flex justify-center rounded-xl border border-border bg-card p-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">Plan Your Visit page</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          First-visit questions and your parking &amp; entrance directions. The FAQ also feeds the
          structured data search engines read, so keep answers accurate.
        </p>
      </CardHeader>
      <CardContent className="space-y-8">
        {/* FAQ */}
        <div>
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg text-primary">First-visit questions</h3>
            {!readOnly && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFaq((p) => [...p, { question: "", answer: "" }])}
              >
                <Plus className="mr-1 h-4 w-4" /> Add question
              </Button>
            )}
          </div>
          <div className="mt-4 space-y-3">
            {faq.map((q, i) => (
              <div key={i} className="rounded-lg border border-border p-3">
                <div className="flex items-start gap-2">
                  <div className="flex-1 space-y-2">
                    <Input
                      aria-label={`Question ${i + 1}`}
                      value={q.question}
                      disabled={readOnly}
                      onChange={(e) => setQa(i, { question: e.target.value })}
                      placeholder="Question"
                    />
                    <Textarea
                      aria-label={`Answer ${i + 1}`}
                      rows={2}
                      value={q.answer}
                      disabled={readOnly}
                      onChange={(e) => setQa(i, { answer: e.target.value })}
                      placeholder="Answer"
                    />
                  </div>
                  <div className="flex flex-col">
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={readOnly || i === 0}
                      onClick={() => moveQa(i, -1)}
                      aria-label="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={readOnly || i === faq.length - 1}
                      onClick={() => moveQa(i, 1)}
                      aria-label="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={readOnly}
                      onClick={() => setFaq((p) => p.filter((_, k) => k !== i))}
                      aria-label="Remove question"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Parking & entrances */}
        <div>
          <h3 className="font-display text-lg text-primary">Parking &amp; entrances</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Optional. Add your own map image and directions (parking lots, accessible entrances,
            where to go first). Until you add something here, this block doesn't appear on the
            public page.
          </p>

          <div className="mt-4 flex items-center gap-4">
            <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
              {parking.imageUrl ? (
                <img
                  src={parking.imageUrl}
                  alt="Parking map preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xs text-muted-foreground">No map</span>
              )}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onUploadMap(f);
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
              {parking.imageUrl ? "Replace map" : "Upload map image"}
            </Button>
            {parking.imageUrl && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={readOnly}
                onClick={() => setParking((p) => ({ ...p, imageUrl: "" }))}
                aria-label="Remove map image"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="mt-4 space-y-3">
            {parking.items.map((item, i) => (
              <div key={i} className="flex items-start gap-2 rounded-lg border border-border p-3">
                <div className="flex-1 space-y-2">
                  <Input
                    aria-label={`Direction ${i + 1} title`}
                    value={item.title}
                    disabled={readOnly}
                    onChange={(e) => setParkingItem(i, { title: e.target.value })}
                    placeholder="Title (e.g. Accessible entrance)"
                  />
                  <Textarea
                    aria-label={`Direction ${i + 1} text`}
                    rows={2}
                    value={item.body}
                    disabled={readOnly}
                    onChange={(e) => setParkingItem(i, { body: e.target.value })}
                    placeholder="Directions"
                  />
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={readOnly}
                  onClick={() =>
                    setParking((p) => ({ ...p, items: p.items.filter((_, k) => k !== i) }))
                  }
                  aria-label="Remove direction"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
            {!readOnly && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setParking((p) => ({ ...p, items: [...p.items, { title: "", body: "" }] }))
                }
              >
                <Plus className="mr-1 h-4 w-4" /> Add direction
              </Button>
            )}
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
            <Button onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
