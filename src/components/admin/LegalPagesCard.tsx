import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import { SITE_CONTENT_KEYS, resolveSiteContent } from "@/lib/site-content";

/**
 * Admin → Settings → Website: the "Effective date" line on /privacy and
 * /terms.
 *
 * Both pages used to hardcode a single date, so every install published the
 * same one on legal text nobody at that church had read. Blank is the
 * shipped default and hides the line entirely, which is the honest state
 * until a church has actually reviewed the pages.
 */
export function LegalPagesCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [value, setValue] = useState("");
  const [snapshot, setSnapshot] = useState("");

  const dirty = useMemo(() => loaded && value !== snapshot, [loaded, value, snapshot]);
  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .eq("key", SITE_CONTENT_KEYS.legalEffectiveDate)
        .maybeSingle();
      const content = resolveSiteContent({
        [SITE_CONTENT_KEYS.legalEffectiveDate]: data?.value ?? "",
      });
      setValue(content.legalEffectiveDate);
      setSnapshot(content.legalEffectiveDate);
      setLoaded(true);
    })();
  }, []);

  async function save() {
    if (readOnly) return;
    setSaving(true);
    const cleaned = value.trim();
    const { error } = await supabase.from("app_settings").upsert(
      {
        key: SITE_CONTENT_KEYS.legalEffectiveDate,
        value: cleaned,
        updated_by: user?.id,
      },
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      toast.error("Could not save", { description: error.message });
      return;
    }
    setValue(cleaned);
    setSnapshot(cleaned);
    toast.success("Legal pages saved");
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
        <CardTitle className="font-display text-xl text-primary">Legal pages</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          The Privacy Policy and Terms of Service pages ship as a starting point, not as legal
          advice. Have someone qualified read them for your church, then put the date they became
          effective here. Leave it blank and no date is shown.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="legal-effective-date">Effective date</Label>
          <Input
            id="legal-effective-date"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. January 1, 2026"
            disabled={readOnly}
          />
          <p className="text-xs text-muted-foreground">
            Written however you want it to read on the page. It appears at the top of both{" "}
            <a href="/privacy" className="underline">
              /privacy
            </a>{" "}
            and{" "}
            <a href="/terms" className="underline">
              /terms
            </a>
            .
          </p>
        </div>
        {!readOnly && (
          <Button onClick={() => void save()} disabled={saving || !dirty}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
