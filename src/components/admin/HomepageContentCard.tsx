import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import {
  DEFAULT_HOME_CTA,
  DEFAULT_HOME_HERO,
  DEFAULT_HOME_PILLARS,
  DEFAULT_HOME_SECTIONS,
  DEFAULT_HOME_SERVICES,
  SITE_CONTENT_KEYS,
  resolveSiteContent,
  type HomeCta,
  type HomeHero,
  type HomePillars,
  type HomeSections,
  type HomeServices,
} from "@/lib/site-content";

const TOKEN_HINT =
  "Tip: {{church.name}}, {{church.shortName}}, and {{church.location}} are replaced with your church's details automatically.";

const SECTION_LABELS: Array<{ key: keyof HomeSections; label: string; help: string }> = [
  { key: "pillars", label: "Pillars", help: "The three “Worship. Grow. Serve.” cards." },
  { key: "services", label: "Our Services", help: "Service intro + your weekly schedule card." },
  {
    key: "livestream",
    label: "Livestream",
    help: "The YouTube embed. Also hidden automatically when no channel is connected.",
  },
  { key: "events", label: "Upcoming Events", help: "The next few items from your calendar." },
  {
    key: "facebook",
    label: "Facebook feed",
    help: "Also hidden automatically when no Facebook URL is set in Church Info.",
  },
  { key: "cta", label: "Closing invitation", help: "The big “Come worship with us” band." },
];

/**
 * Admin → Settings → Homepage: the homepage's editable copy (hero headline,
 * pillars, services intro, closing CTA) and which sections render at all.
 * Section switches save immediately; text is saved with the Save button.
 */
export function HomepageContentCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hero, setHero] = useState<HomeHero>(DEFAULT_HOME_HERO);
  const [sections, setSections] = useState<HomeSections>(DEFAULT_HOME_SECTIONS);
  const [pillars, setPillars] = useState<HomePillars>(DEFAULT_HOME_PILLARS);
  const [services, setServices] = useState<HomeServices>(DEFAULT_HOME_SERVICES);
  const [cta, setCta] = useState<HomeCta>(DEFAULT_HOME_CTA);
  const [snapshot, setSnapshot] = useState("");

  const textState = useMemo(
    () => JSON.stringify({ hero, pillars, services, cta }),
    [hero, pillars, services, cta],
  );
  const dirty = loaded && textState !== snapshot;
  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", [
          SITE_CONTENT_KEYS.homeHero,
          SITE_CONTENT_KEYS.homeSections,
          SITE_CONTENT_KEYS.homePillars,
          SITE_CONTENT_KEYS.homeServices,
          SITE_CONTENT_KEYS.homeCta,
        ]);
      const raw = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
      const content = resolveSiteContent(raw);
      setHero(content.homeHero);
      setSections(content.homeSections);
      setPillars(content.homePillars);
      setServices(content.homeServices);
      setCta(content.homeCta);
      setSnapshot(
        JSON.stringify({
          hero: content.homeHero,
          pillars: content.homePillars,
          services: content.homeServices,
          cta: content.homeCta,
        }),
      );
      setLoaded(true);
    })();
  }, []);

  async function upsert(rows: Array<{ key: string; value: string }>) {
    const { error } = await supabase.from("app_settings").upsert(
      rows.map((r) => ({ ...r, updated_by: user?.id })),
      { onConflict: "key" },
    );
    if (error) {
      toast.error("Could not save", { description: error.message });
      return false;
    }
    return true;
  }

  // Section switches persist immediately (they look live, so they are live).
  async function toggleSection(key: keyof HomeSections, value: boolean) {
    const prev = sections;
    const next = { ...sections, [key]: value };
    setSections(next);
    if (!(await upsert([{ key: SITE_CONTENT_KEYS.homeSections, value: JSON.stringify(next) }]))) {
      setSections(prev);
      return;
    }
    toast.success(value ? "Section shown" : "Section hidden");
  }

  async function save() {
    if (readOnly) return;
    setSaving(true);
    const ok = await upsert([
      { key: SITE_CONTENT_KEYS.homeHero, value: JSON.stringify(hero) },
      { key: SITE_CONTENT_KEYS.homePillars, value: JSON.stringify(pillars) },
      { key: SITE_CONTENT_KEYS.homeServices, value: JSON.stringify(services) },
      { key: SITE_CONTENT_KEYS.homeCta, value: JSON.stringify(cta) },
    ]);
    setSaving(false);
    if (ok) {
      setSnapshot(textState);
      toast.success("Homepage content saved");
    }
  }

  const setPillarItem = (i: number, patch: Partial<{ title: string; body: string }>) =>
    setPillars((p) => ({
      ...p,
      items: p.items.map((item, k) => (k === i ? { ...item, ...patch } : item)),
    }));
  const setServiceFeature = (i: number, patch: Partial<{ title: string; body: string }>) =>
    setServices((p) => ({
      ...p,
      features: p.features.map((item, k) => (k === i ? { ...item, ...patch } : item)),
    }));

  if (!loaded) {
    return (
      <div className="mt-6 flex justify-center rounded-xl border border-border bg-card p-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">Homepage content</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          The words on your homepage — headline, section copy, and the closing invitation — plus
          which sections appear. {TOKEN_HINT}
        </p>
      </CardHeader>
      <CardContent className="space-y-8">
        {/* Section visibility */}
        <div>
          <h3 className="font-display text-lg text-primary">Sections</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Hide anything your church doesn't use. Changes apply on the next page load.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {SECTION_LABELS.map((s) => (
              <div
                key={s.key}
                className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div>
                  <Label htmlFor={`home-section-${s.key}`}>{s.label}</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">{s.help}</p>
                </div>
                <Switch
                  id={`home-section-${s.key}`}
                  checked={sections[s.key]}
                  disabled={readOnly}
                  onCheckedChange={(v) => void toggleSection(s.key, v)}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Hero copy */}
        <div>
          <h3 className="font-display text-lg text-primary">Welcome headline</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The first thing visitors read, over your hero photo.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hero-line1">Headline — first line</Label>
              <Input
                id="hero-line1"
                value={hero.titleLine1}
                disabled={readOnly}
                onChange={(e) => setHero({ ...hero, titleLine1: e.target.value })}
                placeholder={DEFAULT_HOME_HERO.titleLine1}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hero-line2">Headline — second line (accent color)</Label>
              <Input
                id="hero-line2"
                value={hero.titleLine2}
                disabled={readOnly}
                onChange={(e) => setHero({ ...hero, titleLine2: e.target.value })}
                placeholder={DEFAULT_HOME_HERO.titleLine2}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="hero-subtitle">Welcome paragraph</Label>
              <Textarea
                id="hero-subtitle"
                rows={2}
                value={hero.subtitle}
                disabled={readOnly}
                onChange={(e) => setHero({ ...hero, subtitle: e.target.value })}
                placeholder={DEFAULT_HOME_HERO.subtitle}
              />
            </div>
          </div>
        </div>

        {/* Pillars */}
        <div>
          <h3 className="font-display text-lg text-primary">Pillars</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pillars-heading">Heading</Label>
              <Input
                id="pillars-heading"
                value={pillars.heading}
                disabled={readOnly}
                onChange={(e) => setPillars({ ...pillars, heading: e.target.value })}
                placeholder={DEFAULT_HOME_PILLARS.heading}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pillars-subtitle">Intro line</Label>
              <Input
                id="pillars-subtitle"
                value={pillars.subtitle}
                disabled={readOnly}
                onChange={(e) => setPillars({ ...pillars, subtitle: e.target.value })}
                placeholder={DEFAULT_HOME_PILLARS.subtitle}
              />
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {pillars.items.map((item, i) => (
              <div key={i} className="space-y-2 rounded-lg border border-border p-3">
                <Input
                  aria-label={`Pillar ${i + 1} title`}
                  value={item.title}
                  disabled={readOnly}
                  onChange={(e) => setPillarItem(i, { title: e.target.value })}
                  placeholder={DEFAULT_HOME_PILLARS.items[i]?.title ?? "Title"}
                />
                <Textarea
                  aria-label={`Pillar ${i + 1} text`}
                  rows={3}
                  value={item.body}
                  disabled={readOnly}
                  onChange={(e) => setPillarItem(i, { body: e.target.value })}
                  placeholder={DEFAULT_HOME_PILLARS.items[i]?.body ?? "Description"}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Services */}
        <div>
          <h3 className="font-display text-lg text-primary">Our Services</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The schedule card next to this copy always shows the service times from Church Info.
          </p>
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="services-heading">Heading</Label>
              <Input
                id="services-heading"
                value={services.heading}
                disabled={readOnly}
                onChange={(e) => setServices({ ...services, heading: e.target.value })}
                placeholder={DEFAULT_HOME_SERVICES.heading}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="services-body">Description</Label>
              <Textarea
                id="services-body"
                rows={3}
                value={services.body}
                disabled={readOnly}
                onChange={(e) => setServices({ ...services, body: e.target.value })}
                placeholder={DEFAULT_HOME_SERVICES.body}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {services.features.map((f, i) => (
                <div key={i} className="space-y-2 rounded-lg border border-border p-3">
                  <Input
                    aria-label={`Service highlight ${i + 1} title`}
                    value={f.title}
                    disabled={readOnly}
                    onChange={(e) => setServiceFeature(i, { title: e.target.value })}
                    placeholder={DEFAULT_HOME_SERVICES.features[i]?.title ?? "Title"}
                  />
                  <Textarea
                    aria-label={`Service highlight ${i + 1} text`}
                    rows={2}
                    value={f.body}
                    disabled={readOnly}
                    onChange={(e) => setServiceFeature(i, { body: e.target.value })}
                    placeholder={DEFAULT_HOME_SERVICES.features[i]?.body ?? "Description"}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CTA */}
        <div>
          <h3 className="font-display text-lg text-primary">Closing invitation</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cta-title">Title — first line</Label>
              <Input
                id="cta-title"
                value={cta.title}
                disabled={readOnly}
                onChange={(e) => setCta({ ...cta, title: e.target.value })}
                placeholder={DEFAULT_HOME_CTA.title}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cta-accent">Title — second line (accent color)</Label>
              <Input
                id="cta-accent"
                value={cta.titleAccent}
                disabled={readOnly}
                onChange={(e) => setCta({ ...cta, titleAccent: e.target.value })}
                placeholder={DEFAULT_HOME_CTA.titleAccent}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="cta-body">Invitation paragraph</Label>
              <Textarea
                id="cta-body"
                rows={3}
                value={cta.body}
                disabled={readOnly}
                onChange={(e) => setCta({ ...cta, body: e.target.value })}
                placeholder={DEFAULT_HOME_CTA.body}
              />
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
            <Button onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save homepage content"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
