import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import { MARKDOWN_LITE_HINT } from "@/components/site/MarkdownLite";
import {
  DEFAULT_ABOUT_BELIEFS,
  DEFAULT_ABOUT_MISSION,
  SITE_CONTENT_KEYS,
  resolveSiteContent,
  type TitleBody,
} from "@/lib/site-content";

/**
 * Admin → Settings → About Page: the mission statement and the "What We
 * Believe" cards — the church's own words, with generic defaults until edited.
 * Clearing everything hides the matching section on the public page.
 */
export function AboutContentCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mission, setMission] = useState<TitleBody>(DEFAULT_ABOUT_MISSION);
  const [beliefs, setBeliefs] = useState<TitleBody[]>(DEFAULT_ABOUT_BELIEFS);
  const [snapshot, setSnapshot] = useState("");

  const state = useMemo(() => JSON.stringify({ mission, beliefs }), [mission, beliefs]);
  const dirty = loaded && state !== snapshot;
  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", [SITE_CONTENT_KEYS.aboutMission, SITE_CONTENT_KEYS.aboutBeliefs]);
      const raw = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
      const content = resolveSiteContent(raw);
      setMission(content.aboutMission);
      setBeliefs(content.aboutBeliefs);
      setSnapshot(JSON.stringify({ mission: content.aboutMission, beliefs: content.aboutBeliefs }));
      setLoaded(true);
    })();
  }, []);

  const setBelief = (i: number, patch: Partial<TitleBody>) =>
    setBeliefs((p) => p.map((b, k) => (k === i ? { ...b, ...patch } : b)));

  const moveBelief = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= beliefs.length) return;
    const next = beliefs.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setBeliefs(next);
  };

  async function save() {
    if (readOnly) return;
    setSaving(true);
    const kept = beliefs.filter((b) => b.title.trim() || b.body.trim());
    const { error } = await supabase.from("app_settings").upsert(
      [
        {
          key: SITE_CONTENT_KEYS.aboutMission,
          value: JSON.stringify(mission),
          updated_by: user?.id,
        },
        {
          key: SITE_CONTENT_KEYS.aboutBeliefs,
          value: JSON.stringify(kept),
          updated_by: user?.id,
        },
      ],
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      toast.error("Could not save", { description: error.message });
      return;
    }
    setBeliefs(kept);
    setSnapshot(JSON.stringify({ mission, beliefs: kept }));
    toast.success("About content saved");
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
        <CardTitle className="font-display text-xl text-primary">
          Mission &amp; What We Believe
        </CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Your mission statement and beliefs, in your own words and tradition. Leave the mission
          blank to hide it; remove every belief card to hide that section.
        </p>
      </CardHeader>
      <CardContent className="space-y-8">
        <div className="space-y-4">
          <h3 className="font-display text-lg text-primary">Mission</h3>
          <div className="space-y-1.5">
            <Label htmlFor="mission-title">Heading</Label>
            <Input
              id="mission-title"
              value={mission.title}
              disabled={readOnly}
              onChange={(e) => setMission({ ...mission, title: e.target.value })}
              placeholder={DEFAULT_ABOUT_MISSION.title}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mission-body">Statement</Label>
            <Textarea
              id="mission-body"
              rows={4}
              value={mission.body}
              disabled={readOnly}
              onChange={(e) => setMission({ ...mission, body: e.target.value })}
              placeholder={DEFAULT_ABOUT_MISSION.body}
            />
            <p className="text-xs text-muted-foreground">{MARKDOWN_LITE_HINT}</p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg text-primary">What We Believe</h3>
            {!readOnly && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBeliefs((p) => [...p, { title: "", body: "" }])}
              >
                <Plus className="mr-1 h-4 w-4" /> Add belief
              </Button>
            )}
          </div>
          <div className="mt-4 space-y-3">
            {beliefs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No belief cards — the section is hidden on the public About page.
              </p>
            ) : (
              beliefs.map((b, i) => (
                <div key={i} className="rounded-lg border border-border p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 space-y-2">
                      <Input
                        aria-label={`Belief ${i + 1} title`}
                        value={b.title}
                        disabled={readOnly}
                        onChange={(e) => setBelief(i, { title: e.target.value })}
                        placeholder="Title (e.g. Scripture)"
                      />
                      <Textarea
                        aria-label={`Belief ${i + 1} text`}
                        rows={2}
                        value={b.body}
                        disabled={readOnly}
                        onChange={(e) => setBelief(i, { body: e.target.value })}
                        placeholder="One or two sentences"
                      />
                    </div>
                    <div className="flex flex-col">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={readOnly || i === 0}
                        onClick={() => moveBelief(i, -1)}
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={readOnly || i === beliefs.length - 1}
                        onClick={() => moveBelief(i, 1)}
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={readOnly}
                        onClick={() => setBeliefs((p) => p.filter((_, k) => k !== i))}
                        aria-label="Remove belief"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))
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
