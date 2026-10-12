import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import {
  PAGE_HERO_DEFAULTS,
  PAGE_HERO_LABELS,
  SITE_CONTENT_KEYS,
  resolveSiteContent,
  type PageHeroCopy,
} from "@/lib/site-content";

type Overrides = Record<string, Partial<PageHeroCopy>>;

const PAGE_KEYS = Object.keys(PAGE_HERO_LABELS);

/**
 * Admin → Settings → Pages: the banner heading of every public page (eyebrow
 * label, title, subtitle). Blank fields fall back to the placeholder default,
 * so a church only overrides what it wants to change.
 */
export function PageHeadingsCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<string>(PAGE_KEYS[0]);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [snapshot, setSnapshot] = useState("{}");

  const state = useMemo(() => JSON.stringify(overrides), [overrides]);
  const dirty = loaded && state !== snapshot;
  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .eq("key", SITE_CONTENT_KEYS.pageHeroes)
        .maybeSingle();
      const content = resolveSiteContent({
        [SITE_CONTENT_KEYS.pageHeroes]: data?.value ?? "",
      });
      setOverrides(content.pageHeroes);
      setSnapshot(JSON.stringify(content.pageHeroes));
      setLoaded(true);
    })();
  }, []);

  const set = (page: string, field: keyof PageHeroCopy, value: string) =>
    setOverrides((p) => ({ ...p, [page]: { ...p[page], [field]: value } }));

  async function save() {
    if (readOnly) return;
    setSaving(true);
    // Drop blank fields/pages so blanks keep falling back to defaults.
    const cleaned: Overrides = {};
    for (const [page, entry] of Object.entries(overrides)) {
      const kept: Partial<PageHeroCopy> = {};
      for (const field of ["eyebrow", "title", "subtitle"] as const) {
        const v = (entry[field] ?? "").trim();
        if (v) kept[field] = v;
      }
      if (Object.keys(kept).length > 0) cleaned[page] = kept;
    }
    const { error } = await supabase.from("app_settings").upsert(
      {
        key: SITE_CONTENT_KEYS.pageHeroes,
        value: JSON.stringify(cleaned),
        updated_by: user?.id,
      },
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      toast.error("Could not save", { description: error.message });
      return;
    }
    setOverrides(cleaned);
    setSnapshot(JSON.stringify(cleaned));
    toast.success("Page headings saved");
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
        <CardTitle className="font-display text-xl text-primary">Page headings</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          The banner at the top of each public page. Leave a field blank to keep the default shown
          as its placeholder. Tip: {"{{church.name}}"}, {"{{church.shortName}}"}, and{" "}
          {"{{church.location}}"} are replaced with your church's details automatically.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {PAGE_KEYS.map((page) => {
            const overridden = Object.keys(overrides[page] ?? {}).length > 0;
            return (
              <button
                key={page}
                type="button"
                onClick={() => setOpen(page)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  open === page
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-primary"
                }`}
              >
                {PAGE_HERO_LABELS[page]}
                {overridden && <span className="ml-1 text-gold">•</span>}
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-border p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`ph-${open}-eyebrow`}>Small label (eyebrow)</Label>
              <Input
                id={`ph-${open}-eyebrow`}
                value={overrides[open]?.eyebrow ?? ""}
                disabled={readOnly}
                onChange={(e) => set(open, "eyebrow", e.target.value)}
                placeholder={PAGE_HERO_DEFAULTS[open]?.eyebrow}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ph-${open}-title`}>Title</Label>
              <Input
                id={`ph-${open}-title`}
                value={overrides[open]?.title ?? ""}
                disabled={readOnly}
                onChange={(e) => set(open, "title", e.target.value)}
                placeholder={PAGE_HERO_DEFAULTS[open]?.title}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor={`ph-${open}-subtitle`}>Subtitle</Label>
              <Textarea
                id={`ph-${open}-subtitle`}
                rows={2}
                value={overrides[open]?.subtitle ?? ""}
                disabled={readOnly}
                onChange={(e) => set(open, "subtitle", e.target.value)}
                placeholder={PAGE_HERO_DEFAULTS[open]?.subtitle}
              />
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center justify-end gap-3 pt-2">
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
            <Button onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save page headings"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
